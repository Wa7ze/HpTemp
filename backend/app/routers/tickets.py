from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from ..database import get_db
from .. import models, schemas
from .auth import get_current_user_dep

router = APIRouter()

DEPTS = ("IT Support", "Network", "Odoo")

# Roles that can close tickets
CLOSER_ROLES = {"Admin", "IT Support", "Network", "Odoo", "ERP"}

# Roles that can edit ticket fields and set priority
EDITOR_ROLES = {"Admin", "IT Support"}

# Roles that see all tickets (not just own)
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
    )


@router.get("", response_model=list[schemas.TicketResponse])
def get_tickets(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user_dep)):
    query = _load(db.query(models.Ticket))
    if current_user.role not in PRIVILEGED_ROLES:
        query = query.filter(models.Ticket.creator_id == current_user.id)
    return query.order_by(models.Ticket.created_at.desc()).all()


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

    new_ticket = models.Ticket(
        creator_id=current_user.id,
        title=ticket.title,
        description=ticket.description,
        status="Open",
        assigned_to=dept,
        priority=priority,
    )
    db.add(new_ticket)
    db.commit()
    db.refresh(new_ticket)
    return db.query(models.Ticket).options(
        joinedload(models.Ticket.creator),
        joinedload(models.Ticket.closer),
    ).filter(models.Ticket.id == new_ticket.id).first()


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
