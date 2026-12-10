"""Test setup. The local .env points at the PRODUCTION database, so the
environment is forced to a throwaway SQLite file BEFORE the app is imported
(python-dotenv never overrides variables that are already set)."""
import os
import sys
import tempfile
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="hd-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'test.db').as_posix()}"
os.environ["SECRET_KEY"] = "test-secret-key"
os.environ["FIELD_KEY"] = ""
os.environ["ADMIN_PASSWORD"] = "admin-test-pass"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest  # noqa: E402

from app import database  # noqa: E402

assert str(database.engine.url).startswith("sqlite"), "tests must never run against a real database"

from app import models, main, cache, structure, permissions  # noqa: E402
from app.auth import hash_password  # noqa: E402
from app.limiter import limiter  # noqa: E402

limiter.enabled = False
REPO = Path(__file__).resolve().parents[2]
SAMPLES = REPO / "docs" / "samples" / "handover"


@pytest.fixture()
def db():
    models.Base.metadata.drop_all(bind=database.engine)
    models.Base.metadata.create_all(bind=database.engine)
    cache.invalidate()
    from app import issues
    issues._last_scan["t"] = 0.0
    s = database.SessionLocal()
    main.seed_default_sites(s)
    structure.seed(s)
    s.commit()
    yield s
    s.close()


def make_user(db, name, role="Employee", password="pass1234", **kw):
    u = models.User(name=name, email=kw.pop("email", f"{name.lower().replace(' ', '.')}@alessa.com.sa"),
                    role=role, hashed_password=hash_password(password, rounds=4), must_change_password=False, **kw)
    db.add(u)
    db.flush()
    return u


@pytest.fixture()
def client(db):
    from fastapi.testclient import TestClient
    with TestClient(main.app) as c:
        yield c


def login(client, user_email, password="pass1234"):
    r = client.post("/api/auth/login", json={"email": user_email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def seeded(db):
    """Users for each legacy role, then the access groups seeded from their roles."""
    from app import crypto
    admin = db.query(models.User).filter(models.User.name_hash == crypto.lookup_hash("Admin")).first()
    if admin is None:
        admin = make_user(db, "Admin", role="Admin", email="admin@company.com")
    admin.hashed_password = hash_password("pass1234", rounds=4)
    users = {
        "admin": admin,
        "it": make_user(db, "Ivy Support", role="IT Support"),
        "net": make_user(db, "Nate Network", role="Network"),
        "erp": make_user(db, "Erin Erp", role="ERP"),
        "odoo": make_user(db, "Omar Odoo", role="Odoo"),
        "emp": make_user(db, "Eve Employee"),
    }
    db.commit()
    if not permissions.seed_groups(db):
        # Groups were already created by app startup: add the role memberships
        groups = {g.legacy_role: g.id for g in db.query(models.AccessGroup)}
        for u in users.values():
            if u.role in groups and not db.query(models.UserGroup).filter_by(user_id=u.id, group_id=groups[u.role]).first():
                db.add(models.UserGroup(user_id=u.id, group_id=groups[u.role]))
        db.commit()
    cache.invalidate()
    return users
