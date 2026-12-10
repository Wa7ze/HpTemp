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


def hash_password(password: str, rounds: int = 12) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt(rounds=rounds)).decode()


def verify_password(plain: str, hashed: str) -> bool:
    # Import-created accounts carry an unusable "!..." hash until an admin sets a password
    if not hashed or hashed.startswith("!"):
        return False
    try:
        return bcrypt.checkpw(plain.encode(), hashed.encode())
    except ValueError:
        return False


def unusable_password() -> str:
    """A value no password can match: the account exists but cannot log in."""
    import secrets
    return "!" + secrets.token_urlsafe(24)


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
    user = db.query(models.User).filter(models.User.id == int(user_id)).first()
    if user is not None and user.is_active is False:
        return None   # deactivated accounts lose access immediately
    return user


def create_default_admin(db: Session):
    """Create the first admin account only when none exists.

    The password comes from the ADMIN_PASSWORD environment variable; nothing is
    hard-coded and an existing admin's password is never touched here."""
    import logging
    from . import crypto
    admin_name_hash = crypto.lookup_hash("Admin")
    existing = db.query(models.User).filter(models.User.name_hash == admin_name_hash).first()
    if not existing:
        existing = db.query(models.User).filter(models.User.role == "Admin").first()
    if existing:
        changed = False
        if existing.name != "Admin":
            existing.name = "Admin"
            changed = True
        if existing.must_change_password:
            existing.must_change_password = False
            changed = True
        if changed:
            db.commit()
        return
    password = os.getenv("ADMIN_PASSWORD")
    if not password:
        logging.getLogger("auth").warning(
            "No admin account exists and ADMIN_PASSWORD is not set: skipping admin creation.")
        return
    db.add(models.User(
        name="Admin",
        email="admin@company.com",
        role="Admin",
        hashed_password=hash_password(password, rounds=14),
        must_change_password=False,
    ))
    db.commit()


def migrate_email_to_alessa(db: Session):
    """Rewrite legacy @company.com employee emails to firstletter+lastname@alessa.com.sa.
    Name/email are decrypted transparently via hybrid_property — all conflict resolution
    happens in Python memory."""
    import re
    try:
        all_users = db.query(models.User).filter(models.User.role != "Admin").all()
        to_migrate = [u for u in all_users if u.email and u.email.endswith("@company.com")]
        if not to_migrate:
            return

        taken: set[str] = {u.email for u in all_users if u.email and u.email.endswith("@alessa.com.sa")}

        for user in to_migrate:
            parts = user.name.split() if user.name else []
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
            taken.add(email)

        db.commit()
    except Exception:
        db.rollback()


