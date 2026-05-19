from fastapi import APIRouter, Depends, Query, HTTPException, UploadFile, File
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_, func
from datetime import datetime, timezone, timedelta
from typing import Optional, List
from ..database import get_db
from .. import models, schemas, crypto
from ..auth import hash_password
from .auth import get_current_user_dep, require_admin, require_inventory_access
import re
import base64

router = APIRouter()


# ── Stats ────────────────────────────────────────────────────────────────────

@router.get("/stats", response_model=schemas.StatsResponse)
def get_stats(db: Session = Depends(get_db), _: models.User = Depends(get_current_user_dep)):  # any authenticated user
    active = db.query(models.Device).filter(models.Device.cleared == False)
    laptops = active.filter(models.Device.has_laptop == True).count()
    desktops = active.filter(models.Device.has_pc == True).count()
    # Active sessions: users who logged in within the last 2 hours
    cutoff = datetime.now(timezone.utc) - timedelta(hours=2)
    active_sessions = (db.query(models.User)
                         .filter(models.User.last_login >= cutoff)
                         .count())
    return {
        "total_devices": laptops + desktops,
        "total_users": db.query(models.User).filter(models.User.role != "Admin").count(),
        "closed_tickets": db.query(models.Ticket).filter(models.Ticket.status == "Closed").count(),
        "active_sessions": active_sessions,
        "laptops": laptops,
        "desktops": desktops,
    }


# ── Filter options (for dropdowns) ───────────────────────────────────────────

@router.get("/options")
def get_options(db: Session = Depends(get_db), _: models.User = Depends(require_inventory_access)):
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
    _: models.User = Depends(require_inventory_access),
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
        matched_uids = {
            u.id for u in db.query(models.User).all()
            if u.name and search_lower in u.name.lower()
        }
        if matched_uids:
            found_ids = {d.id for d in devices}
            extra_q = (db.query(models.Device)
                         .options(joinedload(models.Device.assigned_user))
                         .filter(models.Device.cleared == False,
                                 models.Device.assigned_user_id.in_(matched_uids)))
            if found_ids:
                extra_q = extra_q.filter(~models.Device.id.in_(found_ids))
            devices = list(devices) + extra_q.all()

    if devices:
        device_ids = [d.id for d in devices]
        counts = dict(
            db.query(models.DevicePhoto.device_id, func.count(models.DevicePhoto.id))
            .filter(models.DevicePhoto.device_id.in_(device_ids))
            .group_by(models.DevicePhoto.device_id)
            .all()
        )
        for d in devices:
            d.photo_count = counts.get(d.id, 0)
    return devices


# ── Clearances list ───────────────────────────────────────────────────────────

@router.get("/clearances", response_model=List[schemas.DeviceResponse])
def get_clearances(db: Session = Depends(get_db), _: models.User = Depends(require_inventory_access)):
    return (db.query(models.Device)
              .options(joinedload(models.Device.assigned_user))
              .filter(models.Device.cleared == True)
              .order_by(models.Device.cleared_at.desc())
              .all())


# ── My devices (employee) ─────────────────────────────────────────────────────

@router.get("/my", response_model=List[schemas.DeviceResponse])
def get_my_devices(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user_dep)):
    return (db.query(models.Device)
              .filter(models.Device.assigned_user_id == current_user.id,
                      models.Device.cleared == False)
              .all())


# ── Create ────────────────────────────────────────────────────────────────────

@router.post("", response_model=schemas.DeviceResponse)
def create_device(
    data: schemas.DeviceCreate,
    db: Session = Depends(get_db),
    _: models.User = Depends(require_inventory_access),
):
    name = " ".join(data.employee_name.strip().split()).title()
    all_users = db.query(models.User).all()
    user = next((u for u in all_users if u.name and u.name.lower() == name.lower()), None)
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
    _: models.User = Depends(require_inventory_access),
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
    current_user: models.User = Depends(require_inventory_access),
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
    _: models.User = Depends(require_inventory_access),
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


@router.post("/{device_id}/photos", response_model=schemas.DevicePhotoResponse)
async def upload_photo(
    device_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _: models.User = Depends(require_inventory_access),
):
    if file.size and file.size > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large (max 10 MB)")
    content = await file.read()
    mime = file.content_type or "application/octet-stream"
    data_url = f"data:{mime};base64,{base64.b64encode(content).decode()}"
    photo = models.DevicePhoto(device_id=device_id, filename=file.filename, photo_data=data_url)
    db.add(photo)
    db.commit()
    db.refresh(photo)
    return photo


@router.get("/{device_id}/photos", response_model=list[schemas.DevicePhotoResponse])
def get_photos(
    device_id: int,
    db: Session = Depends(get_db),
    _: models.User = Depends(require_inventory_access),
):
    return db.query(models.DevicePhoto).filter(models.DevicePhoto.device_id == device_id).order_by(models.DevicePhoto.created_at).all()


@router.delete("/photos/{photo_id}", status_code=204)
def delete_photo(
    photo_id: int,
    db: Session = Depends(get_db),
    _: models.User = Depends(require_inventory_access),
):
    photo = db.query(models.DevicePhoto).filter(models.DevicePhoto.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")
    db.delete(photo)
    db.commit()
