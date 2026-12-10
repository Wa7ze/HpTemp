from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import text
from dotenv import load_dotenv
from .database import engine, SessionLocal
from . import models, cache
from .auth import create_default_admin, migrate_email_to_alessa
from .routers import auth, devices, tickets, users, sites, metrics, access, structure as structure_router, data_issues, imports
from .limiter import limiter
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
import logging
import os
import threading
import time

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
        "CREATE TABLE IF NOT EXISTS sites (id SERIAL PRIMARY KEY, name VARCHAR NOT NULL UNIQUE)",
        "ALTER TABLE device_photos ADD COLUMN IF NOT EXISTS thumb_data TEXT",
        "ALTER TABLE ticket_photos ADD COLUMN IF NOT EXISTS thumb_data TEXT",
        # Indexes for the filters / sorts the app actually runs
        "CREATE INDEX IF NOT EXISTS ix_devices_cleared ON devices (cleared)",
        "CREATE INDEX IF NOT EXISTS ix_devices_assigned_user_id ON devices (assigned_user_id)",
        "CREATE INDEX IF NOT EXISTS ix_devices_site ON devices (site)",
        "CREATE INDEX IF NOT EXISTS ix_devices_cleared_at ON devices (cleared_at)",
        "CREATE INDEX IF NOT EXISTS ix_tickets_creator_id ON tickets (creator_id)",
        "CREATE INDEX IF NOT EXISTS ix_tickets_created_at ON tickets (created_at)",
        "CREATE INDEX IF NOT EXISTS ix_tickets_status ON tickets (status)",
        "CREATE INDEX IF NOT EXISTS ix_tickets_approval_requested_from_id ON tickets (approval_requested_from_id)",
        "CREATE INDEX IF NOT EXISTS ix_tickets_approval_status ON tickets (approval_status)",
        "CREATE INDEX IF NOT EXISTS ix_device_photos_device_id ON device_photos (device_id)",
        "CREATE INDEX IF NOT EXISTS ix_ticket_photos_ticket_id ON ticket_photos (ticket_id)",
        "CREATE INDEX IF NOT EXISTS ix_user_info_logs_created_at ON user_info_logs (created_at)",
        "CREATE INDEX IF NOT EXISTS ix_users_role ON users (role)",
        # ── Company structure / Users & Access (additive only) ──
        "ALTER TABLE sites ADD COLUMN IF NOT EXISTS code VARCHAR",
        "CREATE UNIQUE INDEX IF NOT EXISTS ux_sites_code ON sites (code)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS location_id INTEGER REFERENCES locations(id)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS company_id INTEGER REFERENCES companies(id)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS department_id INTEGER REFERENCES departments(id)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS manager_id INTEGER REFERENCES users(id)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS employee_no VARCHAR",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS title VARCHAR",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_shared_account BOOLEAN NOT NULL DEFAULT FALSE",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS department_candidates JSON",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS import_key VARCHAR",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS aliases TEXT",
        "CREATE UNIQUE INDEX IF NOT EXISTS ux_users_employee_no ON users (employee_no)",
        "CREATE UNIQUE INDEX IF NOT EXISTS ux_users_import_key ON users (import_key)",
        "CREATE INDEX IF NOT EXISTS ix_users_location_id ON users (location_id)",
        "CREATE INDEX IF NOT EXISTS ix_users_company_department ON users (company_id, department_id)",
        "CREATE INDEX IF NOT EXISTS ix_users_department_id ON users (department_id)",
        "CREATE INDEX IF NOT EXISTS ix_users_manager_id ON users (manager_id)",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS location_id INTEGER REFERENCES locations(id)",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS notes TEXT",
        "ALTER TABLE devices ADD COLUMN IF NOT EXISTS import_key VARCHAR",
        "CREATE UNIQUE INDEX IF NOT EXISTS ux_devices_import_key ON devices (import_key)",
        "CREATE INDEX IF NOT EXISTS ix_devices_location_id ON devices (location_id)",
        "CREATE INDEX IF NOT EXISTS ix_devices_serial_number ON devices (serial_number)",
        "CREATE INDEX IF NOT EXISTS ix_data_issues_status_kind ON data_issues (status, kind)",
    ]
    # Every statement is idempotent (IF NOT EXISTS), so this runs safely on each
    # startup and on every worker. New tables come from create_all() above; new
    # columns on existing tables come from the ALTERs here.
    with engine.connect() as conn:
        for stmt in stmts:
            try:
                conn.execute(text(stmt))
                conn.commit()
            except Exception as e:
                conn.rollback()   # one failure must not abort the rest
                if engine.dialect.name == "postgresql":
                    logging.getLogger("migrations").warning("migration failed: %s -> %s", stmt, e)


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


log = logging.getLogger("perf")
logging.basicConfig(level=logging.INFO)
SLOW_MS = float(os.getenv("SLOW_REQUEST_MS", "500"))
_SECURITY_HEADERS = [
    (b"x-content-type-options", b"nosniff"),
    (b"x-frame-options", b"DENY"),
    (b"x-xss-protection", b"1; mode=block"),
]


class PerfAndSecurityMiddleware:
    """Pure ASGI middleware (cheaper than BaseHTTPMiddleware) that:
    - adds security headers,
    - adds a Server-Timing header (visible in browser DevTools > Network > Timing),
    - logs requests slower than SLOW_REQUEST_MS with their route (lightweight
      tracing — no OpenTelemetry collector needed),
    - clears the in-process cache after any successful write."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        start = time.perf_counter()
        status = {"code": 0}

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                status["code"] = message["status"]
                # Invalidate before the client sees the response, so its next read is fresh
                if (scope["method"] in ("POST", "PATCH", "PUT", "DELETE")
                        and 200 <= status["code"] < 400
                        and not scope["path"].startswith("/api/metrics")):
                    cache.invalidate()
                dur = (time.perf_counter() - start) * 1000
                message.setdefault("headers", [])
                message["headers"] = list(message["headers"]) + _SECURITY_HEADERS + [
                    (b"server-timing", f"app;dur={dur:.1f}".encode()),
                ]
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        finally:
            method, path = scope["method"], scope["path"]
            dur = (time.perf_counter() - start) * 1000
            if dur >= SLOW_MS:
                route = scope.get("route")
                log.warning("slow request %s %s (%s) -> %s in %.0f ms",
                            method, getattr(route, "path", path), path, status["code"], dur)


def optimise_existing_photos():
    """One-off background job: re-encode photos uploaded before WebP support
    and give them thumbnails. Processes one row at a time to keep memory flat;
    already-done rows are skipped, so restarts simply resume."""
    from .images import optimise_existing
    done = 0
    for model in (models.DevicePhoto, models.TicketPhoto):
        while True:
            db = SessionLocal()
            try:
                row = (db.query(model)
                         .filter(model.thumb_data.is_(None),
                                 model.photo_data.like("data:image/%"))
                         .order_by(model.id).first())
                if not row:
                    break
                result = optimise_existing(row.photo_data)
                if result and result[1]:
                    row.photo_data, row.thumb_data = result
                else:
                    row.thumb_data = ""   # not convertible: mark so it isn't retried
                db.commit()
                done += 1
            except Exception:
                db.rollback()
                log.exception("photo optimisation failed")
                break
            finally:
                db.close()
    if done:
        log.info("[startup] optimised %d existing photos", done)


# CORS origins: comma-separated env var, fallback to localhost for dev
_raw_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:5174")
CORS_ORIGINS = [o.strip() for o in _raw_origins.split(",") if o.strip()]

app = FastAPI(title="IT Portal API", version="1.0.0", redirect_slashes=False)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=6)
app.add_middleware(PerfAndSecurityMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["X-Total-Count", "Server-Timing"],
)


def seed_default_sites(db):
    for name in ["Head Office", "Factory", "Service Center"]:
        if not db.query(models.Site).filter(models.Site.name == name).first():
            db.add(models.Site(name=name))
    db.commit()


def seed_structure_and_access(db):
    """Add missing structure reference rows and the seeded access groups.
    Both only insert; existing rows are never changed."""
    from . import structure, permissions
    try:
        structure.seed(db)
        db.commit()
        permissions.seed_groups(db)
    except Exception:
        db.rollback()
        log.exception("[startup] structure/access seeding failed")


@app.on_event("startup")
def startup_event():
    run_migrations()
    db = SessionLocal()
    try:
        encrypt_user_fields(db)
        create_default_admin(db)
        migrate_email_to_alessa(db)
        seed_default_sites(db)
        seed_structure_and_access(db)
    finally:
        db.close()
    threading.Thread(target=optimise_existing_photos, daemon=True).start()


app.include_router(auth.router,    prefix="/api/auth",    tags=["auth"])
app.include_router(users.router,   prefix="/api/users",   tags=["users"])
app.include_router(devices.router, prefix="/api/devices", tags=["devices"])
app.include_router(tickets.router, prefix="/api/tickets", tags=["tickets"])
app.include_router(sites.router,   prefix="/api/sites",   tags=["sites"])
app.include_router(metrics.router, prefix="/api/metrics", tags=["metrics"])
app.include_router(access.router,  prefix="/api/access",  tags=["access"])
app.include_router(structure_router.router, prefix="/api", tags=["structure"])
app.include_router(data_issues.router, prefix="/api/data-issues", tags=["data-issues"])
app.include_router(imports.router, prefix="/api/import", tags=["import"])


@app.api_route("/", methods=["GET", "HEAD"])
def root():
    return {"status": "ok"}
