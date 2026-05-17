from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from sqlalchemy import text
from dotenv import load_dotenv
from .database import engine, SessionLocal
from . import models
from .auth import create_default_admin, create_default_employee, migrate_email_to_alessa
from .routers import auth, devices, tickets, upload, users
from .limiter import limiter
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
import os

load_dotenv()

models.Base.metadata.create_all(bind=engine)


def run_migrations():
    stmts = [
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS device_name VARCHAR",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS brand VARCHAR",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS model VARCHAR",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS has_laptop BOOLEAN DEFAULT FALSE",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS has_pc BOOLEAN DEFAULT FALSE",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS lp_os VARCHAR",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS pc_os VARCHAR",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS screen_count INTEGER DEFAULT 0",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS cleared BOOLEAN DEFAULT FALSE",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS cleared_at TIMESTAMPTZ",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS cleared_by_id INTEGER REFERENCES users(id)",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS clearance_notes VARCHAR",
        "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS closed_by INTEGER REFERENCES users(id)",
        "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS site VARCHAR",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS ext_num VARCHAR",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS employee_num VARCHAR",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS ip_address VARCHAR",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login TIMESTAMPTZ",
        "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS priority VARCHAR DEFAULT 'Normal'",
        "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS approval_required BOOLEAN DEFAULT FALSE",
        "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS approval_requested_from_id INTEGER REFERENCES users(id)",
        "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS approval_status VARCHAR",
        "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS approval_resolved_by_id INTEGER REFERENCES users(id)",
        "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS approval_resolved_at TIMESTAMPTZ",
        "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS phone_number VARCHAR",
        "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS employee_number VARCHAR",
        "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS ext_num VARCHAR",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS name_hash VARCHAR",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS email_hash VARCHAR",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT TRUE",
    ]
    with engine.connect() as conn:
        for stmt in stmts:
            try:
                conn.execute(text(stmt))
            except Exception:
                pass
        conn.commit()


def encrypt_user_fields(db):
    """Encrypt plaintext rows and re-encrypt rows whose token was written with
    an old key (e.g. data encrypted with SECRET_KEY before FIELD_KEY was added)."""
    from sqlalchemy import or_
    from . import crypto
    import traceback
    try:
        all_users = db.query(models.User).all()
        to_process = [
            u for u in all_users
            if not u.email_hash
            or not u.name_hash
            or crypto.needs_reencrypt(u._email or "")
            or crypto.needs_reencrypt(u._name or "")
        ]
        for user in to_process:
            current_name  = user.name   # safe_decrypt (tries all keys)
            current_email = user.email
            if current_name:
                user.name  = current_name   # re-encrypts with primary key
            if current_email:
                user.email = current_email
        if to_process:
            db.commit()
            print(f"[startup] (Re-)encrypted {len(to_process)} user rows.")
    except Exception:
        db.rollback()
        traceback.print_exc()
        print("[startup] encrypt_user_fields failed — login fallback will handle this.")


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        return response


# CORS origins: comma-separated env var, fallback to localhost for dev
_raw_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:5174")
CORS_ORIGINS = [o.strip() for o in _raw_origins.split(",") if o.strip()]

app = FastAPI(title="IT Portal API", version="1.0.0", redirect_slashes=False)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.on_event("startup")
def startup_event():
    run_migrations()
    db = SessionLocal()
    try:
        encrypt_user_fields(db)
        create_default_admin(db)
        migrate_email_to_alessa(db)
        create_default_employee(db)
    finally:
        db.close()


app.include_router(auth.router,    prefix="/api/auth",    tags=["auth"])
app.include_router(users.router,   prefix="/api/users",   tags=["users"])
app.include_router(devices.router, prefix="/api/devices", tags=["devices"])
app.include_router(tickets.router, prefix="/api/tickets", tags=["tickets"])
app.include_router(upload.router,  prefix="/api/upload",  tags=["upload"])


@app.get("/")
def root():
    return {"status": "ok"}
