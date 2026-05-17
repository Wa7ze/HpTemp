from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from ..database import get_db
from ..schemas import Token, LoginRequest
from .. import models
from ..auth import verify_password, create_access_token, get_current_user, hash_password
from ..limiter import limiter
from .. import crypto

router = APIRouter()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

DOMAIN = "@alessa.com.sa"


def _find_user(identifier: str, db: Session) -> models.User | None:
    """
    Lookup rules (all via HMAC hash — no plaintext stored):
    - Exact "Admin" → name_hash lookup
    - Contains "@" → email_hash lookup
    - No "@" → Python-side scan: match email username part (before @)
    """
    if identifier == "Admin":
        return db.query(models.User).filter(
            models.User.name_hash == crypto.lookup_hash("Admin")
        ).first()

    if "@" in identifier:
        return db.query(models.User).filter(
            models.User.email_hash == crypto.lookup_hash(identifier)
        ).first()

    # No "@": treat as the local-part of the email (e.g. "mmatran" → mmatran@alessa.com.sa)
    target = identifier.lower()
    all_users = db.query(models.User).all()
    return next(
        (u for u in all_users if u.email and u.email.lower().split("@")[0] == target),
        None,
    )


@router.post("/login", response_model=Token)
@limiter.limit("5/minute")
def login(request: Request, data: LoginRequest, db: Session = Depends(get_db)):
    user = _find_user(data.email, db)

    if not user or not verify_password(data.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    # Lazy-upgrade privileged accounts to bcrypt cost 14
    if user.role in {"Admin", "IT Support"}:
        try:
            current_cost = int(user.hashed_password.split("$")[2])
            if current_cost < 14:
                user.hashed_password = hash_password(data.password, rounds=14)
        except (IndexError, ValueError):
            pass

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
