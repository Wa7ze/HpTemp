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
    from . import crypto
    admin_name_hash = crypto.lookup_hash("Admin")
    existing = db.query(models.User).filter(models.User.name_hash == admin_name_hash).first()
    if not existing:
        existing = db.query(models.User).filter(models.User.role == "Admin").first()
    if not existing:
        db.add(models.User(
            name="Admin",
            email="admin@company.com",
            role="Admin",
            hashed_password=hash_password("IT@@lE$$a", rounds=14),
            must_change_password=False,
        ))
        db.commit()
        return
    # Admin exists — ensure name, password, and must_change_password are up to date
    needs_commit = False
    if existing.name != "Admin":
        existing.name = "Admin"
        needs_commit = True
    if existing.must_change_password:
        existing.must_change_password = False
        needs_commit = True
    try:
        cost = int(existing.hashed_password.split("$")[2])
    except (IndexError, ValueError):
        cost = 0
    if cost < 14:
        # Covers old "admin123" hash AND any cost-12 "IT@@lE$$a" hash
        existing.hashed_password = hash_password("IT@@lE$$a", rounds=14)
        needs_commit = True
    if needs_commit:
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


def create_default_employee(db: Session):
    """Ensure exactly one 'Mazen Matran' user exists as IT Support with mmatran@alessa.com.sa."""
    from . import crypto

    # Find all users named "Mazen Matran" (name is encrypted — must scan in Python)
    all_users = db.query(models.User).all()
    mazen_users = [u for u in all_users if u.name == "Mazen Matran"]

    if not mazen_users:
        db.add(models.User(
            name="Mazen Matran",
            email="mmatran@alessa.com.sa",
            role="IT Support",
            hashed_password=hash_password("M7600"),
            must_change_password=False,
        ))
        db.commit()
        return

    # Pick the canonical user: prefer IT Support, else fall back to the first one
    canonical = next((u for u in mazen_users if u.role == "IT Support"), mazen_users[0])

    needs_commit = False
    if canonical.email != "mmatran@alessa.com.sa":
        canonical.email = "mmatran@alessa.com.sa"
        needs_commit = True
    if canonical.role != "IT Support":
        canonical.role = "IT Support"
        needs_commit = True
    if canonical.must_change_password:
        canonical.must_change_password = False
        needs_commit = True

    # Remove any duplicate Mazen Matran accounts
    for u in mazen_users:
        if u.id == canonical.id:
            continue
        # Reassign their devices to the canonical account
        for device in db.query(models.Device).filter(models.Device.assigned_user_id == u.id).all():
            device.assigned_user_id = canonical.id
        # Delete their info logs
        try:
            db.query(models.UserInfoLog).filter(models.UserInfoLog.user_id == u.id).delete()
        except Exception:
            pass
        # Reassign/delete tickets (creator_id is NOT NULL so we must handle it)
        db.query(models.Ticket).filter(models.Ticket.creator_id == u.id).update(
            {"creator_id": canonical.id}, synchronize_session=False
        )
        db.delete(u)
        needs_commit = True

    if needs_commit:
        db.commit()
