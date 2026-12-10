"""Users & Access: seeded groups reproduce the old role behaviour exactly,
the role-escalation hole is closed, and the safeguards hold."""
import pytest

from app import models
from conftest import login

ROLES = ["admin", "it", "net", "erp", "odoo", "emp"]

# (method, path, roles that the OLD role checks allowed)
MATRIX = [
    ("GET", "/api/devices", {"admin", "it", "net"}),
    ("GET", "/api/devices/options", {"admin", "it", "net"}),
    ("GET", "/api/devices/clearances", {"admin", "it", "net"}),
    ("GET", "/api/users", {"admin", "it", "net"}),
    ("GET", "/api/users/info-logs", {"admin", "it"}),
    ("PATCH", "/api/users/{emp}/set-password", {"admin"}),
    ("POST", "/api/sites", {"admin"}),
    ("PATCH", "/api/tickets/{ticket}", {"admin", "it"}),
    ("PATCH", "/api/tickets/{ticket}/close", {"admin", "it", "net", "erp", "odoo"}),
    ("DELETE", "/api/tickets/ticket-photos/999999", {"admin"}),
    ("GET", "/api/access/groups", {"admin"}),
    ("GET", "/api/data-issues", {"admin"}),
    ("POST", "/api/import/preview", {"admin"}),
]
BODIES = {"/set-password": {"new_password": "abcdef1"}, "/api/sites": {"name": "Site X"},
          "/close": {"resolution_notes": "done"}, "/api/tickets/{ticket}": {"title": "t"}}


@pytest.fixture()
def ticket(db, seeded):
    t = models.Ticket(creator_id=seeded["emp"].id, title="Printer", description="broken", status="Open",
                      assigned_to="IT Support")
    db.add(t)
    db.commit()
    return t


@pytest.mark.parametrize("method,path,allowed", MATRIX, ids=[f"{m} {p}" for m, p, _ in MATRIX])
def test_permission_matrix_matches_old_roles(db, seeded, client, ticket, method, path, allowed):
    url = path.replace("{emp}", str(seeded["emp"].id)).replace("{ticket}", str(ticket.id))
    body = next((v for k, v in BODIES.items() if url.endswith(k) or path == k), None)
    tokens = {role: login(client, seeded[role].email) for role in ROLES}
    for role in ROLES:
        kw = {"headers": tokens[role]}
        if method == "POST" and path == "/api/import/preview":
            kw["files"] = [("files", ("x.txt", b"x", "text/plain"))]
        elif body is not None:
            kw["json"] = body
        r = client.request(method, url, **kw)
        if role in allowed:
            assert r.status_code != 403, (role, r.status_code, r.text)
        else:
            assert r.status_code == 403, (role, r.status_code, r.text)


def test_ticket_visibility_unchanged(db, seeded, client, ticket):
    for role in ROLES:
        n = len(client.get("/api/tickets", headers=login(client, seeded[role].email)).json())
        assert n == 1, role          # staff roles see all; the employee sees their own


def test_me_returns_permissions(db, seeded, client):
    me = client.get("/api/users/me", headers=login(client, seeded["net"].email)).json()
    assert "inventory.view" in me["permissions"] and "tickets.edit" not in me["permissions"]
    assert me["groups"] == ["Network"]
    assert me["role"] == "Network"


def test_only_access_managers_can_change_roles(db, seeded, client):
    target = seeded["emp"].id
    for who in ("it", "net"):
        r = client.patch(f"/api/users/{target}", headers=login(client, seeded[who].email), json={"role": "Admin"})
        assert r.status_code == 403, who
    # ...and cannot create admins either
    r = client.post("/api/users", headers=login(client, seeded["it"].email),
                    json={"name": "X Y", "email": "x@y.z", "role": "Admin", "password": "abcdef"})
    assert r.status_code == 403
    r = client.patch(f"/api/users/{target}", headers=login(client, "admin@company.com"), json={"role": "IT Support"})
    assert r.status_code == 200
    me = client.get("/api/users/me", headers=login(client, seeded["emp"].email)).json()
    assert "tickets.edit" in me["permissions"] and me["groups"] == ["IT Support"]


def test_groups_extra_grants_and_audit(db, seeded, client):
    h = login(client, "admin@company.com")
    g = client.post("/api/access/groups", headers=h, json={"name": "Auditors", "permissions": ["inventory.view"]}).json()
    emp = seeded["emp"].id
    assert client.put(f"/api/access/users/{emp}/groups", headers=h, json={"group_ids": [g["id"]]}).status_code == 200
    d = client.put(f"/api/access/users/{emp}/permissions", headers=h, json={"permissions": ["dashboard.view"]}).json()
    eff = {e["permission"]: e["sources"] for e in d["effective"]}
    assert eff["inventory.view"] == ["Auditors"] and eff["dashboard.view"] == ["extra"]
    assert {a["action"] for a in d["audit"]} >= {"set_groups", "set_extra_permissions"}
    assert client.get("/api/devices", headers=login(client, seeded["emp"].email)).status_code == 200
    # rename / delete
    assert client.patch(f"/api/access/groups/{g['id']}", headers=h, json={"name": "Readers"}).json()["name"] == "Readers"
    assert client.delete(f"/api/access/groups/{g['id']}", headers=h).status_code == 204
    assert client.get("/api/devices", headers=login(client, seeded["emp"].email)).status_code == 403


def test_cannot_remove_own_access_or_last_admin(db, seeded, client):
    h = login(client, "admin@company.com")
    admin = seeded["admin"].id
    groups = {g["name"]: g["id"] for g in client.get("/api/access/groups", headers=h).json()}
    r = client.put(f"/api/access/users/{admin}/groups", headers=h, json={"group_ids": []})
    assert r.status_code == 400
    r = client.patch(f"/api/users/{admin}", headers=h, json={"role": "Employee"})
    assert r.status_code == 400
    r = client.patch(f"/api/users/{admin}", headers=h, json={"is_active": False})
    assert r.status_code == 400
    assert client.put(f"/api/access/groups/{groups['Administrators']}/permissions", headers=h,
                      json={"permissions": []}).status_code == 400
    assert client.delete(f"/api/access/groups/{groups['Administrators']}", headers=h).status_code == 400
    # A second manager makes it possible for the first to step down
    client.put(f"/api/access/users/{seeded['it'].id}/groups", headers=h, json={"group_ids": [groups["Administrators"]]})
    h2 = login(client, seeded["it"].email)
    assert client.put(f"/api/access/users/{admin}/groups", headers=h2, json={"group_ids": []}).status_code == 200


def test_deactivated_user_cannot_log_in(db, seeded, client):
    h = login(client, "admin@company.com")
    assert client.patch(f"/api/users/{seeded['emp'].id}", headers=h, json={"is_active": False}).status_code == 200
    r = client.post("/api/auth/login", json={"email": seeded["emp"].email, "password": "pass1234"})
    assert r.status_code == 401
