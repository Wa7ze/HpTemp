from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db
from .. import models, schemas, crypto
from ..auth import hash_password
from .auth import get_current_user_dep, require_admin

router = APIRouter()


@router.get("", response_model=list[schemas.UserResponse])
def get_users(db: Session = Depends(get_db), _: models.User = Depends(require_admin)):
    return db.query(models.User).all()


@router.post("", response_model=schemas.UserResponse)
def create_user(user: schemas.UserCreate, db: Session = Depends(get_db), _: models.User = Depends(require_admin)):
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
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user


@router.get("/me", response_model=schemas.UserResponse)
def get_me(current_user: models.User = Depends(get_current_user_dep)):
    return current_user


@router.patch("/{user_id}", response_model=schemas.UserResponse)
def update_user(user_id: int, data: schemas.UserUpdate, db: Session = Depends(get_db), _: models.User = Depends(require_admin)):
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
