from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from sqlalchemy import func
from ..database import get_db
from ..schemas import Token, LoginRequest
from .. import models
from ..auth import verify_password, create_access_token, get_current_user
from ..limiter import limiter

router = APIRouter()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

DOMAIN = "@alessa.com.sa"


def _find_user(identifier: str, db: Session) -> models.User | None:
    """
    Lookup rules:
    - Exact string "Admin" (case-sensitive) → match by name only
    - Contains "@" → case-insensitive email match
    - No "@" → match the username part of the email (before @) case-insensitively
    """
    if identifier == "Admin":
        return db.query(models.User).filter(models.User.name == "Admin").first()

    if "@" in identifier:
        return (db.query(models.User)
                  .filter(func.lower(models.User.email) == identifier.lower())
                  .first())

    # Partial: treat identifier as email username prefix (case-insensitive)
    return (db.query(models.User)
              .filter(func.lower(models.User.email).like(identifier.lower() + "@%"))
              .first())


@router.post("/login", response_model=Token)
@limiter.limit("5/minute")
def login(request: Request, data: LoginRequest, db: Session = Depends(get_db)):
    user = _find_user(data.email, db)

    if not user or not verify_password(data.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    user.last_login = datetime.now(timezone.utc)
    db.commit()

    token = create_access_token({"sub": str(user.id)})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "role": user.role,
            "location": user.location,
        },
    }


def get_current_user_dep(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    user = get_current_user(token, db)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user


def require_admin(current_user: models.User = Depends(get_current_user_dep)):
    if current_user.role != "Admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user
