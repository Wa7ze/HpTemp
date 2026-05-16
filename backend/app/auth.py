from datetime import datetime, timedelta
from typing import Optional
from jose import JWTError, jwt
from sqlalchemy.orm import Session
from . import models
import bcrypt
import os

SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY environment variable is not set.")

ALGORITHM = os.getenv("ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "480"))


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode(), hashed.encode())


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def get_current_user(token: str, db: Session) -> Optional[models.User]:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        if user_id is None:
            return None
    except JWTError:
        return None
    return db.query(models.User).filter(models.User.id == int(user_id)).first()


def create_default_admin(db: Session):
    existing = db.query(models.User).filter(models.User.email == "admin@company.com").first()
    if not existing:
        db.add(models.User(
            name="Admin",
            email="admin@company.com",
            role="Admin",
            hashed_password=hash_password("IT@@lE$$a"),
        ))
        db.commit()
    elif existing.name == "Administrator":
        existing.name = "Admin"
        existing.hashed_password = hash_password("IT@@lE$$a")
        db.commit()


def migrate_email_to_alessa(db: Session):
    """Rewrite legacy @company.com employee emails to firstletter+lastname@alessa.com.sa.
    Uses only 2 DB queries — all conflict resolution happens in Python memory."""
    import re
    try:
        to_migrate = (
            db.query(models.User)
              .filter(models.User.email.like("%@company.com"), models.User.role != "Admin")
              .all()
        )
        if not to_migrate:
            return

        # Snapshot all existing @alessa emails so we never collide
        taken: set[str] = {
            r[0] for r in
            db.query(models.User.email)
              .filter(models.User.email.like("%@alessa.com.sa"))
              .all()
        }

        for user in to_migrate:
            parts = user.name.split()
            if not parts:
                continue
            first_initial = re.sub(r"[^a-z]", "", parts[0].lower())[:1]
            last_name     = re.sub(r"[^a-z]", "", parts[-1].lower())
            base = first_initial + last_name
            if not base:
                continue

            email  = f"{base}@alessa.com.sa"
            suffix = 1
            while email in taken:
                email  = f"{base}{suffix}@alessa.com.sa"
                suffix += 1

            user.email = email
            taken.add(email)   # reserve it for subsequent iterations

        db.commit()
    except Exception:
        db.rollback()   # don't block startup if something goes wrong


def create_default_employee(db: Session):
    existing = db.query(models.User).filter(models.User.email == "mmatran@alessa.com.sa").first()
    if not existing:
        db.add(models.User(
            name="Mazen Matran",
            email="mmatran@alessa.com.sa",
            role="Employee",
            hashed_password=hash_password("M7600"),
        ))
        db.commit()
