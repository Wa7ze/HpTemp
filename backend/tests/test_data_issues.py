from app import models
from conftest import make_user, login


def _issues(client, h, **params):
    return client.get("/api/data-issues", headers=h, params=params).json()


def test_scanner_finds_and_actions_resolve(db, seeded, client):
    a, b = make_user(db, "Holder One"), make_user(db, "Holder Two")
    d1 = models.Device(assigned_user_id=a.id, serial_number="DUP1", has_pc=True, brand="DELL")
    d2 = models.Device(assigned_user_id=b.id, serial_number="DUP1", has_pc=True)
    twice1 = models.Device(assigned_user_id=a.id, serial_number="TW1", has_laptop=True)
    twice2 = models.Device(assigned_user_id=a.id, serial_number="TW1", has_laptop=True, model="3410")
    piped = models.Device(assigned_user_id=b.id, model="755 | 990", serial_number="S1 | S2", brand="DELL", has_pc=True)
    bados = models.Device(assigned_user_id=b.id, serial_number="OS1", pc_os="1", has_pc=True)
    db.add_all([d1, d2, twice1, twice2, piped, bados])
    db.commit()
    h = login(client, "admin@company.com")
    summary = client.get("/api/data-issues/summary", headers=h).json()["by_kind"]
    assert summary == {"duplicate_serial": 1, "same_device_twice": 1, "piped_entry": 1, "bad_os": 1}

    by = {i["kind"]: i for i in _issues(client, h)}
    assert {x["user_name"] for x in by["duplicate_serial"]["holders"]} == {"Holder One", "Holder Two"}

    # split: one device per piped part
    r = client.post(f"/api/data-issues/{by['piped_entry']['id']}/resolve", headers=h, json={"action": "split", "data": {}})
    assert r.status_code == 200, r.text
    parts = db.query(models.Device).filter(models.Device.serial_number.in_(["S1", "S2"])).all()
    assert sorted((p.model, p.serial_number) for p in parts) == [("755", "S1"), ("990", "S2")]

    # merge: keep one, the other is cleared (never deleted) and its data fills the gaps
    r = client.post(f"/api/data-issues/{by['same_device_twice']['id']}/resolve", headers=h,
                    json={"action": "merge", "data": {"keep_device_id": twice1.id}})
    assert r.status_code == 200, r.text
    db.expire_all()
    assert db.get(models.Device, twice1.id).model == "3410"
    assert db.get(models.Device, twice2.id).cleared is True

    # edit: the second row had the wrong serial
    r = client.post(f"/api/data-issues/{by['duplicate_serial']['id']}/resolve", headers=h,
                    json={"action": "edit", "data": {"device_id": d2.id, "device": {"serial_number": "DUP2"}}})
    assert r.status_code == 200
    # assign moves a device and records history
    r = client.post(f"/api/data-issues/{by['bad_os']['id']}/resolve", headers=h,
                    json={"action": "assign", "data": {"device_id": bados.id, "user_id": a.id}})
    assert r.status_code == 200
    assert db.query(models.DeviceHistory).filter_by(device_id=bados.id, to_user_id=a.id).count() == 1
    assert _issues(client, h) == []
    # dismiss: a dismissed issue stays dismissed on later scans
    db.add(models.Device(assigned_user_id=b.id, serial_number="OS2", lp_os="?", has_laptop=True))
    db.commit()
    from app import issues
    issues.scan(db, force=True)
    iid = _issues(client, h)[0]["id"]
    client.post(f"/api/data-issues/{iid}/resolve", headers=h, json={"action": "dismiss", "data": {"reason": "ok"}})
    issues.scan(db, force=True)
    assert db.get(models.DataIssue, iid).status == "dismissed"
    assert _issues(client, h) == []
    assert db.query(models.Device).count() == 8   # split added one, nothing deleted
