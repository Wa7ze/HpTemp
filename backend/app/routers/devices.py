from fastapi import APIRouter, Depends, Query, HTTPException, UploadFile, File, Response
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_, func
from datetime import datetime, timezone, timedelta
from typing import Optional, List
from ..database import get_db
from .. import models, schemas, crypto, cache
from ..auth import hash_password
from ..images import process_upload
from ..pagination import Page
from .auth import get_current_user_dep
from ..permissions import require
import re

router = APIRouter()


def user_names(db: Session) -> list[tuple[int, str]]:
    """(id, decrypted name) for every user — cached, since names are encrypted
    and can only be searched in Python. Invalidated on any write request."""
    def load():
        rows = db.query(models.User.id, models.User._name).all()
        return [(uid, crypto.safe_decrypt(enc) or "") for uid, enc in rows]
    return cache.get_or_set("users:names", 60, load)


def _attach_photo_counts(db: Session, devices) -> None:
    if not devices:
        return
    counts = dict(
        db.query(models.DevicePhoto.device_id, func.count(models.DevicePhoto.id))
        .filter(models.DevicePhoto.device_id.in_([d.id for d in devices]))
        .group_by(models.DevicePhoto.device_id)
        .all()
    )
    for d in devices:
        d.photo_count = counts.get(d.id, 0)


# ── Stats ────────────────────────────────────────────────────────────────────

@router.get("/stats", response_model=schemas.StatsResponse)
def get_stats(db: Session = Depends(get_db), _: models.User = Depends(get_current_user_dep)):  # any authenticated user
    def load():
        # One round-trip per table using conditional aggregates instead of 5 COUNTs
        cutoff = datetime.now(timezone.utc) - timedelta(hours=2)
        laptops, desktops = (db.query(
            func.count().filter(models.Device.has_laptop == True),
            func.count().filter(models.Device.has_pc == True),
        ).filter(models.Device.cleared == False).one())
        total_users, active_sessions = db.query(
            func.count().filter(models.User.role != "Admin"),
            func.count().filter(models.User.last_login >= cutoff),
        ).one()
        closed = db.query(func.count(models.Ticket.id)).filter(models.Ticket.status == "Closed").scalar()
        return {
            "total_devices": laptops + desktops,
            "total_users": total_users,
            "closed_tickets": closed,
            "active_sessions": active_sessions,
            "laptops": laptops,
            "desktops": desktops,
        }
    return cache.get_or_set("devices:stats", 30, load)


# ── Filter options (for dropdowns) ───────────────────────────────────────────

@router.get("/options")
def get_options(db: Session = Depends(get_db), _: models.User = Depends(require("inventory.view"))):
    return cache.get_or_set("devices:options", 120, lambda: _load_options(db))


def _load_options(db: Session) -> dict:
    def uniq(col):
        return sorted({v for (v,) in db.query(col).filter(col.isnot(None)).distinct() if v and str(v).strip()})

    all_os = sorted(set(
        uniq(models.Device.lp_os) + uniq(models.Device.pc_os)
    ))

    # Sites: DB-ordered Site table first, then any device.site values not in the table
    db_sites = [s.name for s in db.query(models.Site).order_by(models.Site.id).all()]
    extra_sites = [v for v in uniq(models.Device.site) if v not in db_sites]

    return {
        "sites":     db_sites + extra_sites,
        "locations": uniq(models.Device.location),
        "brands":    uniq(models.Device.brand),
        "os":        all_os,
    }


# ── List (active inventory) ───────────────────────────────────────────────────

@router.get("", response_model=List[schemas.DeviceResponse])
def get_devices(
    search:   str = Query(None),
    site:     str = Query(None),
    location: str = Query(None),
    brand:    str = Query(None),
    os:       str = Query(None),
    dtype:    str = Query(None),   # "laptop" | "pc" | "both"
    db: Session = Depends(get_db),
    _: models.User = Depends(require("inventory.view")),
):
    q = (db.query(models.Device)
           .options(joinedload(models.Device.assigned_user))
           .filter(models.Device.cleared == False))

    if site:
        q = q.filter(models.Device.site == site)
    if search:
        q = q.filter(or_(
            models.Device.device_name.ilike(f"%{search}%"),
            models.Device.brand.ilike(f"%{search}%"),
            models.Device.model.ilike(f"%{search}%"),
            models.Device.serial_number.ilike(f"%{search}%"),
            models.Device.location.ilike(f"%{search}%"),
            models.Device.ext_num.ilike(f"%{search}%"),
            models.Device.employee_num.ilike(f"%{search}%"),
            models.Device.ip_address.ilike(f"%{search}%"),
        ))
    if location:
        q = q.filter(models.Device.location == location)
    if brand:
        q = q.filter(models.Device.brand == brand)
    if os:
        q = q.filter(or_(
            models.Device.lp_os.ilike(f"%{os}%"),
            models.Device.pc_os.ilike(f"%{os}%"),
        ))
    if dtype == "laptop":
        q = q.filter(models.Device.has_laptop == True)
    elif dtype == "pc":
        q = q.filter(models.Device.has_pc == True)
    elif dtype == "both":
        q = q.filter(models.Device.has_laptop == True, models.Device.has_pc == True)

    devices = q.all()

    # Python-side name search (name is encrypted — can't use SQL LIKE)
    if search:
        search_lower = search.lower()
        matched_uids = {uid for uid, name in user_names(db) if search_lower in name.lower()}
        if matched_uids:
            found_ids = {d.id for d in devices}
            extra_q = (db.query(models.Device)
                         .options(joinedload(models.Device.assigned_user))
                         .filter(models.Device.cleared == False,
                                 models.Device.assigned_user_id.in_(matched_uids)))
            if found_ids:
                extra_q = extra_q.filter(~models.Device.id.in_(found_ids))
            devices = list(devices) + extra_q.all()

    _attach_photo_counts(db, devices)
    return devices


# ── Clearances list ───────────────────────────────────────────────────────────

@router.get("/clearances", response_model=List[schemas.DeviceResponse])
def get_clearances(
    response: Response,
    page: Page = Depends(),
    db: Session = Depends(get_db),
    _: models.User = Depends(require("inventory.view")),
):
    q = (db.query(models.Device)
           .options(joinedload(models.Device.assigned_user))
           .filter(models.Device.cleared == True)
           .order_by(models.Device.cleared_at.desc(), models.Device.id.desc()))
    devices = page.apply(q, response)
    _attach_photo_counts(db, devices)
    return devices


# ── My devices (employee) ─────────────────────────────────────────────────────

@router.get("/my", response_model=List[schemas.DeviceResponse])
def get_my_devices(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user_dep)):
    return (db.query(models.Device)
              .options(joinedload(models.Device.assigned_user))
              .filter(models.Device.assigned_user_id == current_user.id,
                      models.Device.cleared == False)
              .all())


# ── Create ────────────────────────────────────────────────────────────────────

@router.post("", response_model=schemas.DeviceResponse)
def create_device(
    data: schemas.DeviceCreate,
    db: Session = Depends(get_db),
    _: models.User = Depends(require("inventory.edit")),
):
    name = " ".join(data.employee_name.strip().split()).title()
    uid = next((i for i, n in user_names(db) if n.lower() == name.lower()), None)
    user = db.get(models.User, uid) if uid else None
    if not user:
        parts = name.split()
        first_initial = re.sub(r"[^a-z]", "", parts[0].lower())[:1]
        last_name = re.sub(r"[^a-z]", "", parts[-1].lower())
        base = first_initial + last_name
        email = f"{base}@alessa.com.sa"
        suffix = 1
        while db.query(models.User).filter(models.User.email_hash == crypto.lookup_hash(email)).first():
            email = f"{base}{suffix}@alessa.com.sa"
            suffix += 1
        user = models.User(name=name, email=email, role="Employee",
                           location=data.location,
                           hashed_password=hash_password("Password@123"))
        db.add(user)
        db.flush()

    device = models.Device(
        assigned_user_id=user.id,
        site=data.site,
        location=data.location,
        device_name=data.device_name,
        brand=data.brand,
        model=data.model,
        serial_number=data.serial_number,
        has_laptop=data.has_laptop,
        has_pc=data.has_pc,
        lp_os=data.lp_os,
        pc_os=data.pc_os,
        screen_count=data.screen_count,
        ext_num=data.ext_num,
        employee_num=data.employee_num,
        ip_address=data.ip_address,
    )
    db.add(device)
    db.commit()
    db.refresh(device)
    return device


# ── Update ────────────────────────────────────────────────────────────────────

@router.patch("/{device_id}", response_model=schemas.DeviceResponse)
def update_device(
    device_id: int,
    data: schemas.DeviceUpdate,
    db: Session = Depends(get_db),
    _: models.User = Depends(require("inventory.edit")),
):
    device = (db.query(models.Device)
                .options(joinedload(models.Device.assigned_user))
                .filter(models.Device.id == device_id).first())
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    for field, value in data.model_dump(exclude_none=True).items():
        setattr(device, field, value)
    db.commit()
    db.refresh(device)
    return device


# ── Clear (soft-delete → clearances) ─────────────────────────────────────────

@router.patch("/{device_id}/clear", response_model=schemas.DeviceResponse)
def clear_device(
    device_id: int,
    data: schemas.DeviceClear,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require("inventory.clear")),
):
    device = db.query(models.Device).filter(models.Device.id == device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    device.cleared = True
    device.cleared_at = datetime.now(timezone.utc)
    device.cleared_by_id = current_user.id
    device.clearance_notes = data.clearance_notes
    db.commit()
    db.refresh(device)
    return device


# ── Restore from clearances ───────────────────────────────────────────────────

@router.patch("/{device_id}/restore", response_model=schemas.DeviceResponse)
def restore_device(
    device_id: int,
    db: Session = Depends(get_db),
    _: models.User = Depends(require("inventory.clear")),
):
    device = (db.query(models.Device)
                .options(joinedload(models.Device.assigned_user))
                .filter(models.Device.id == device_id).first())
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    device.cleared = False
    device.cleared_at = None
    device.cleared_by_id = None
    device.clearance_notes = None
    db.commit()
    db.refresh(device)
    return device


def _photo_meta(p: models.DevicePhoto) -> dict:
    return {"id": p.id, "device_id": p.device_id, "filename": p.filename,
            "thumb_data": p.thumb_data, "created_at": p.created_at}


# Plain `def`: runs in the thread pool so image re-encoding doesn't block the server
@router.post("/{device_id}/photos", response_model=schemas.DevicePhotoResponse)
def upload_photo(
    device_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _: models.User = Depends(require("inventory.edit")),
):
    if file.size and file.size > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large (max 10 MB)")
    if not db.get(models.Device, device_id):
        raise HTTPException(status_code=404, detail="Device not found")
    content = file.file.read()
    full, thumb = process_upload(content, file.content_type or "application/octet-stream")
    photo = models.DevicePhoto(device_id=device_id, filename=file.filename,
                               photo_data=full, thumb_data=thumb)
    db.add(photo)
    db.commit()
    db.refresh(photo)
    return _photo_meta(photo)


@router.get("/{device_id}/photos", response_model=list[schemas.DevicePhotoResponse])
def get_photos(
    device_id: int,
    db: Session = Depends(get_db),
    _: models.User = Depends(require("inventory.view")),
):
    photos = (db.query(models.DevicePhoto)
                .filter(models.DevicePhoto.device_id == device_id)
                .order_by(models.DevicePhoto.created_at).all())
    return [_photo_meta(p) for p in photos]


@router.get("/photos/{photo_id}", response_model=schemas.DevicePhotoResponse)
def get_photo_full(
    photo_id: int,
    db: Session = Depends(get_db),
    _: models.User = Depends(require("inventory.view")),
):
    photo = db.query(models.DevicePhoto).filter(models.DevicePhoto.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")
    return {**_photo_meta(photo), "photo_data": photo.photo_data}


@router.delete("/photos/{photo_id}", status_code=204)
def delete_photo(
    photo_id: int,
    db: Session = Depends(get_db),
    _: models.User = Depends(require("inventory.edit")),
):
    photo = db.query(models.DevicePhoto).filter(models.DevicePhoto.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")
    db.delete(photo)
    db.commit()
