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
    Lookup rules:
    - Exact "Admin" → name_hash (fast), then Python-side fallback
    - Contains "@" → email_hash (fast), then Python-side fallback
    - No "@" → Python-side scan on email local-part
    The fallback handles rows whose hashes haven't been set yet (first startup migration).
    """
    if identifier == "Admin":
        user = db.query(models.User).filter(
            models.User.name_hash == crypto.lookup_hash("Admin")
        ).first()
        if user:
            return user
        # Fallback: scan all users (works for plaintext AND encrypted _name)
        return next((u for u in db.query(models.User).all() if u.name == "Admin"), None)

    if "@" in identifier:
        user = db.query(models.User).filter(
            models.User.email_hash == crypto.lookup_hash(identifier)
        ).first()
        if user:
            return user
        # Fallback
        target = identifier.lower()
        return next(
            (u for u in db.query(models.User).all() if u.email and u.email.lower() == target),
            None,
        )

    # No "@": match the local-part of the email (e.g. "mmatran" → mmatran@alessa.com.sa)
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
            "must_change_password": user.must_change_password,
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


INVENTORY_ROLES = {"Admin", "IT Support", "Network"}


def require_inventory_access(current_user: models.User = Depends(get_current_user_dep)):
    if current_user.role not in INVENTORY_ROLES:
        raise HTTPException(status_code=403, detail="Inventory access required")
    return current_user
