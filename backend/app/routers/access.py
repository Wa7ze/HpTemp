"""Users & Access: groups, permission toggles, extra grants and the audit log.
Every change is recorded in access_audit. Two safeguards apply to every
change: nobody can remove their own access management, and at least one
active user must keep it."""
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, cache, permissions
from ..permissions import require, CATALOG, ALL_PERMISSIONS
from .devices import user_names

router = APIRouter()
MANAGE = require("access.manage")


class GroupBody(BaseModel):
    name: str | None = None
    description: str | None = None
    permissions: list[str] | None = None


class IdsBody(BaseModel):
    group_ids: list[int]


class PermsBody(BaseModel):
    permissions: list[str]


def _check_perms(perms: list[str]) -> list[str]:
    bad = [p for p in perms if p not in ALL_PERMISSIONS]
    if bad:
        raise HTTPException(status_code=400, detail=f"Unknown permission: {', '.join(bad)}")
    return sorted(set(perms))


def _guard(db: Session, actor: models.User) -> None:
    """Run after a change has been flushed: undo it if it breaks a safeguard."""
    cache.invalidate("perms:")
    holders = permissions.holders(db, "access.manage")
    if actor.id not in holders:
        db.rollback()
        raise HTTPException(status_code=400, detail="You cannot remove your own access management")
    if not holders:
        db.rollback()
        raise HTTPException(status_code=400, detail="At least one user must keep access management")


def _sync_role(db: Session, user: models.User) -> None:
    user.role = permissions.legacy_role_for(db, user.id)


def _group_out(db: Session, g: models.AccessGroup) -> dict:
    perms = sorted(p for (p,) in db.query(models.GroupPermission.permission).filter(models.GroupPermission.group_id == g.id))
    members = db.query(models.UserGroup).filter(models.UserGroup.group_id == g.id).count()
    return {"id": g.id, "name": g.name, "description": g.description, "is_system": g.is_system,
            "legacy_role": g.legacy_role, "permissions": perms, "member_count": members}


def apply_user_groups(db: Session, actor: models.User, user: models.User, group_ids: list[int]) -> None:
    """Replace a user's groups (shared with the legacy role endpoint)."""
    valid = {gid for (gid,) in db.query(models.AccessGroup.id).filter(models.AccessGroup.id.in_(group_ids or [-1]))}
    if set(group_ids) - valid:
        raise HTTPException(status_code=400, detail="Unknown group")
    before = sorted(gid for (gid,) in db.query(models.UserGroup.group_id).filter(models.UserGroup.user_id == user.id))
    if before == sorted(valid):
        return
    db.query(models.UserGroup).filter(models.UserGroup.user_id == user.id).delete(synchronize_session=False)
    for gid in sorted(valid):
        db.add(models.UserGroup(user_id=user.id, group_id=gid))
    db.flush()
    _guard(db, actor)
    _sync_role(db, user)
    names = {g.id: g.name for g in db.query(models.AccessGroup)}
    db.add(models.AccessAudit(actor_id=actor.id, target_user_id=user.id, action="set_groups",
                              before=[names.get(i, i) for i in before], after=[names[i] for i in sorted(valid)]))


# ── Catalog ──────────────────────────────────────────────────────────────────

@router.get("/permissions")
def get_catalog(_: models.User = Depends(MANAGE)):
    return [{"module": m, "permissions": [{"key": k, "label": en, "label_ar": ar} for k, en, ar in items]}
            for m, items in CATALOG]


# ── Groups ───────────────────────────────────────────────────────────────────

@router.get("/groups")
def list_groups(db: Session = Depends(get_db), _: models.User = Depends(MANAGE)):
    return [_group_out(db, g) for g in db.query(models.AccessGroup).order_by(models.AccessGroup.id)]


@router.post("/groups")
def create_group(body: GroupBody, db: Session = Depends(get_db), actor: models.User = Depends(MANAGE)):
    name = (body.name or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Group name is required")
    if db.query(models.AccessGroup.id).filter(models.AccessGroup.name == name).first():
        raise HTTPException(status_code=400, detail="A group with this name already exists")
    g = models.AccessGroup(name=name, description=(body.description or "").strip() or None)
    db.add(g)
    db.flush()
    perms = _check_perms(body.permissions or [])
    for p in perms:
        db.add(models.GroupPermission(group_id=g.id, permission=p))
    db.add(models.AccessAudit(actor_id=actor.id, group_id=g.id, action="create_group", after={"name": name, "permissions": perms}))
    db.commit()
    return _group_out(db, g)


@router.patch("/groups/{group_id}")
def rename_group(group_id: int, body: GroupBody, db: Session = Depends(get_db), actor: models.User = Depends(MANAGE)):
    g = db.get(models.AccessGroup, group_id)
    if not g:
        raise HTTPException(status_code=404, detail="Group not found")
    before = {"name": g.name, "description": g.description}
    if body.name is not None:
        name = body.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="Group name is required")
        if db.query(models.AccessGroup.id).filter(models.AccessGroup.name == name, models.AccessGroup.id != g.id).first():
            raise HTTPException(status_code=400, detail="A group with this name already exists")
        g.name = name
    if body.description is not None:
        g.description = body.description.strip() or None
    db.add(models.AccessAudit(actor_id=actor.id, group_id=g.id, action="rename_group", before=before,
                              after={"name": g.name, "description": g.description}))
    db.commit()
    return _group_out(db, g)


@router.put("/groups/{group_id}/permissions")
def set_group_permissions(group_id: int, body: PermsBody, db: Session = Depends(get_db), actor: models.User = Depends(MANAGE)):
    g = db.get(models.AccessGroup, group_id)
    if not g:
        raise HTTPException(status_code=404, detail="Group not found")
    if g.is_system:
        raise HTTPException(status_code=400, detail="The Administrators group always has every permission")
    perms = _check_perms(body.permissions)
    before = sorted(p for (p,) in db.query(models.GroupPermission.permission).filter(models.GroupPermission.group_id == g.id))
    db.query(models.GroupPermission).filter(models.GroupPermission.group_id == g.id).delete(synchronize_session=False)
    for p in perms:
        db.add(models.GroupPermission(group_id=g.id, permission=p))
    db.flush()
    _guard(db, actor)
    db.add(models.AccessAudit(actor_id=actor.id, group_id=g.id, action="set_group_permissions", before=before, after=perms))
    db.commit()
    return _group_out(db, g)


@router.delete("/groups/{group_id}", status_code=204)
def delete_group(group_id: int, db: Session = Depends(get_db), actor: models.User = Depends(MANAGE)):
    g = db.get(models.AccessGroup, group_id)
    if not g:
        raise HTTPException(status_code=404, detail="Group not found")
    if g.is_system:
        raise HTTPException(status_code=400, detail="The Administrators group cannot be deleted")
    member_ids = [uid for (uid,) in db.query(models.UserGroup.user_id).filter(models.UserGroup.group_id == g.id)]
    snapshot = {"name": g.name, "members": member_ids}
    db.query(models.UserGroup).filter(models.UserGroup.group_id == g.id).delete(synchronize_session=False)
    db.query(models.GroupPermission).filter(models.GroupPermission.group_id == g.id).delete(synchronize_session=False)
    db.delete(g)
    db.flush()
    _guard(db, actor)
    for uid in member_ids:
        u = db.get(models.User, uid)
        if u:
            _sync_role(db, u)
            db.add(models.AccessAudit(actor_id=actor.id, target_user_id=uid, group_id=group_id,
                                      action="removed_by_group_delete", before=[snapshot["name"]], after=[]))
    db.add(models.AccessAudit(actor_id=actor.id, group_id=group_id, action="delete_group", before=snapshot))
    db.commit()


# ── Users ────────────────────────────────────────────────────────────────────

def _devices_by_user(db: Session) -> dict[int, list[models.Device]]:
    out: dict[int, list[models.Device]] = {}
    for d in db.query(models.Device).filter(models.Device.cleared == False, models.Device.assigned_user_id.isnot(None)):
        out.setdefault(d.assigned_user_id, []).append(d)
    return out


@router.get("/users")
def list_users(
    search: str | None = Query(None),
    site_id: int | None = Query(None),
    location_id: int | None = Query(None),
    company_id: int | None = Query(None),
    department_id: int | None = Query(None),
    group_id: int | None = Query(None),
    include_inactive: bool = Query(True),
    db: Session = Depends(get_db),
    _: models.User = Depends(MANAGE),
):
    users = db.query(models.User).order_by(models.User.id).all()
    locs = {l.id: l for l in db.query(models.Location)}
    groups_of: dict[int, list[int]] = {}
    for uid, gid in db.query(models.UserGroup.user_id, models.UserGroup.group_id):
        groups_of.setdefault(uid, []).append(gid)
    extra_of: dict[int, int] = {}
    for (uid,) in db.query(models.UserPermission.user_id):
        extra_of[uid] = extra_of.get(uid, 0) + 1
    devs = _devices_by_user(db)
    names = dict(user_names(db))
    q = (search or "").strip().lower()
    rows = []
    for u in users:
        if not include_inactive and not u.is_active:
            continue
        if location_id and u.location_id != location_id:
            continue
        if site_id and (locs.get(u.location_id).site_id if u.location_id in locs else None) != site_id:
            continue
        if company_id and u.company_id != company_id:
            continue
        if department_id and u.department_id != department_id:
            continue
        if group_id and group_id not in groups_of.get(u.id, []):
            continue
        computers = [x for d in devs.get(u.id, []) for x in (d.device_name, d.pc_name) if x]
        name = names.get(u.id) or u.name or ""
        if q and not (q in name.lower() or q in (u.employee_no or "").lower()
                      or any(q in c.lower() for c in computers) or q in (u.email or "").lower()):
            continue
        rows.append({
            "id": u.id, "name": name, "email": u.email, "role": u.role,
            "employee_no": u.employee_no, "title": u.title,
            "location_id": u.location_id, "company_id": u.company_id, "department_id": u.department_id,
            "site_id": locs[u.location_id].site_id if u.location_id in locs else None,
            "group_ids": sorted(groups_of.get(u.id, [])), "extra_count": extra_of.get(u.id, 0),
            "computers": computers, "is_active": u.is_active, "can_login": u.can_login,
            "is_shared_account": u.is_shared_account, "last_login": u.last_login,
        })
    return rows


@router.get("/users/{user_id}")
def user_detail(user_id: int, db: Session = Depends(get_db), _: models.User = Depends(MANAGE)):
    u = db.get(models.User, user_id)
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    names = dict(user_names(db))
    eff = permissions.effective_permissions(db, u.id)
    group_ids = sorted(gid for (gid,) in db.query(models.UserGroup.group_id).filter(models.UserGroup.user_id == u.id))
    extra = sorted(p for (p,) in db.query(models.UserPermission.permission).filter(models.UserPermission.user_id == u.id))
    audit = (db.query(models.AccessAudit).filter(models.AccessAudit.target_user_id == u.id)
               .order_by(models.AccessAudit.created_at.desc(), models.AccessAudit.id.desc()).limit(200).all())
    devices = (db.query(models.Device).filter(models.Device.assigned_user_id == u.id)
                 .order_by(models.Device.cleared, models.Device.id).all())
    reports = [{"id": r.id, "name": names.get(r.id, "")} for r in
               db.query(models.User.id).filter(models.User.manager_id == u.id)]
    return {
        "user": {
            "id": u.id, "name": names.get(u.id) or u.name, "email": u.email, "role": u.role,
            "employee_no": u.employee_no, "title": u.title,
            "location_id": u.location_id, "company_id": u.company_id, "department_id": u.department_id,
            "manager_id": u.manager_id, "manager_name": names.get(u.manager_id) if u.manager_id else None,
            "department_candidates": u.department_candidates or [],
            "is_active": u.is_active, "can_login": u.can_login, "is_shared_account": u.is_shared_account,
            "legacy_location": u.location, "last_login": u.last_login, "created_at": u.created_at,
        },
        "reports": reports,
        "devices": [{"id": d.id, "type": d.type, "brand": d.brand, "model": d.model, "serial_number": d.serial_number,
                     "device_name": d.device_name, "has_laptop": d.has_laptop, "has_pc": d.has_pc,
                     "cleared": d.cleared, "location_id": d.location_id} for d in devices],
        "group_ids": group_ids,
        "extra_permissions": extra,
        "effective": [{"permission": p, "sources": s} for p, s in sorted(eff.items())],
        "audit": [{"id": a.id, "action": a.action, "before": a.before, "after": a.after,
                   "actor": names.get(a.actor_id) if a.actor_id else None, "created_at": a.created_at} for a in audit],
    }


@router.put("/users/{user_id}/groups")
def set_user_groups(user_id: int, body: IdsBody, db: Session = Depends(get_db), actor: models.User = Depends(MANAGE)):
    u = db.get(models.User, user_id)
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    apply_user_groups(db, actor, u, body.group_ids)
    db.commit()
    return user_detail(user_id, db, actor)


@router.put("/users/{user_id}/permissions")
def set_user_permissions(user_id: int, body: PermsBody, db: Session = Depends(get_db), actor: models.User = Depends(MANAGE)):
    u = db.get(models.User, user_id)
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    perms = _check_perms(body.permissions)
    before = sorted(p for (p,) in db.query(models.UserPermission.permission).filter(models.UserPermission.user_id == u.id))
    if before != perms:
        db.query(models.UserPermission).filter(models.UserPermission.user_id == u.id).delete(synchronize_session=False)
        for p in perms:
            db.add(models.UserPermission(user_id=u.id, permission=p))
        db.flush()
        _guard(db, actor)
        db.add(models.AccessAudit(actor_id=actor.id, target_user_id=u.id, action="set_extra_permissions",
                                  before=before, after=perms))
        db.commit()
    return user_detail(user_id, db, actor)
