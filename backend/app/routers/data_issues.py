"""Inventory data issues report (admin): list, counts and resolve actions."""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, issues
from ..permissions import require
from .devices import user_names

router = APIRouter()
ISSUES = require("inventory.data_issues")


def _device(d: models.Device | None) -> dict | None:
    if d is None:
        return None
    return {"id": d.id, "type": d.type, "brand": d.brand, "model": d.model, "serial_number": d.serial_number,
            "device_name": d.device_name, "lp_os": d.lp_os, "pc_os": d.pc_os, "has_laptop": d.has_laptop,
            "has_pc": d.has_pc, "assigned_user_id": d.assigned_user_id, "location_id": d.location_id,
            "cleared": d.cleared, "site": d.site, "location": d.location}


@router.get("/summary")
def summary(db: Session = Depends(get_db), _: models.User = Depends(ISSUES)):
    issues.scan(db)
    rows = (db.query(models.DataIssue.kind, func.count(models.DataIssue.id))
              .filter(models.DataIssue.status == "open").group_by(models.DataIssue.kind).all())
    counts = {k: n for k, n in rows}
    return {"total": sum(counts.values()), "by_kind": counts}


@router.get("")
def list_issues(
    kind: str | None = Query(None),
    status: str = Query("open", pattern="^(open|resolved|dismissed|all)$"),
    db: Session = Depends(get_db),
    _: models.User = Depends(ISSUES),
):
    issues.scan(db)
    q = db.query(models.DataIssue)
    if status != "all":
        q = q.filter(models.DataIssue.status == status)
    if kind:
        q = q.filter(models.DataIssue.kind == kind)
    rows = q.order_by(models.DataIssue.kind, models.DataIssue.id).limit(1000).all()
    names = dict(user_names(db))
    dev_ids = {r.device_id for r in rows if r.device_id}
    for r in rows:
        for h in (r.details or {}).get("holders", []):
            dev_ids.add(h["device_id"])
    devs = {d.id: d for d in db.query(models.Device).filter(models.Device.id.in_(dev_ids or [-1]))}
    users = {u.id: u for u in db.query(models.User).filter(models.User.id.in_({r.user_id for r in rows if r.user_id} or [-1]))}
    files = {f.id: f.filename for f in db.query(models.ImportFile.id, models.ImportFile.filename)
             .filter(models.ImportFile.id.in_({r.source_file_id for r in rows if r.source_file_id} or [-1]))}
    out = []
    for r in rows:
        u = users.get(r.user_id)
        out.append({
            "id": r.id, "kind": r.kind, "status": r.status, "created_at": r.created_at,
            "details": r.details or {}, "resolution": r.resolution, "resolved_at": r.resolved_at,
            "device": _device(devs.get(r.device_id)),
            "user": {"id": u.id, "name": names.get(u.id), "employee_no": u.employee_no, "location_id": u.location_id,
                     "department_id": u.department_id, "company_id": u.company_id,
                     "department_candidates": u.department_candidates or []} if u else None,
            "holders": [{**h, "user_name": names.get(h.get("user_id")), "device": _device(devs.get(h["device_id"]))}
                        for h in (r.details or {}).get("holders", [])],
            "source_file": {"id": r.source_file_id, "filename": files.get(r.source_file_id)} if r.source_file_id else None,
        })
    return out


class ResolveBody(BaseModel):
    action: str
    data: dict = {}


@router.post("/{issue_id}/resolve")
def resolve(issue_id: int, body: ResolveBody, db: Session = Depends(get_db), actor: models.User = Depends(ISSUES)):
    issue = db.get(models.DataIssue, issue_id)
    if not issue:
        raise HTTPException(status_code=404, detail="Issue not found")
    if issue.status != "open":
        raise HTTPException(status_code=400, detail="This issue is already closed")
    if body.action not in ("edit", "split", "merge", "assign", "dismiss"):
        raise HTTPException(status_code=400, detail="Unknown action")
    text = issues.resolve(db, issue, actor, body.action, body.data or {})
    issue.status = "dismissed" if body.action == "dismiss" else "resolved"
    issue.resolved_at = datetime.now(timezone.utc)
    issue.resolved_by_id = actor.id
    issue.resolution = text
    db.commit()
    issues.scan(db, force=True)
    return {"ok": True, "resolution": text}
