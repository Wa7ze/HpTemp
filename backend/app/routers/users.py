from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session, joinedload
from ..pagination import Page
from ..database import get_db
from .. import models, schemas, crypto
from ..auth import hash_password, verify_password
from .auth import get_current_user_dep, require_admin, require_inventory_access

router = APIRouter()


@router.get("", response_model=list[schemas.UserResponse])
def get_users(
    response: Response,
    page: Page = Depends(),
    db: Session = Depends(get_db),
    _: models.User = Depends(require_inventory_access),
):
    return page.apply(db.query(models.User).order_by(models.User.id), response)


@router.post("", response_model=schemas.UserResponse)
def create_user(user: schemas.UserCreate, db: Session = Depends(get_db), _: models.User = Depends(require_inventory_access)):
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
    db.commit()
    db.refresh(new_user)
    return new_user


@router.get("/me", response_model=schemas.UserResponse)
def get_me(current_user: models.User = Depends(get_current_user_dep)):
    return current_user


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


@router.patch("/{user_id}", response_model=schemas.UserResponse)
def update_user(user_id: int, data: schemas.UserUpdate, db: Session = Depends(get_db), _: models.User = Depends(require_inventory_access)):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if data.email is not None:
        conflict = db.query(models.User).filter(
            models.User.email_hash == crypto.lookup_hash(data.email),
            models.User.id != user_id,
        ).first()
        if conflict:
            raise HTTPException(status_code=400, detail="Email already in use by another account")
        user.email = data.email
    if data.role is not None:
        user.role = data.role
    db.commit()
    db.refresh(user)
    return user


@router.patch("/{user_id}/set-password")
def admin_set_password(
    user_id: int,
    data: schemas.AdminSetPasswordRequest,
    db: Session = Depends(get_db),
    _: models.User = Depends(require_admin),
):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if len(data.new_password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    rounds = 14 if user.role in {"Admin", "IT Support"} else 12
    user.hashed_password = hash_password(data.new_password, rounds=rounds)
    user.must_change_password = data.force_change
    db.commit()
    return {"ok": True}


@router.delete("/{user_id}", status_code=204)
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    _: models.User = Depends(require_inventory_access),
):
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.role == "Admin":
        raise HTTPException(status_code=400, detail="Cannot delete Admin account")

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

def require_info_logs_access(current_user: models.User = Depends(get_current_user_dep)):
    from fastapi import HTTPException
    if current_user.role not in {"Admin", "IT Support"}:
        raise HTTPException(status_code=403, detail="Access denied")
    return current_user


@router.get("/info-logs", response_model=list[schemas.UserInfoLogResponse])
def get_info_logs(
    response: Response,
    page: Page = Depends(),
    db: Session = Depends(get_db),
    _: models.User = Depends(require_info_logs_access),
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
    admin: models.User = Depends(require_info_logs_access),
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
