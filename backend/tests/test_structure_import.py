"""Company-structure import on a small synthetic JSON."""
from app import models
from app.scripts.import_structure import run, Report
from conftest import make_user


def person(name, div="HO", loc="HO-6th Floor", company="AIC", dept=None, **kw):
    base = {"name": name, "division": div, "location": loc, "company": company, "department": dept,
            "department_candidates": [], "is_department_head_of": None, "manager": None, "title": None,
            "employee_no": None, "is_shared_account": False, "devices": [], "monitor": None, "accessories": None}
    base.update(kw)
    return base


DATA = {
    "people": [
        person("Head Person", dept="Finance", is_department_head_of="Finance", aliases=["Hp Alias"],
               devices=[{"type": "Laptop", "count": 1, "brand": "DELL", "model": "3410", "serial": "HP1", "os": "1"}]),
        person("Staff Member", dept=None, manager="Hp Alias", department_candidates=["Sales", "Finance"],
               employee_no="E01111", monitor="DELL S2425H (SN M1)",
               devices=[{"type": "PC", "count": 2, "brand": "DELL", "model": "755 | 990", "serial": "A1 | B2", "os": None},
                        {"type": "Laptop", "count": 1, "brand": "HP", "model": "x", "serial": "NONE", "os": "Windows 11"}]),
        person("Twin Seat", loc="HO-2nd Floor", devices=[{"type": "PC", "count": 1, "brand": "DELL", "model": "1", "serial": "TS1", "os": None}]),
        person("Twin Seat", div="Factory", loc="Admin", company="ARAC",
               devices=[{"type": "PC", "count": 1, "brand": "DELL", "model": "2", "serial": "TS2", "os": None}]),
        person("APL Line", div="Factory", loc="APL", company="ARAC", is_shared_account=True,
               devices=[{"type": "PC", "count": 1, "brand": "DELL", "model": "780", "serial": "AP1", "os": None}]),
        person("Dup Holder", devices=[{"type": "PC", "count": 1, "brand": "DELL", "model": "1", "serial": "HP1", "os": None}]),
    ],
    "left_company": ["Old Leaver"],
}


def test_structure_import_is_additive_and_idempotent(db):
    head = make_user(db, "Head Person", location="HO-6TH")
    db.add(models.Device(assigned_user_id=head.id, serial_number="HP1", has_laptop=True, brand="Dell"))
    leaver = make_user(db, "Old Leaver")
    db.add(models.Device(assigned_user_id=leaver.id, serial_number="LV1", has_pc=True))
    apl = make_user(db, "Apl Line")
    db.commit()
    before_users = db.query(models.User).count()

    rep = Report()
    run(db, DATA, confirm_matches={}, deactivate=True, rep=rep)
    db.commit()
    c = rep.counts
    assert c["users linked"] == 1 and c["users created"] == 3           # Staff, Twin (merged), Dup Holder
    assert db.query(models.User).count() == before_users + 3            # nothing deleted

    db.expire_all()
    head = db.get(models.User, head.id)
    staff = db.query(models.User).filter_by(employee_no="E01111").one()
    twin = db.query(models.User).filter(models.User.import_key == "structure:twin seat").one()
    assert head.location_id and head.department_id and head.location == "HO-6TH"   # legacy text untouched
    assert staff.manager_id == head.id                                   # resolved through the alias
    assert staff.department_candidates == ["Sales", "Finance"] and staff.department_id is None
    assert not staff.can_login
    fin = db.query(models.Department).filter_by(name="Finance").one()
    assert fin.head_user_id == head.id

    # piped values kept as written, NONE -> empty, os "1" kept, count noted
    piped = db.query(models.Device).filter_by(serial_number="A1 | B2").one()
    assert piped.model == "755 | 990" and "count: 2" in piped.notes and "Monitor: DELL S2425H" in piped.notes
    assert db.query(models.Device).filter_by(assigned_user_id=staff.id, serial_number=None).one().lp_os == "Windows 11"
    # Twin: one person, Factory PC kept with them at Factory Admin
    ts2 = db.query(models.Device).filter_by(serial_number="TS2").one()
    assert ts2.assigned_user_id == twin.id and ts2.location_ref.name == "Admin"
    assert twin.location_ref.name == "HO-2nd Floor"
    # duplicate serial in the JSON: one device, first holder keeps it, issue recorded
    assert db.query(models.Device).filter_by(serial_number="HP1").count() == 1
    assert db.query(models.DataIssue).filter_by(kind="duplicate_serial").count() == 1
    # shared line PC: device on the location, account deactivated (not deleted)
    ap = db.query(models.Device).filter_by(serial_number="AP1").one()
    assert ap.assigned_user_id is None and ap.location_ref.name == "APL"
    assert db.get(models.User, apl.id).is_active is False
    assert db.get(models.User, leaver.id).is_active is False
    assert db.query(models.DataIssue).filter_by(kind="leaver_holds_device").count() == 1

    # Second run: nothing new
    rep2 = Report()
    run(db, DATA, confirm_matches={}, deactivate=True, rep=rep2)
    db.commit()
    assert rep2.counts["users created"] == 0
    assert not any(k.startswith("devices created") for k in rep2.counts)
