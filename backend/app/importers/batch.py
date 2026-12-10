"""Import batches: upload -> preview (plans) -> admin decisions -> confirm.

A batch holds one or more files. Nothing touches users or devices until
confirm; each file is then applied in its own transaction, so one bad file
never undoes the others.
"""
from __future__ import annotations

import hashlib
import traceback
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from .. import models, cache, issues
from . import normalize as N
from .docx_parser import parse_docx, ParseError
from .excel_parser import parse_excel
from .engine import Context, plan_record, apply_record, record_signature

MAX_FILES = 50
MAX_UPLOAD = 15 * 1024 * 1024   # Excel limit; Word forms are limited to 5 MB by the parser
EXCEL_EXT = (".xlsx", ".xls")


def add_file(db: Session, batch: models.ImportBatch, filename: str, data: bytes) -> models.ImportFile:
    name = (filename or "file").strip()
    low = name.lower()
    kind = "xlsx" if low.endswith(EXCEL_EXT) else "docx"
    f = models.ImportFile(batch_id=batch.id, filename=name, kind=kind, sha256=hashlib.sha256(data).hexdigest(),
                          size=len(data), content=data, decisions={}, status="preview")
    try:
        if len(data) > MAX_UPLOAD:
            raise ParseError("File is larger than 15 MB.")
        if kind == "xlsx":
            parsed = parse_excel(data)
        elif low.endswith(".docx") or low.endswith(".doc") or data[:4] in (b"PK\x03\x04", b"\xd0\xcf\x11\xe0"):
            parsed = {"records": [parse_docx(data, name)]}
        else:
            raise ParseError("Only Word (.docx) and Excel (.xlsx) files can be imported.")
        f.parsed = parsed
    except (ParseError, ValueError) as e:
        f.status, f.error, f.parsed = "failed", str(e), {"records": []}
    db.add(f)
    db.flush()
    return f


def _already_imported(db: Session, f: models.ImportFile) -> dict | None:
    prev = (db.query(models.ImportFile, models.ImportBatch)
              .join(models.ImportBatch, models.ImportBatch.id == models.ImportFile.batch_id)
              .filter(models.ImportFile.sha256 == f.sha256, models.ImportFile.status == "imported",
                      models.ImportFile.id != f.id)
              .order_by(models.ImportFile.imported_at.desc()).first())
    if not prev:
        return None
    pf, pb = prev
    who = pb.created_by.name if pb.created_by else None
    return {"file_id": pf.id, "at": pf.imported_at.isoformat() if pf.imported_at else None, "by": who}


def _identity(p: dict) -> tuple | None:
    e = p.get("employee") or {}
    if p.get("skipped"):
        return None
    if e.get("user_id"):
        return ("u", e["user_id"])
    if e.get("employee_no"):
        return ("e", e["employee_no"].upper())
    if e.get("name"):
        return ("n", N.name_key(e["name"]))
    return None


def _missing_people(ctx: Context, plans: list[dict], sites: list[str]) -> list[dict]:
    """Active people at the sheet's sites who are not in the sheet (Excel 'mark missing')."""
    seen = {p["employee"]["user_id"] for p in plans if not p.get("skipped") and p["employee"].get("user_id")}
    staff = {uid for (uid,) in ctx.db.query(models.UserGroup.user_id).distinct()}
    out, done = [], set()
    for d in ctx.devices.values():
        uid = d.assigned_user_id
        if d.cleared or not uid or uid in seen or uid in done or uid in staff or d.site not in sites:
            continue
        u = ctx.db.get(models.User, uid)
        if not u or not u.is_active or u.is_shared_account or u.role == "Admin":
            continue
        done.add(uid)
        out.append({"id": uid, "name": ctx.people.name(uid), "site": d.site, "location": d.location})
    return sorted(out, key=lambda x: x["name"] or "")


def compute_plans(db: Session, batch: models.ImportBatch) -> None:
    ctx = Context(db)
    files = [f for f in batch.files if f.status == "preview"]
    entries = []   # (file, record index, plan)
    for f in files:
        dec = f.decisions or {}
        recs = (f.parsed or {}).get("records", [])
        plans = []
        for i, rec in enumerate(recs):
            rd = (dec.get("records") or {}).get(str(i)) or {}
            if dec.get("skip"):
                rd = {**rd, "skip": True}
            p = plan_record(ctx, rec, rd)
            p["record"] = i
            plans.append(p)
            if rec.get("kind") == "docx":
                entries.append((f, i, p))
        plan = {"records": plans, "already_imported": _already_imported(db, f)}
        if plan["already_imported"] and "skip" not in dec:
            # Default: an identical file that was already imported is skipped
            for p in plans:
                p.update({"skipped": True})
            plan["skipped_default"] = True
        if f.kind == "xlsx":
            plan["sites"] = (f.parsed or {}).get("sites", [])
            plan["columns_found"] = (f.parsed or {}).get("columns_found", [])
            plan["missing"] = _missing_people(ctx, plans, plan["sites"])
        f.plan = plan

    # Same person on several forms in this batch: the newest form's values are pre-selected
    groups: dict[tuple, list] = {}
    for f, i, p in entries:
        key = _identity(p)
        if key:
            groups.setdefault(key, []).append((f, i, p))
    for members in groups.values():
        if len(members) < 2:
            continue
        members.sort(key=lambda m: ((m[2].get("form") or {}).get("date") or ""), reverse=True)
        newest_f, _, newest = members[0]
        newest_vals = {r["key"]: r["form"] for r in newest["fields"]}
        for f, i, p in members[1:]:
            p["same_person_as"] = {"file_id": newest_f.id, "filename": newest_f.filename,
                                   "date": (newest.get("form") or {}).get("date")}
            chosen = ((f.decisions or {}).get("records") or {}).get(str(i), {}).get("choices") or {}
            for r in p["fields"]:
                if r["key"] in newest_vals and newest_vals[r["key"]] != r["form"]:
                    r["superseded_by"] = newest_f.filename
                    if r["key"] not in chosen:
                        r["choice"] = "keep"
        newest["same_person_files"] = [m[0].filename for m in members[1:]]
    for f in files:
        f.plan = dict(f.plan)   # mark JSON as changed
        f.plan["status"] = file_status(f)


def file_status(f: models.ImportFile) -> str:
    if f.status != "preview":
        return f.status
    recs = (f.plan or {}).get("records", [])
    if recs and all(p.get("skipped") for p in recs):
        return "skipped"
    if any(p.get("blocking") for p in recs if not p.get("skipped")):
        return "needs_review"
    if any(any(r["action"] == "conflict" for r in p.get("fields", [])) or
           any(d.get("action") in ("move", "keep") for d in p.get("devices", []))
           for p in recs if not p.get("skipped")):
        return "conflicts"
    return "ready"


def _note(f: models.ImportFile, p: dict) -> str:
    form = p.get("form") or {}
    bits = [x for x in (form.get("form_type"), form.get("date"),
                        f"form no {form['form_no']}" if form.get("form_no") else None,
                        f"issued by {form['issued_by']}" if form.get("issued_by") else None,
                        f"installed by {form['installed_by']}" if form.get("installed_by") else None,
                        f"IT manager {form['it_manager']}" if form.get("it_manager") else None) if x]
    return f"{'Handover form' if f.kind == 'docx' else 'Excel import'}: {f.filename}" + (f" ({', '.join(bits)})" if bits else "")


def confirm(db: Session, batch: models.ImportBatch, actor: models.User) -> dict:
    # The stored plans are what the admin last saw (saved on preview / each decision);
    # they are deliberately NOT recomputed here, so changes made meanwhile are detected.
    stored = {f.id: [record_signature(p) for p in (f.plan or {}).get("records", [])] for f in batch.files}
    files = [f for f in batch.files if f.status == "preview"]
    # Excel first, then forms newest first so the newest values win
    files.sort(key=_form_date, reverse=True)
    files.sort(key=lambda f: f.kind != "xlsx")   # stable: keeps newest-first within forms
    results = []
    ctx = Context(db)
    for f in files:
        res = {"file_id": f.id, "filename": f.filename}
        dec = f.decisions or {}
        try:
            plans = []
            changed = False
            for i, rec in enumerate((f.parsed or {}).get("records", [])):
                rd = (dec.get("records") or {}).get(str(i)) or {}
                if dec.get("skip") or (f.plan.get("skipped_default") and "skip" not in dec):
                    rd = {**rd, "skip": True}
                p = plan_record(ctx, rec, rd)
                same_person = bool((f.plan.get("records") or [{}] * (i + 1))[i].get("same_person_as"))
                if not same_person and i < len(stored[f.id]) and record_signature(p) != stored[f.id][i]:
                    changed = True
                plans.append(p)
            if changed:
                res["status"] = "changed"
                res["message"] = "The inventory changed since this preview. Review this file again."
                results.append(res)
                continue
            if all(p.get("skipped") for p in plans):
                f.status = "skipped"
                db.commit()
                res["status"] = "skipped"
                results.append(res)
                continue
            blocking = [b for p in plans if not p.get("skipped") for b in p["blocking"]]
            if blocking:
                res["status"] = "blocked"
                res["message"] = "; ".join(sorted(set(blocking)))
                results.append(res)
                continue
            logs = []
            source = "docx_import" if f.kind == "docx" else "excel_import"
            for i, p in enumerate(plans):
                logs.append(apply_record(ctx, f.parsed["records"][i], p, actor=actor, source=source,
                                         source_file_id=f.id, import_key=f"import:{f.sha256[:16]}:{i}",
                                         note=_note(f, p)))
                uid = logs[-1].get("user")
                u = db.get(models.User, uid) if uid else None
                if u is not None and u.employee_no:
                    ctx.people.by_emp[u.employee_no.upper()] = u.id
            deactivated = []
            for uid in dec.get("deactivate") or []:
                u = db.get(models.User, uid)
                if u and u.is_active and u.id != actor.id and u.role != "Admin":
                    u.is_active = False
                    deactivated.append(uid)
                    db.add(models.AccessAudit(actor_id=actor.id, target_user_id=uid, action="deactivate",
                                              after={"source": f"Excel import: {f.filename}"}))
            f.status = "imported"
            f.imported_at = datetime.now(timezone.utc)
            f.changes = {"records": logs, "deactivated": deactivated}
            db.commit()
            res["status"] = "imported"
            res["summary"] = summarize(f.changes)
        except Exception as e:
            db.rollback()
            traceback.print_exc()
            f = db.get(models.ImportFile, f.id)
            f.status, f.error = "failed", f"Could not import: {e}"
            db.commit()
            res["status"] = "failed"
            res["message"] = f.error
            ctx = Context(db)
        results.append(res)
    compute_plans(db, batch)
    if not any(f.status == "preview" for f in batch.files):
        batch.status = "confirmed"
        batch.confirmed_at = datetime.now(timezone.utc)
    batch.summary = {"results": results}
    db.commit()
    cache.invalidate()
    issues.scan(db, force=True)
    return {"results": results}


def _form_date(f: models.ImportFile) -> str:
    recs = (f.parsed or {}).get("records") or [{}]
    return (recs[0].get("form") or {}).get("date") or ""


def summarize(changes: dict | None) -> dict:
    recs = (changes or {}).get("records", [])
    return {
        "users_created": sum(1 for r in recs if r.get("user_created")),
        "users_updated": sum(1 for r in recs if r.get("user_changes") and not r.get("user_created")),
        "devices_created": sum(1 for r in recs for d in r.get("devices", []) if d["action"] == "new"),
        "devices_updated": sum(1 for r in recs for d in r.get("devices", []) if d["action"] != "new"),
        "issues": sum(len(r.get("issues", [])) for r in recs),
        "deactivated": len((changes or {}).get("deactivated", [])),
    }
