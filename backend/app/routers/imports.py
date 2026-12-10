"""Inventory import: Excel sheets and Word handover forms, with a preview
the admin reviews before anything is written."""
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models
from ..permissions import require
from ..importers import batch as B
from .devices import user_names

router = APIRouter()
IMPORT = require("inventory.import")


def _file_view(f: models.ImportFile) -> dict:
    recs = (f.parsed or {}).get("records", [])
    return {
        "id": f.id, "filename": f.filename, "kind": f.kind, "size": f.size, "status": f.status,
        "error": f.error, "imported_at": f.imported_at,
        "extracted": [{k: r.get(k) for k in ("employee", "form", "devices", "accessories", "monitor_without_serial",
                                             "unknown_labels", "warnings", "row_label", "rows", "legacy")} for r in recs],
        "plan": f.plan, "decisions": f.decisions or {},
        "summary": B.summarize(f.changes) if f.changes else None,
    }


def _batch_view(b: models.ImportBatch) -> dict:
    return {"id": b.id, "status": b.status, "created_at": b.created_at, "confirmed_at": b.confirmed_at,
            "created_by": b.created_by.name if b.created_by else None,
            "files": [_file_view(f) for f in b.files], "summary": b.summary}


def _batch(db: Session, batch_id: int) -> models.ImportBatch:
    b = db.get(models.ImportBatch, batch_id)
    if not b:
        raise HTTPException(status_code=404, detail="Import not found")
    return b


# Plain `def`: parsing runs in the thread pool, not on the event loop
@router.post("/preview")
def preview(files: list[UploadFile] = File(...), db: Session = Depends(get_db), actor: models.User = Depends(IMPORT)):
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded")
    if len(files) > B.MAX_FILES:
        raise HTTPException(status_code=400, detail=f"Upload at most {B.MAX_FILES} files at once")
    b = models.ImportBatch(created_by_id=actor.id, status="preview")
    db.add(b)
    db.flush()
    for uf in files:
        data = uf.file.read(B.MAX_UPLOAD + 1)
        B.add_file(db, b, uf.filename, data)
    db.flush()
    db.refresh(b)
    B.compute_plans(db, b)
    db.commit()
    return _batch_view(b)


@router.get("/batches")
def pending_batches(db: Session = Depends(get_db), _: models.User = Depends(IMPORT)):
    rows = (db.query(models.ImportBatch).filter(models.ImportBatch.status == "preview")
              .order_by(models.ImportBatch.created_at.desc()).all())
    return [{"id": b.id, "created_at": b.created_at, "created_by": b.created_by.name if b.created_by else None,
             "files": len(b.files), "pending": sum(1 for f in b.files if f.status == "preview")} for b in rows]


@router.get("/history")
def history(db: Session = Depends(get_db), _: models.User = Depends(IMPORT)):
    files = (db.query(models.ImportFile).filter(models.ImportFile.status.in_(["imported", "failed", "skipped"]))
               .order_by(models.ImportFile.id.desc()).limit(300).all())
    return [{"id": f.id, "batch_id": f.batch_id, "filename": f.filename, "kind": f.kind, "status": f.status,
             "imported_at": f.imported_at, "by": f.batch.created_by.name if f.batch.created_by else None,
             "error": f.error, "summary": B.summarize(f.changes) if f.changes else None} for f in files]


@router.get("/people")
def people(q: str = Query("", max_length=80), db: Session = Depends(get_db),
           _: models.User = Depends(require("inventory.import", "inventory.data_issues", "access.manage", any_of=True))):
    """User search for the 'pick employee / manager' boxes (import preview, data issues, Users & Access)."""
    ql = q.strip().lower()
    emp = {uid: (no, loc, active) for uid, no, loc, active in
           db.query(models.User.id, models.User.employee_no, models.User.location_id, models.User.is_active)}
    out = []
    for uid, name in user_names(db):
        no, loc, active = emp.get(uid, (None, None, True))
        if not ql or ql in name.lower() or (no and ql in no.lower()):
            out.append({"id": uid, "name": name, "employee_no": no, "location_id": loc, "is_active": active})
    out.sort(key=lambda x: x["name"])
    return out[:30]


@router.get("/files/{file_id}")
def file_detail(file_id: int, db: Session = Depends(get_db), _: models.User = Depends(IMPORT)):
    f = db.get(models.ImportFile, file_id)
    if not f:
        raise HTTPException(status_code=404, detail="File not found")
    return {**_file_view(f), "changes": f.changes, "batch_id": f.batch_id,
            "by": f.batch.created_by.name if f.batch.created_by else None}


@router.get("/files/{file_id}/download")
def download(file_id: int, db: Session = Depends(get_db), _: models.User = Depends(IMPORT)):
    f = db.get(models.ImportFile, file_id)
    if not f or f.content is None:
        raise HTTPException(status_code=404, detail="File not available")
    media = ("application/vnd.openxmlformats-officedocument.wordprocessingml.document" if f.kind == "docx"
             else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    safe = "".join(ch if ch.isalnum() or ch in "._- " else "_" for ch in f.filename)
    return Response(content=f.content, media_type=media,
                    headers={"Content-Disposition": f'attachment; filename="{safe}"'})


@router.get("/{batch_id}")
def get_batch(batch_id: int, db: Session = Depends(get_db), _: models.User = Depends(IMPORT)):
    b = _batch(db, batch_id)
    if b.status == "preview":
        B.compute_plans(db, b)   # the inventory may have changed since the last look
        db.commit()
    return _batch_view(b)


class DecisionsBody(BaseModel):
    decisions: dict


@router.patch("/{batch_id}/files/{file_id}")
def save_decisions(batch_id: int, file_id: int, body: DecisionsBody, db: Session = Depends(get_db),
                   _: models.User = Depends(IMPORT)):
    b = _batch(db, batch_id)
    f = next((x for x in b.files if x.id == file_id), None)
    if not f:
        raise HTTPException(status_code=404, detail="File not found")
    if f.status != "preview":
        raise HTTPException(status_code=400, detail="This file was already handled")
    f.decisions = body.decisions
    B.compute_plans(db, b)
    db.commit()
    return _batch_view(b)


@router.post("/{batch_id}/confirm")
def confirm(batch_id: int, db: Session = Depends(get_db), actor: models.User = Depends(IMPORT)):
    b = _batch(db, batch_id)
    if b.status != "preview":
        raise HTTPException(status_code=400, detail="This import was already confirmed or discarded")
    result = B.confirm(db, b, actor)
    db.refresh(b)
    return {**result, "batch": _batch_view(b)}


@router.post("/{batch_id}/discard")
def discard(batch_id: int, db: Session = Depends(get_db), _: models.User = Depends(IMPORT)):
    b = _batch(db, batch_id)
    if b.status != "preview":
        raise HTTPException(status_code=400, detail="Only a pending import can be discarded")
    b.status = "discarded"
    for f in b.files:
        if f.status == "preview":
            f.status = "discarded"
            f.content = None   # the uploaded file isn't kept for discarded previews
    db.commit()
    return {"ok": True}
