"""Inventory data issues.

Two sources:
- the scanner (scan()) finds problems that can be seen in the data itself:
  duplicate serials, piped entries, non-OS values in OS fields, the same device
  twice for one person, users without department or with company UNASSIGNED.
  It opens new issues and closes its own open issues once they no longer apply.
- imports raise issues they could not settle (unmatched manager, unknown
  company, a serial kept with another holder, ...).

Issues are identified by a fingerprint, so a dismissed issue stays dismissed.
"""
from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy.orm import Session

from . import models
from .importers import normalize as N

SCANNER_KINDS = {"duplicate_serial", "same_device_twice", "piped_entry", "bad_os",
                 "no_department", "unassigned_company"}
ALL_KINDS = SCANNER_KINDS | {"unmatched_person", "unmatched_manager", "unknown_company", "missing_department",
                             "inventory_differs", "leaver_holds_device", "previous_device_replaced",
                             "unusual_employee_no", "serial_kept_with_holder"}


def raise_issue(db: Session, kind: str, fingerprint: str, *, device_id=None, user_id=None,
                related_id=None, details=None, source_file_id=None) -> models.DataIssue | None:
    """Open an issue unless one with this fingerprint already exists (in any status)."""
    if db.query(models.DataIssue.id).filter(models.DataIssue.fingerprint == fingerprint).first():
        return None
    issue = models.DataIssue(kind=kind, status="open", fingerprint=fingerprint, device_id=device_id,
                             user_id=user_id, related_id=related_id, details=details or {},
                             source_file_id=source_file_id)
    db.add(issue)
    return issue


def _expected(db: Session) -> dict[str, dict]:
    """fingerprint -> issue fields, for everything the scanner can see now."""
    out: dict[str, dict] = {}
    users = {u.id: u for u in db.query(models.User).all()}
    devices = db.query(models.Device).filter(models.Device.cleared == False).order_by(models.Device.id).all()

    by_serial: dict[str, list[models.Device]] = {}
    for d in devices:
        s = N.serial(d.serial_number)
        if s:
            by_serial.setdefault(s, []).append(d)
        for f in ("serial_number", "model", "brand"):
            if N.is_piped(getattr(d, f)):
                out[f"piped:{d.id}"] = dict(kind="piped_entry", device_id=d.id, user_id=d.assigned_user_id,
                                            details={"fields": {k: getattr(d, k) for k in ("brand", "model", "serial_number")
                                                                if N.is_piped(getattr(d, k))}})
                break
        for f in ("lp_os", "pc_os"):
            v = getattr(d, f)
            if v and not N.looks_like_os(v):
                out[f"os:{d.id}:{f}"] = dict(kind="bad_os", device_id=d.id, user_id=d.assigned_user_id,
                                             details={"field": f, "value": v})
    for s, ds in by_serial.items():
        if len(ds) < 2:
            continue
        holders = [{"device_id": d.id, "user_id": d.assigned_user_id,
                    "user_name": users[d.assigned_user_id].name if d.assigned_user_id in users else None}
                   for d in ds]
        uids = {d.assigned_user_id for d in ds}
        if len(uids) == 1 and None not in uids:
            out[f"twice:{ds[0].assigned_user_id}:{s}"] = dict(kind="same_device_twice", device_id=ds[0].id,
                                                             user_id=ds[0].assigned_user_id,
                                                             details={"serial": s, "holders": holders})
        else:
            out[f"dup:{s}"] = dict(kind="duplicate_serial", device_id=ds[0].id, user_id=ds[0].assigned_user_id,
                                   details={"serial": s, "holders": holders})

    unassigned = db.query(models.Company.id).filter(models.Company.code == "UNASSIGNED").scalar()
    for u in users.values():
        if not u.is_active or u.is_shared_account or u.location_id is None:
            continue
        if u.department_id is None:
            out[f"nodept:{u.id}"] = dict(kind="no_department", user_id=u.id,
                                         details={"candidates": u.department_candidates or []})
        if unassigned and u.company_id == unassigned:
            out[f"unassigned:{u.id}"] = dict(kind="unassigned_company", user_id=u.id, details={})
    return out


_last_scan = {"t": 0.0}


def scan(db: Session, force: bool = False) -> None:
    """Sync scanner-owned issues with the data. Throttled to once per 30 s
    unless forced (writes call it with force=True)."""
    import time
    if not force and time.monotonic() - _last_scan["t"] < 30:
        return
    expected = _expected(db)
    existing = {i.fingerprint: i for i in db.query(models.DataIssue).filter(models.DataIssue.kind.in_(SCANNER_KINDS))}
    now = datetime.now(timezone.utc)
    for fp, spec in expected.items():
        if fp in existing:
            issue = existing[fp]
            if issue.status == "open":
                issue.details = spec.get("details")   # keep holder lists current
            continue
        db.add(models.DataIssue(fingerprint=fp, status="open", **spec))
    for fp, issue in existing.items():
        if fp not in expected and issue.status == "open":
            issue.status = "resolved"
            issue.resolved_at = now
            issue.resolution = "No longer applies"
    db.commit()
    _last_scan["t"] = time.monotonic()


# ── Resolution actions ───────────────────────────────────────────────────────

DEVICE_EDITABLE = ("brand", "model", "serial_number", "device_name", "lp_os", "pc_os", "type",
                   "has_laptop", "has_pc", "screen_count", "notes", "location_id")


def _history(db, device, *, actor, note, from_user=None, to_user=None, details=None):
    db.add(models.DeviceHistory(device_id=device.id, from_user_id=from_user, to_user_id=to_user,
                                from_location_id=device.location_id, to_location_id=device.location_id,
                                changed_by_id=actor.id, source="data_issue", note=note, details=details))


def _split_parts(v) -> list[str | None]:
    if v is None:
        return [None]
    return [p.strip() or None for p in str(v).split("|")]


def resolve(db: Session, issue: models.DataIssue, actor: models.User, action: str, body: dict) -> str:
    """Apply an action and return a short description of what was done."""
    from fastapi import HTTPException

    def device(did) -> models.Device:
        d = db.get(models.Device, did) if did else None
        if not d:
            raise HTTPException(status_code=400, detail="Device not found")
        return d

    if action == "dismiss":
        return "Dismissed" + (f": {body.get('reason')}" if body.get("reason") else "")

    if action == "edit":
        if body.get("device"):
            d = device(body.get("device_id") or issue.device_id)
            changed = {}
            for k, v in body["device"].items():
                if k in DEVICE_EDITABLE and getattr(d, k) != v:
                    changed[k] = [getattr(d, k), v]
                    setattr(d, k, v)
            _history(db, d, actor=actor, note=f"Edited from data issue #{issue.id}", details=changed)
            return f"Edited device #{d.id}"
        if body.get("user"):
            u = db.get(models.User, body.get("user_id") or issue.user_id)
            if not u:
                raise HTTPException(status_code=400, detail="User not found")
            for k in ("department_id", "company_id", "location_id", "manager_id", "employee_no", "title"):
                if k in body["user"]:
                    setattr(u, k, body["user"][k])
            return f"Edited user #{u.id}"
        raise HTTPException(status_code=400, detail="Nothing to edit")

    if action == "split":
        d = device(body.get("device_id") or issue.device_id)
        cols = {k: _split_parts(getattr(d, k)) for k in ("brand", "model", "serial_number", "lp_os", "pc_os")}
        n = max(len(v) for v in cols.values())
        if n < 2:
            raise HTTPException(status_code=400, detail="Nothing to split")
        overrides = body.get("parts") or []
        created = []
        for i in range(n):
            vals = {k: (v[i] if len(v) == n else v[0] if len(v) == 1 else (v[i] if i < len(v) else None))
                    for k, v in cols.items()}
            if i < len(overrides) and isinstance(overrides[i], dict):
                vals.update({k: v for k, v in overrides[i].items() if k in DEVICE_EDITABLE})
            if i == 0:
                for k, v in vals.items():
                    setattr(d, k, v)
                continue
            nd = models.Device(assigned_user_id=d.assigned_user_id, site=d.site, location=d.location,
                               location_id=d.location_id, has_laptop=d.has_laptop, has_pc=d.has_pc, type=d.type,
                               device_name=None, screen_count=0)
            for k, v in vals.items():
                setattr(nd, k, v)
            db.add(nd)
            db.flush()
            created.append(nd.id)
            db.add(models.DeviceHistory(device_id=nd.id, to_user_id=d.assigned_user_id, to_location_id=d.location_id,
                                        changed_by_id=actor.id, source="data_issue",
                                        note=f"Split from device #{d.id} (data issue #{issue.id})"))
        _history(db, d, actor=actor, note=f"Split into #{d.id}, " + ", ".join(f"#{c}" for c in created))
        return f"Split device #{d.id} into {n} devices"

    if action == "merge":
        keep = device(body.get("keep_device_id"))
        others = [h["device_id"] for h in (issue.details or {}).get("holders", []) if h["device_id"] != keep.id]
        others += [x for x in body.get("merge_device_ids", []) if x != keep.id and x not in others]
        if not others:
            raise HTTPException(status_code=400, detail="Nothing to merge")
        now = datetime.now(timezone.utc)
        for oid in others:
            o = db.get(models.Device, oid)
            if not o or o.cleared:
                continue
            for k in ("brand", "model", "device_name", "lp_os", "pc_os", "type", "notes"):
                if not getattr(keep, k) and getattr(o, k):
                    setattr(keep, k, getattr(o, k))
            o.cleared, o.cleared_at, o.cleared_by_id = True, now, actor.id
            o.clearance_notes = f"Merged into device #{keep.id} (data issue #{issue.id})"
            _history(db, o, actor=actor, note=f"Merged into device #{keep.id}")
        _history(db, keep, actor=actor, note="Kept in merge of " + ", ".join(f"#{x}" for x in others))
        return f"Merged into device #{keep.id}"

    if action == "assign":
        if body.get("department_id") or body.get("company_id"):
            u = db.get(models.User, body.get("user_id") or issue.user_id)
            if not u:
                raise HTTPException(status_code=400, detail="User not found")
            if body.get("department_id"):
                dept = db.get(models.Department, body["department_id"])
                loc = db.get(models.Location, u.location_id) if u.location_id else None
                if not dept or (loc and dept.site_id != loc.site_id):
                    raise HTTPException(status_code=400, detail="Department doesn't belong to the user's site")
                u.department_id = dept.id
            if body.get("company_id"):
                u.company_id = body["company_id"]
            return f"Updated user #{u.id}"
        d = device(body.get("device_id") or issue.device_id)
        new_uid = body.get("user_id")
        if new_uid is not None and not db.get(models.User, new_uid):
            raise HTTPException(status_code=400, detail="User not found")
        old = d.assigned_user_id
        d.assigned_user_id = new_uid
        if new_uid:
            u = db.get(models.User, new_uid)
            if u.location_id:
                d.location_id = u.location_id
        _history(db, d, actor=actor, note=f"Assigned from data issue #{issue.id}", from_user=old, to_user=new_uid)
        return f"Assigned device #{d.id}"

    raise HTTPException(status_code=400, detail="Unknown action")
