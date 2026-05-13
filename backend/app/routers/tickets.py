from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from ..database import get_db
from .. import models, schemas
from .auth import get_current_user_dep

router = APIRouter()

KEYWORD_ROUTES = {
    "Network": ["wifi", "internet", "cable", "lan", "network", "شبكة", "انترنت"],
    "ERP": ["login", "password", "account", "system", "نظام", "حساب", "دخول", "erp"],
    "IT Support": ["printer", "screen", "broken", "slow", "monitor", "keyboard", "mouse", "طابعة", "شاشة", "بطيء"],
}


def route_ticket(description: str) -> str:
    desc_lower = description.lower()
    for category, keywords in KEYWORD_ROUTES.items():
        if any(kw in desc_lower for kw in keywords):
            return category
    return "IT Support"


@router.get("", response_model=list[schemas.TicketResponse])
def get_tickets(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user_dep)):
    query = db.query(models.Ticket).options(
        joinedload(models.Ticket.creator),
        joinedload(models.Ticket.closer),
    )
    if current_user.role != "Admin":
        query = query.filter(models.Ticket.creator_id == current_user.id)
    return query.order_by(models.Ticket.created_at.desc()).all()


@router.post("", response_model=schemas.TicketResponse)
def create_ticket(
    ticket: schemas.TicketCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    new_ticket = models.Ticket(
        creator_id=current_user.id,
        title=ticket.title,
        description=ticket.description,
        status="Open",
        assigned_to=route_ticket(ticket.description),
    )
    db.add(new_ticket)
    db.commit()
    db.refresh(new_ticket)
    return new_ticket


@router.patch("/{ticket_id}/close", response_model=schemas.TicketResponse)
def close_ticket(
    ticket_id: int,
    data: schemas.TicketClose,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user_dep),
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.creator_id != current_user.id and current_user.role != "Admin":
        raise HTTPException(status_code=403, detail="Only the creator or an admin can close this ticket")

    ticket.status = "Closed"
    ticket.closed_by = current_user.id
    ticket.resolution_notes = data.resolution_notes
    db.commit()
    db.refresh(ticket)
    return ticket
