"""Preview -> decisions -> confirm, through the HTTP API, on a throwaway DB."""
import io

from app import models
from conftest import make_user, login
from docx_factory import handover_form

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def loc(db, name):
    return db.query(models.Location).filter_by(name=name).one()


def dept(db, site_code, name):
    site = db.query(models.Site).filter_by(code=site_code).one()
    return db.query(models.Department).filter_by(site_id=site.id, name=name).one()


def comp(db, code):
    return db.query(models.Company).filter_by(code=code).one()


def preview(client, h, *files):
    r = client.post("/api/import/preview", headers=h,
                    files=[("files", (n, b, XLSX if n.endswith("xlsx") else DOCX)) for n, b in files])
    assert r.status_code == 200, r.text
    return r.json()


def decide(client, h, batch, file_id, decisions):
    r = client.patch(f"/api/import/{batch['id']}/files/{file_id}", headers=h, json={"decisions": decisions})
    assert r.status_code == 200, r.text
    return r.json()


def confirm(client, h, batch):
    r = client.post(f"/api/import/{batch['id']}/confirm", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def rec(batch, i=0):
    return batch["files"][i]["plan"]["records"][0]


def field(plan, key):
    return next((f for f in plan["fields"] if f["key"] == key), None)


def setup_people(db):
    ho6 = loc(db, "HO-6th Floor")
    cfo = make_user(db, "Ahmed Raza Hashmi", location_id=ho6.id)
    cfo.aliases = ["Ahmed Reda", "Ahmed Hashmi"]
    acc = make_user(db, "Abdulaziz Turki Alhagbani", employee_no="E04374", location_id=ho6.id)
    db.commit()
    return cfo, acc


def test_existing_employee_by_employee_no_fills_and_adds_device(db, seeded, client):
    cfo, acc = setup_people(db)
    h = login(client, "admin@company.com")
    b = preview(client, h, ("pc.docx", handover_form(
        name="Abdulaziz Alhagbani", emp_no="E04374", company="AIC", department="Finance",
        manager="Ahmed Hashmi", form_type="New", devices={"Desktop": ("DELL", "9020", "J25PM89")})))
    p = rec(b)
    assert p["employee"]["status"] == "matched" and p["employee"]["by"] == "employee_no"
    assert field(p, "name")["action"] == "conflict" and field(p, "name")["choice"] == "keep"
    assert field(p, "company_id")["action"] == "fill"
    assert field(p, "department_id")["action"] == "fill"
    assert p["manager"]["status"] == "matched" and p["manager"]["user_id"] == cfo.id   # via alias
    assert p["devices"][0]["action"] == "new"

    out = confirm(client, h, b)
    assert out["results"][0]["status"] == "imported"
    db.expire_all()
    u = db.get(models.User, acc.id)
    assert u.name == "Abdulaziz Turki Alhagbani"           # name never changed automatically
    assert u.company_id == comp(db, "AIC").id
    assert u.department_id == dept(db, "HO", "Finance").id
    assert u.manager_id == cfo.id
    d = db.query(models.Device).filter_by(serial_number="J25PM89").one()
    assert d.assigned_user_id == acc.id and d.has_pc and d.type == "Desktop"
    hist = db.query(models.DeviceHistory).filter_by(device_id=d.id).one()
    f = db.query(models.ImportFile).one()
    assert hist.source_file_id == f.id and hist.source == "docx_import"
    assert f.status == "imported" and f.changes["records"][0]["user_changes"]

    # The same file again is recognised and skipped by default
    b2 = preview(client, h, ("pc-again.docx", f.content))
    assert b2["files"][0]["plan"]["already_imported"]["file_id"] == f.id
    assert b2["files"][0]["plan"]["status"] == "skipped"
    assert confirm(client, h, b2)["results"][0]["status"] == "skipped"
    assert db.query(models.Device).filter_by(serial_number="J25PM89").count() == 1


def test_conflicts_keep_db_unless_admin_chooses_form(db, seeded, client):
    cfo, acc = setup_people(db)
    acc.department_id = dept(db, "HO", "Finance").id
    db.commit()
    h = login(client, "admin@company.com")
    form = handover_form(name="Abdulaziz Turki Alhagbani", emp_no="E04374", department="Marketing", company="")
    b = preview(client, h, ("a.docx", form))
    row = field(rec(b), "department_id")
    assert row["action"] == "conflict" and row["choice"] == "keep"
    confirm(client, h, b)
    db.expire_all()
    assert db.get(models.User, acc.id).department_id == dept(db, "HO", "Finance").id

    b = preview(client, h, ("b.docx", handover_form(name="Abdulaziz Turki Alhagbani", emp_no="E04374",
                                                    department="Marketing", company="", date="06/03/2026")))
    b = decide(client, h, b, b["files"][0]["id"], {"records": {"0": {"choices": {"department_id": "use"}}}})
    confirm(client, h, b)
    db.expire_all()
    assert db.get(models.User, acc.id).department_id == dept(db, "HO", "Marketing").id


def test_serial_held_by_someone_else(db, seeded, client):
    cfo, acc = setup_people(db)
    other = make_user(db, "Previous Holder")
    db.add(models.Device(assigned_user_id=other.id, serial_number="LAP1", has_laptop=True, brand="DELL"))
    db.commit()
    h = login(client, "admin@company.com")
    # New form: default is to keep the device with its holder and raise an issue
    b = preview(client, h, ("n.docx", handover_form(name="Abdulaziz Turki Alhagbani", emp_no="E04374",
                                                    form_type="New", devices={"Laptop": ("DELL", "3410", "LAP1")})))
    dp = rec(b)["devices"][0]
    assert dp["action"] == "keep" and dp["holder_name"] == "Previous Holder"
    confirm(client, h, b)
    db.expire_all()
    assert db.query(models.Device).filter_by(serial_number="LAP1").one().assigned_user_id == other.id
    assert db.query(models.DataIssue).filter_by(kind="serial_kept_with_holder", status="open").count() == 1

    # Relocation form: moving to the receiver is pre-selected, with history
    b = preview(client, h, ("r.docx", handover_form(name="Abdulaziz Turki Alhagbani", emp_no="E04374", date="07/03/2026",
                                                    form_type="Relocation", devices={"Laptop": ("DELL", "3410", "LAP1")})))
    assert rec(b)["devices"][0]["action"] == "move"
    confirm(client, h, b)
    db.expire_all()
    d = db.query(models.Device).filter_by(serial_number="LAP1").one()
    assert d.assigned_user_id == acc.id
    moved = db.query(models.DeviceHistory).filter_by(device_id=d.id).order_by(models.DeviceHistory.id.desc()).first()
    assert moved.from_user_id == other.id and moved.to_user_id == acc.id


def test_new_employee_needs_location_and_cannot_log_in(db, seeded, client):
    h = login(client, "admin@company.com")
    b = preview(client, h, ("new.docx", handover_form(name="Brand New Person", emp_no="E07777", department="Projects Sales",
                                                      company="APC", devices={"Laptop": ("HP", "840", "NEW1")})))
    p = rec(b)
    assert p["employee"]["status"] == "new"
    # Projects Sales exists in HO and SC: the location can't be guessed, so it is required
    assert "Pick a location for the new employee" in p["blocking"]
    assert confirm(client, h, b)["results"][0]["status"] == "blocked"

    b = decide(client, h, b, b["files"][0]["id"],
               {"records": {"0": {"set_ids": {"location_id": loc(db, "HO-3rd Floor").id}}}})
    p = rec(b)
    assert not p["blocking"]
    assert field(p, "department_id")["form_display"].startswith("Projects Sales")
    assert field(p, "company_id")["form_display"] == "AAPC"
    out = confirm(client, h, b)
    assert out["results"][0]["status"] == "imported"
    db.expire_all()
    u = db.query(models.User).filter_by(employee_no="E07777").one()
    assert u.location_id == loc(db, "HO-3rd Floor").id and not u.can_login
    assert client.post("/api/auth/login", json={"email": u.email, "password": ""}).status_code in (401, 422)
    assert db.query(models.Device).filter_by(serial_number="NEW1").one().assigned_user_id == u.id


def test_close_spelling_needs_review_and_is_never_auto_matched(db, seeded, client):
    samy = make_user(db, "Ahmed Samy", location_id=loc(db, "HO-2nd Floor").id)
    db.commit()
    h = login(client, "admin@company.com")
    b = preview(client, h, ("s.docx", handover_form(name="Ahmad Sammy", emp_no="", company="AIC", department="ARAAC")))
    p = rec(b)
    assert p["employee"]["status"] == "review"
    assert p["employee"]["suggestions"][0]["id"] == samy.id
    assert p["blocking"]
    b = decide(client, h, b, b["files"][0]["id"], {"records": {"0": {"employee": {"mode": "match", "user_id": samy.id}}}})
    p = rec(b)
    assert p["employee"]["status"] == "matched" and not p["blocking"]
    # ARAAC is an alias of ARAC, a business unit in the Department field: it wins over Company "AIC"
    assert field(p, "company_id")["form_display"] == "ARAC"


def test_unresolved_items_become_data_issues(db, seeded, client):
    cfo, acc = setup_people(db)
    h = login(client, "admin@company.com")
    b = preview(client, h, ("u.docx", handover_form(name="Abdulaziz Turki Alhagbani", emp_no="E04374",
                                                    company="NOPE Co", department="Basket Weaving", manager="Nobody Known")))
    confirm(client, h, b)
    kinds = {i.kind for i in db.query(models.DataIssue).filter_by(status="open")}
    assert {"unknown_company", "missing_department", "unmatched_manager"} <= kinds


def test_newest_form_wins_for_same_person(db, seeded, client):
    cfo, acc = setup_people(db)
    h = login(client, "admin@company.com")
    old = handover_form(name="Abdulaziz Turki Alhagbani", emp_no="E04374", department="Finance", company="AIC", date="01/01/2026")
    new = handover_form(name="Abdulaziz Turki Alhagbani", emp_no="E04374", department="AAPC", company="APC", date="01/02/2026")
    b = preview(client, h, ("old.docx", old), ("new.docx", new))
    old_plan = next(f for f in b["files"] if f["filename"] == "old.docx")["plan"]["records"][0]
    assert old_plan["same_person_as"]["filename"] == "new.docx"
    assert field(old_plan, "company_id")["superseded_by"] == "new.docx"
    assert field(old_plan, "company_id")["choice"] == "keep"
    confirm(client, h, b)
    db.expire_all()
    assert db.get(models.User, acc.id).company_id == comp(db, "AAPC").id


def test_changed_since_preview_is_not_applied(db, seeded, client):
    cfo, acc = setup_people(db)
    other = make_user(db, "Someone Else")
    db.commit()
    h = login(client, "admin@company.com")
    b = preview(client, h, ("c.docx", handover_form(name="Abdulaziz Turki Alhagbani", emp_no="E04374",
                                                    devices={"Laptop": ("DELL", "1", "CHG1")})))
    assert rec(b)["devices"][0]["action"] == "new"
    db.add(models.Device(assigned_user_id=other.id, serial_number="CHG1"))   # someone adds it meanwhile
    db.commit()
    out = confirm(client, h, b)
    assert out["results"][0]["status"] == "changed"
    assert db.query(models.Device).filter_by(serial_number="CHG1").count() == 1


def test_excel_uses_the_same_safe_merge_and_mark_missing(db, seeded, client):
    import openpyxl
    a = make_user(db, "Sheet Person")
    gone = make_user(db, "Gone Person")
    db.add(models.Device(assigned_user_id=a.id, site="Head Office", brand="Dell", serial_number="X1", has_pc=True))
    db.add(models.Device(assigned_user_id=gone.id, site="Head Office", brand="HP", serial_number="G1", has_pc=True))
    db.commit()
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Head Office"
    ws.append(["Name", "Location", "PC", "LP", "Brand", "Model", "Serial No."])
    ws.append(["Sheet Person", "HO-6TH", 1, 0, "HP", "800", "X1"])
    buf = io.BytesIO()
    wb.save(buf)
    h = login(client, "admin@company.com")
    b = preview(client, h, ("inv.xlsx", buf.getvalue()))
    f = b["files"][0]
    p = f["plan"]["records"][0]
    brand = next(c for c in p["devices"][0]["changes"] if c["key"] == "brand")
    assert brand["action"] == "conflict" and brand["choice"] == "keep"
    assert [m["id"] for m in f["plan"]["missing"]] == [gone.id]
    b = decide(client, h, b, f["id"], {"deactivate": [gone.id]})
    assert confirm(client, h, b)["results"][0]["status"] == "imported"
    db.expire_all()
    d = db.query(models.Device).filter_by(serial_number="X1").one()
    assert d.brand == "Dell" and d.model == "800"        # kept, and the empty model filled
    assert db.get(models.User, a.id).location_id == loc(db, "HO-6th Floor").id
    assert db.get(models.User, gone.id).is_active is False
    assert db.query(models.User).count() >= 8            # nobody deleted


def test_import_requires_permission(db, seeded, client):
    for who in ("emp", "net", "it"):
        h = login(client, seeded[who].email)
        r = client.post("/api/import/preview", headers=h, files=[("files", ("x.docx", handover_form(), DOCX))])
        assert r.status_code == 403, who


def test_discard_drops_the_uploaded_file(db, seeded, client):
    h = login(client, "admin@company.com")
    b = preview(client, h, ("x.docx", handover_form()))
    assert [x["id"] for x in client.get("/api/import/batches", headers=h).json()] == [b["id"]]
    assert client.post(f"/api/import/{b['id']}/discard", headers=h).status_code == 200
    db.expire_all()
    assert db.query(models.ImportFile).one().content is None
    assert client.get("/api/import/batches", headers=h).json() == []
