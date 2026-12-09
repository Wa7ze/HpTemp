from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query, Response
from sqlalchemy.orm import Session, joinedload
from ..database import get_db
from .. import models, schemas
from ..images import process_upload
from ..pagination import Page
from .auth import get_current_user_dep, require_admin

router = APIRouter()

DEPTS = ("IT Support", "Network", "Odoo")
CLOSER_ROLES  = {"Admin", "IT Support", "Network", "Odoo", "ERP"}
EDITOR_ROLES  = {"Admin", "IT Support"}
PRIVILEGED_ROLES = {"Admin", "IT Support", "Network", "Odoo", "ERP"}

KEYWORD_ROUTES = {
    "Network":    ["wifi", "internet", "cable", "lan", "network", "شبكة", "انترنت"],
    "Odoo":       ["login", "password", "account", "system", "odoo", "erp", "نظام", "حساب", "دخول"],
    "IT Support": ["printer", "screen", "broken", "slow", "monitor", "keyboard", "mouse", "طابعة", "شاشة", "بطيء"],
}

def _route_ticket(description: str) -> str:
    desc_lower = description.lower()
    for category, keywords in KEYWORD_ROUTES.items():
        if any(kw in desc_lower for kw in keywords):
            return category
    return "IT Support"

def _load(query):
    return query.options(
        joinedload(models.Ticket.creator),
        joinedload(models.Ticket.closer),
        joinedload(models.Ticket.approver),
        joinedload(models.Ticket.approval_resolver),
    )

@router.get("/approvals/my", response_model=list[schemas.TicketResponse])
def get_my_pending_approvals(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    return (
        _load(db.query(models.Ticket))
        .filter(
            models.Ticket.approval_requested_from_id == current_user.id,
            models.Ticket.approval_status == "pending",
        )
        .order_by(models.Ticket.created_at.desc())
        .all()
    )


@router.get("/approvals/history", response_model=list[schemas.TicketResponse])
def get_my_approval_history(
    response: Response,
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    query = (
        _load(db.query(models.Ticket))
        .filter(
            models.Ticket.approval_requested_from_id == current_user.id,
            models.Ticket.approval_status.in_(["approved", "rejected"]),
        )
        .order_by(models.Ticket.created_at.desc())
    )
    return page.apply(query, response)

@router.get("", response_model=list[schemas.TicketResponse])
def get_tickets(
    response: Response,
    status: str | None = Query(None, pattern="^(Open|Closed)$"),
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    query = _load(db.query(models.Ticket))
    if current_user.role not in PRIVILEGED_ROLES:
        query = query.filter(models.Ticket.creator_id == current_user.id)
    if status:
        query = query.filter(models.Ticket.status == status)
    return page.apply(query.order_by(models.Ticket.created_at.desc()), response)

@router.post("", response_model=schemas.TicketResponse)
def create_ticket(
    ticket: schemas.TicketCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    dept = ticket.department if ticket.department in DEPTS else _route_ticket(ticket.description)
    priority = "Normal"
    if current_user.role in EDITOR_ROLES and ticket.priority in ("Normal", "Urgent"):
        priority = ticket.priority

    needs_approval = (
        current_user.role in EDITOR_ROLES
        and bool(ticket.approval_required)
        and bool(ticket.approval_requested_from_id)
    )

    # Auto-fill contact info from creator's device if not supplied
    employee_number = ticket.employee_number
    ext_num = ticket.ext_num
    if not employee_number or not ext_num:
        creator_device = (db.query(models.Device)
                            .filter(models.Device.assigned_user_id == current_user.id,
                                    models.Device.cleared == False)
                            .first())
        if creator_device:
            if not employee_number:
                employee_number = creator_device.employee_num
            if not ext_num:
                ext_num = creator_device.ext_num

    new_ticket = models.Ticket(
        creator_id=current_user.id,
        title=ticket.title,
        description=ticket.description,
        status="Open",
        assigned_to=dept,
        priority=priority,
        approval_required=needs_approval,
        approval_requested_from_id=ticket.approval_requested_from_id if needs_approval else None,
        approval_status="pending" if needs_approval else None,
        phone_number=ticket.phone_number,
        employee_number=employee_number,
        ext_num=ext_num,
    )
    db.add(new_ticket)
    db.commit()
    db.refresh(new_ticket)
    return _load(db.query(models.Ticket)).filter(models.Ticket.id == new_ticket.id).first()

@router.patch("/{ticket_id}", response_model=schemas.TicketResponse)
def update_ticket(
    ticket_id: int,
    data: schemas.TicketUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    if current_user.role not in EDITOR_ROLES:
        raise HTTPException(status_code=403, detail="Only admins and IT Support can edit tickets")
    ticket = _load(db.query(models.Ticket)).filter(models.Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if data.title is not None:
        ticket.title = data.title
    if data.description is not None:
        ticket.description = data.description
    if data.assigned_to is not None and data.assigned_to in DEPTS:
        ticket.assigned_to = data.assigned_to
    if data.priority is not None and data.priority in ("Normal", "Urgent"):
        ticket.priority = data.priority
    if data.resolution_notes is not None:
        ticket.resolution_notes = data.resolution_notes
    # Approval changes
    if data.approval_required is not None:
        needs = bool(data.approval_required) and bool(
            data.approval_requested_from_id or ticket.approval_requested_from_id
        )
        ticket.approval_required = needs
        if needs and ticket.approval_status is None:
            from_id = data.approval_requested_from_id or ticket.approval_requested_from_id
            ticket.approval_requested_from_id = from_id
            ticket.approval_status = "pending"
        elif not needs:
            ticket.approval_status = None
            ticket.approval_requested_from_id = None
    elif data.approval_requested_from_id is not None:
        ticket.approval_requested_from_id = data.approval_requested_from_id
        if ticket.approval_required:
            ticket.approval_status = "pending"
    if data.phone_number is not None:
        ticket.phone_number = data.phone_number
    if data.employee_number is not None:
        ticket.employee_number = data.employee_number
    if data.ext_num is not None:
        ticket.ext_num = data.ext_num
    db.commit()
    db.refresh(ticket)
    return _load(db.query(models.Ticket)).filter(models.Ticket.id == ticket.id).first()

@router.patch("/{ticket_id}/close", response_model=schemas.TicketResponse)
def close_ticket(
    ticket_id: int,
    data: schemas.TicketClose,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    if current_user.role not in CLOSER_ROLES:
        raise HTTPException(status_code=403, detail="You don't have permission to close tickets")
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    ticket.status = "Closed"
    ticket.closed_by = current_user.id
    ticket.resolution_notes = data.resolution_notes
    db.commit()
    db.refresh(ticket)
    return _load(db.query(models.Ticket)).filter(models.Ticket.id == ticket.id).first()

@router.patch("/{ticket_id}/approve", response_model=schemas.TicketResponse)
def approve_ticket(
    ticket_id: int,
    data: schemas.TicketApprovalAction,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.approval_requested_from_id != current_user.id:
        raise HTTPException(status_code=403, detail="You are not the requested approver for this ticket")
    if ticket.approval_status != "pending":
        raise HTTPException(status_code=400, detail="This ticket is not pending approval")
    if data.action not in ("approve", "reject"):
        raise HTTPException(status_code=400, detail="action must be 'approve' or 'reject'")
    ticket.approval_status = "approved" if data.action == "approve" else "rejected"
    ticket.approval_resolved_by_id = current_user.id
    ticket.approval_resolved_at = datetime.now(timezone.utc)
    if data.action == "reject" and data.reason:
        ticket.resolution_notes = data.reason
    db.commit()
    db.refresh(ticket)
    return _load(db.query(models.Ticket)).filter(models.Ticket.id == ticket.id).first()


def _photo_meta(p: models.TicketPhoto) -> dict:
    return {"id": p.id, "ticket_id": p.ticket_id, "filename": p.filename,
            "thumb_data": p.thumb_data, "created_at": p.created_at}


def _check_ticket_access(ticket_id: int, db: Session, user: models.User) -> models.Ticket:
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.creator_id != user.id and user.role not in EDITOR_ROLES:
        raise HTTPException(status_code=403, detail="Not allowed")
    return ticket


# Plain `def` (not async): FastAPI runs it in the thread pool, so image
# re-encoding never blocks the event loop for other requests.
@router.post("/{ticket_id}/photos", response_model=schemas.TicketPhotoResponse)
def upload_ticket_photo(
    ticket_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    _check_ticket_access(ticket_id, db, current_user)
    if file.size and file.size > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large (max 10 MB)")
    content = file.file.read()
    full, thumb = process_upload(content, file.content_type or "application/octet-stream")
    photo = models.TicketPhoto(ticket_id=ticket_id, filename=file.filename,
                               photo_data=full, thumb_data=thumb)
    db.add(photo)
    db.commit()
    db.refresh(photo)
    return _photo_meta(photo)


@router.get("/{ticket_id}/photos", response_model=list[schemas.TicketPhotoResponse])
def get_ticket_photos(
    ticket_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    _check_ticket_access(ticket_id, db, current_user)
    photos = (db.query(models.TicketPhoto)
                .filter(models.TicketPhoto.ticket_id == ticket_id)
                .order_by(models.TicketPhoto.created_at).all())
    return [_photo_meta(p) for p in photos]


@router.get("/ticket-photos/{photo_id}", response_model=schemas.TicketPhotoResponse)
def get_ticket_photo_full(
    photo_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    photo = db.query(models.TicketPhoto).filter(models.TicketPhoto.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")
    _check_ticket_access(photo.ticket_id, db, current_user)
    return {**_photo_meta(photo), "photo_data": photo.photo_data}


@router.delete("/ticket-photos/{photo_id}", status_code=204)
def delete_ticket_photo(
    photo_id: int,
    db: Session = Depends(get_db),
    _: models.User = Depends(require_admin),
):
    photo = db.query(models.TicketPhoto).filter(models.TicketPhoto.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")
    db.delete(photo)
    db.commit()
