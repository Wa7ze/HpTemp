from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session, joinedload
from ..pagination import Page
from ..database import get_db
from .. import models, schemas, crypto
from ..auth import hash_password, verify_password
from .. import permissions
from ..permissions import require
from .auth import get_current_user_dep, me_payload

router = APIRouter()


@router.get("", response_model=list[schemas.UserResponse])
def get_users(
    response: Response,
    page: Page = Depends(),
    db: Session = Depends(get_db),
    _: models.User = Depends(require("users.view")),
):
    return page.apply(db.query(models.User).order_by(models.User.id), response)


def set_role(db: Session, actor: models.User, user: models.User, role: str) -> None:
    """Legacy role change: maps the role onto its seeded group (replacing the
    user's other role groups) and records it in the access audit."""
    from .access import apply_user_groups
    role_groups = {g.legacy_role: g for g in db.query(models.AccessGroup).filter(models.AccessGroup.legacy_role.isnot(None))}
    current = {gid for (gid,) in db.query(models.UserGroup.group_id).filter(models.UserGroup.user_id == user.id)}
    role_gids = {g.id for g in role_groups.values()}
    new = (current - role_gids) | ({role_groups[role].id} if role in role_groups else set())
    apply_user_groups(db, actor, user, sorted(new))


@router.post("", response_model=schemas.UserResponse)
def create_user(user: schemas.UserCreate, db: Session = Depends(get_db),
                actor: models.User = Depends(require("users.create"))):
    if user.role and user.role != "Employee" and not permissions.has(db, actor, "access.manage"):
        raise HTTPException(status_code=403, detail="Only users who manage access can assign roles")
    existing = db.query(models.User).filter(
        models.User.email_hash == crypto.lookup_hash(user.email)
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    new_user = models.User(
        name=user.name,
        email=user.email,
        role=user.role,
        location=user.location,
        hashed_password=hash_password(user.password),
        must_change_password=True,
    )
    db.add(new_user)
    db.flush()
    if user.role and user.role != "Employee":
        set_role(db, actor, new_user, user.role)
    db.commit()
    db.refresh(new_user)
    return new_user


@router.get("/me", response_model=schemas.MeResponse)
def get_me(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user_dep)):
    return {**schemas.UserResponse.model_validate(current_user).model_dump(), **me_payload(db, current_user)}


@router.post("/me/change-password")
def change_own_password(
    data: schemas.ChangePasswordRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    if not verify_password(data.current_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if len(data.new_password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    was_first = current_user.must_change_password
    rounds = 14 if current_user.role in {"Admin", "IT Support"} else 12
    current_user.hashed_password = hash_password(data.new_password, rounds=rounds)
    current_user.must_change_password = False
    db.commit()
    return {"ok": True, "was_first_login": was_first}


@router.patch("/me/profile", response_model=schemas.UserResponse)
def update_own_profile(
    data: schemas.ProfileUpdateRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    changes: list[tuple[str, str | None, str | None]] = []

    if data.name is not None:
        stripped = " ".join(data.name.strip().split()).title()
        if stripped and stripped != current_user.name:
            changes.append(("name", current_user.name, stripped))
            current_user.name = stripped

    if data.email is not None:
        new_email = data.email.strip().lower()
        if new_email and new_email != current_user.email:
            conflict = db.query(models.User).filter(
                models.User.email_hash == crypto.lookup_hash(new_email),
                models.User.id != current_user.id,
            ).first()
            if conflict:
                raise HTTPException(status_code=400, detail="Email already in use")
            changes.append(("email", current_user.email, new_email))
            current_user.email = new_email

    if data.ext_num is not None:
        new_val = data.ext_num.strip() or None
        device = db.query(models.Device).filter(
            models.Device.assigned_user_id == current_user.id,
            models.Device.cleared == False,
        ).first()
        old_val = device.ext_num if device else None
        if new_val != old_val:
            changes.append(("ext_num", old_val, new_val))
            if device:
                device.ext_num = new_val

    if data.employee_num is not None:
        device = db.query(models.Device).filter(
            models.Device.assigned_user_id == current_user.id,
            models.Device.cleared == False,
        ).first()
        # Only allow edit if currently empty
        if device and not device.employee_num:
            new_val = data.employee_num.strip() or None
            if new_val:
                changes.append(("employee_num", None, new_val))
                device.employee_num = new_val

    if data.ip_address is not None:
        new_val = data.ip_address.strip() or None
        device = db.query(models.Device).filter(
            models.Device.assigned_user_id == current_user.id,
            models.Device.cleared == False,
        ).first()
        old_val = device.ip_address if device else None
        if new_val != old_val:
            changes.append(("ip_address", old_val, new_val))
            if device:
                device.ip_address = new_val

    # Log all changes
    for field, old, new in changes:
        log = models.UserInfoLog(
            user_id=current_user.id,
            changed_by_id=current_user.id,
            field_name=field,
            old_value=old,
            new_value=new,
            is_first_login=data.is_first_login,
        )
        db.add(log)

    db.commit()
    db.refresh(current_user)
    return current_user


STRUCTURE_FIELDS = ("location_id", "company_id", "department_id", "manager_id")


@router.patch("/{user_id}", response_model=schemas.UserResponse)
def update_user(user_id: int, data: schemas.UserUpdate, db: Session = Depends(get_db),
                actor: models.User = Depends(require("users.edit"))):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    sent = data.model_dump(exclude_unset=True)
    touches_structure = any(f in sent for f in STRUCTURE_FIELDS) or any(f in STRUCTURE_FIELDS for f in data.clear_fields)
    if touches_structure and not permissions.has(db, actor, "structure.manage"):
        raise HTTPException(status_code=403, detail="Changing location, company, department or manager needs structure access")
    if data.role is not None and data.role != user.role and not permissions.has(db, actor, "access.manage"):
        raise HTTPException(status_code=403, detail="Only users who manage access can change roles")
    if data.email is not None:
        conflict = db.query(models.User).filter(
            models.User.email_hash == crypto.lookup_hash(data.email),
            models.User.id != user_id,
        ).first()
        if conflict:
            raise HTTPException(status_code=400, detail="Email already in use by another account")
        user.email = data.email
    if data.name is not None and data.name.strip():
        user.name = " ".join(data.name.split())
    if data.title is not None:
        user.title = data.title.strip() or None
    if data.employee_no is not None:
        emp = data.employee_no.strip().upper().replace(" ", "") or None
        if emp and db.query(models.User.id).filter(models.User.employee_no == emp, models.User.id != user.id).first():
            raise HTTPException(status_code=400, detail="Employee number already in use")
        user.employee_no = emp
    for f in STRUCTURE_FIELDS:
        if f in sent and sent[f] is not None:
            setattr(user, f, sent[f])
    for f in data.clear_fields:
        if f in STRUCTURE_FIELDS + ("title", "employee_no"):
            setattr(user, f, None)
    if user.manager_id == user.id:
        raise HTTPException(status_code=400, detail="A user cannot be their own manager")
    if data.department_id:
        dept = db.get(models.Department, data.department_id)
        loc = db.get(models.Location, user.location_id) if user.location_id else None
        if not dept:
            raise HTTPException(status_code=400, detail="Unknown department")
        # A department belongs to a site; the user's location must be in that site
        if loc and dept.site_id != loc.site_id:
            raise HTTPException(status_code=400, detail="Department belongs to a different site than the user's location")
    if data.is_active is not None and data.is_active != user.is_active:
        if not data.is_active:
            if user.id == actor.id:
                raise HTTPException(status_code=400, detail="You cannot deactivate your own account")
            if permissions.holders(db, "access.manage") == {user.id}:
                raise HTTPException(status_code=400, detail="Cannot deactivate the last user who manages access")
        user.is_active = data.is_active
        db.add(models.AccessAudit(actor_id=actor.id, target_user_id=user.id,
                                  action="activate" if data.is_active else "deactivate"))
    if data.role is not None and data.role != user.role:
        set_role(db, actor, user, data.role)
    db.commit()
    db.refresh(user)
    return user


@router.patch("/{user_id}/set-password")
def admin_set_password(
    user_id: int,
    data: schemas.AdminSetPasswordRequest,
    db: Session = Depends(get_db),
    actor: models.User = Depends(require("users.set_password")),
):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if len(data.new_password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    rounds = 14 if user.role in {"Admin", "IT Support"} else 12
    user.hashed_password = hash_password(data.new_password, rounds=rounds)
    user.must_change_password = data.force_change
    db.add(models.AccessAudit(actor_id=actor.id, target_user_id=user.id, action="set_password"))
    db.commit()
    return {"ok": True}


@router.delete("/{user_id}", status_code=204)
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    actor: models.User = Depends(require("users.delete")),
):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.role == "Admin":
        raise HTTPException(status_code=400, detail="Cannot delete Admin account")
    if user.id == actor.id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account")
    if user.id in permissions.holders(db, "access.manage") and not (permissions.holders(db, "access.manage") - {user.id}):
        raise HTTPException(status_code=400, detail="Cannot delete the last user who manages access")

    # Detach references from the structure / access / history tables
    db.query(models.User).filter(models.User.manager_id == user_id).update({"manager_id": None}, synchronize_session=False)
    db.query(models.Department).filter(models.Department.head_user_id == user_id).update({"head_user_id": None}, synchronize_session=False)
    db.query(models.UserGroup).filter(models.UserGroup.user_id == user_id).delete(synchronize_session=False)
    db.query(models.UserPermission).filter(models.UserPermission.user_id == user_id).delete(synchronize_session=False)
    for col in ("from_user_id", "to_user_id", "changed_by_id"):
        db.query(models.DeviceHistory).filter(getattr(models.DeviceHistory, col) == user_id).update({col: None}, synchronize_session=False)
    db.query(models.DataIssue).filter(models.DataIssue.user_id == user_id).update({"user_id": None}, synchronize_session=False)
    db.query(models.DataIssue).filter(models.DataIssue.resolved_by_id == user_id).update({"resolved_by_id": None}, synchronize_session=False)
    for col in ("actor_id", "target_user_id"):
        db.query(models.AccessAudit).filter(getattr(models.AccessAudit, col) == user_id).update({col: None}, synchronize_session=False)
    db.query(models.ImportBatch).filter(models.ImportBatch.created_by_id == user_id).update({"created_by_id": None}, synchronize_session=False)

    # Unassign devices
    db.query(models.Device).filter(
        models.Device.assigned_user_id == user_id
    ).update({"assigned_user_id": None}, synchronize_session=False)

    # Delete info logs
    db.query(models.UserInfoLog).filter(
        models.UserInfoLog.user_id == user_id
    ).delete(synchronize_session=False)

    # Delete ticket photos then tickets
    ticket_ids = [t.id for t in db.query(models.Ticket).filter(models.Ticket.creator_id == user_id).all()]
    if ticket_ids:
        db.query(models.TicketPhoto).filter(
            models.TicketPhoto.ticket_id.in_(ticket_ids)
        ).delete(synchronize_session=False)
        db.query(models.Ticket).filter(models.Ticket.creator_id == user_id).delete(synchronize_session=False)

    db.delete(user)
    db.commit()


# ── Info logs (admin) ─────────────────────────────────────────────────────────

@router.get("/info-logs", response_model=list[schemas.UserInfoLogResponse])
def get_info_logs(
    response: Response,
    page: Page = Depends(),
    db: Session = Depends(get_db),
    _: models.User = Depends(require("info_updates.view")),
):
    query = (
        db.query(models.UserInfoLog)
        .options(
            joinedload(models.UserInfoLog.user),
            joinedload(models.UserInfoLog.changed_by),
        )
        .order_by(models.UserInfoLog.created_at.desc(), models.UserInfoLog.id.desc())
    )
    return page.apply(query, response)


@router.post("/info-logs/{log_id}/revert")
def revert_info_log(
    log_id: int,
    db: Session = Depends(get_db),
    admin: models.User = Depends(require("info_updates.revert")),
):
    log = db.query(models.UserInfoLog).filter(models.UserInfoLog.id == log_id).first()
    if not log:
        raise HTTPException(status_code=404, detail="Log entry not found")

    user = db.query(models.User).filter(models.User.id == log.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    field = log.field_name
    old_val = log.old_value

    if field == "name":
        user.name = old_val or user.name
    elif field == "email":
        if old_val:
            conflict = db.query(models.User).filter(
                models.User.email_hash == crypto.lookup_hash(old_val),
                models.User.id != user.id,
            ).first()
            if conflict:
                raise HTTPException(status_code=400, detail="Cannot revert: old email is taken")
            user.email = old_val
    else:
        # Device fields: ext_num, employee_num, ip_address
        device = db.query(models.Device).filter(
            models.Device.assigned_user_id == user.id,
            models.Device.cleared == False,
        ).first()
        if device:
            setattr(device, field, old_val)

    # Log the revert action
    revert_log = models.UserInfoLog(
        user_id=user.id,
        changed_by_id=admin.id,
        field_name=field,
        old_value=log.new_value,
        new_value=old_val,
        is_first_login=False,
    )
    db.add(revert_log)
    db.commit()
    return {"ok": True}
