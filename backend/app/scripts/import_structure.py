"""Company-structure import (company-structure.json -> users, locations, companies,
departments, devices).

    python -m app.scripts.import_structure --json PATH [--apply]
        [--confirm-matches FILE] [--deactivate-accounts]

Dry run is the default: the exact same code runs inside one transaction that
is rolled back at the end, so the printed plan is what --apply will do.

Safe for production:
- nothing is ever deleted; names, emails, passwords and roles are never changed;
- existing values are only FILLED when empty; a different value is reported;
- re-running is a no-op (import keys / lookups), a second dry run after
  --apply reports 0 creates;
- leavers and device-only accounts are only deactivated with
  --deactivate-accounts (is_active = false, data kept).
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict

from sqlalchemy.orm import Session

from .. import models, structure, permissions, issues
from ..auth import unusable_password
from ..importers import normalize as N
from ..importers.engine import _new_email
from ..importers.matching import People

DIVISION_CODE = {"HO": "HO", "SC": "SC", "Factory": "FAC"}
DEVICE_ONLY = {"calib-pe", "h-fact", "jaysamlab", "tahmed-prod", "fac-guddin-qc", "fac-nmserhi-pro",
               "engraving", "mramdan", "aldhafar legal", "service center (no one)"}
# Heads that run the department in more than one site (confirmed by the admin)
MULTI_SITE_HEADS = {"Projects Sales": ["HO", "SC"], "Human Resources": ["HO", "FAC"]}
NULL_SERIAL = {"none", "?", ""}


class Report:
    def __init__(self):
        self.counts: Counter = Counter()
        self.lines: list[str] = []

    def add(self, key, n=1):
        self.counts[key] += n

    def line(self, s):
        self.lines.append(s)


def raw_serial(v) -> str | None:
    """NONE / ? become empty; everything else is kept exactly as written."""
    if v is None:
        return None
    s = str(v).strip()
    return None if s.lower() in NULL_SERIAL else s


def run(db: Session, data: dict, *, confirm_matches: dict[str, int], deactivate: bool, rep: Report) -> None:
    created = structure.seed(db)
    for k, v in created.items():
        rep.add(f"{k} created", v)
    db.flush()
    S = structure.Structure(db)
    people = People(db)
    names = {pid: p.name for pid, p in people.by_id.items()}

    def loc_of(div, name):
        site = S.site_by_code[DIVISION_CODE[div]]
        return next(l for l in S.locations.values() if l.site_id == site.id and l.name == name)

    # ── Group JSON rows by person (Theeb appears twice) ──
    rows_by_key: dict[str, list[dict]] = defaultdict(list)
    for p in data["people"]:
        rows_by_key[N.name_key(p["name"])].append(p)

    leavers = {N.name_key(n) for n in data.get("left_company", [])}
    json_users: dict[str, models.User] = {}      # name key -> user (persons only)
    primary: dict[str, dict] = {}

    # ── Pass 1: users ──
    for key, rows in rows_by_key.items():
        rows.sort(key=lambda r: r["location"] == "Admin")          # HO seat first for Theeb
        p = rows[0]
        primary[key] = p
        device_only = p["is_shared_account"] or key in DEVICE_ONLY
        uid = confirm_matches.get(p["name"])
        by = "confirmed" if uid else None
        if not uid and p.get("employee_no") and p["employee_no"].upper() in people.by_emp:
            uid, by = people.by_emp[p["employee_no"].upper()], "employee_no"
        if not uid:
            hits = people.by_key.get(key, [])
            if len(hits) == 1:
                uid, by = hits[0], "name"
            elif len(hits) > 1:
                rep.line(f"  HELD   {p['name']}: {len(hits)} users have this exact name (#{', #'.join(map(str, hits))})")
                rep.add("users held")
                continue
        if device_only:
            if uid:
                rep.line(f"  DEVICE-ONLY #{uid} {p['name']} -> location {p['location']} (account kept"
                         f"{', deactivated' if deactivate else ''})")
                if deactivate:
                    _deactivate_device_account(db, db.get(models.User, uid), loc_of(p["division"], p["location"]), rep)
            continue

        loc = loc_of(p["division"], p["location"])
        site_id = loc.site_id
        comp = S.company_by_code(p["company"]) if p.get("company") else None
        dept = S.department(site_id, p["department"]) if p.get("department") else None
        if p.get("department") and not dept:
            rep.line(f"  WARN   {p['name']}: department '{p['department']}' not found at {p['division']}")
        want = {"location_id": loc.id, "company_id": comp.id if comp else None,
                "department_id": dept.id if dept else None, "title": p.get("title"),
                "employee_no": (p.get("employee_no") or None), "is_shared_account": bool(p["is_shared_account"]),
                "department_candidates": p.get("department_candidates") or None}
        if uid:
            u = db.get(models.User, uid)
            rep.add("users linked")
            changes, diffs = [], []
            for f, v in want.items():
                if v in (None, False, []):
                    continue
                cur = getattr(u, f)
                if cur in (None, "", [], False):
                    if f == "employee_no" and v.upper() in people.by_emp and people.by_emp[v.upper()] != u.id:
                        diffs.append(f"{f}: {v} belongs to another user")
                        continue
                    setattr(u, f, v)
                    changes.append(f)
                elif cur != v:
                    diffs.append(f"{f}: DB {cur!r} vs JSON {v!r}")
            aliases = [a for a in (p.get("aliases") or []) if a not in u.aliases]
            if aliases:
                u.aliases = u.aliases + aliases
                changes.append("aliases")
            legacy = S.location(u.location)
            note = f" (legacy '{u.location}' -> {loc.name})" if u.location and (not legacy or legacy.id != loc.id) else ""
            rep.line(f"  link   #{u.id} {names.get(u.id)} [{by}] -> {p['division']} / {loc.name} / "
                     f"{p['company']} / {p.get('department') or '-'}{note}"
                     + (f"  fill: {', '.join(changes)}" if changes else ""))
            for dd in diffs:
                rep.line(f"    DIFF {dd}")
                rep.add("field differences (kept DB)")
            if changes:
                rep.add("users updated")
        else:
            u = db.query(models.User).filter(models.User.import_key == f"structure:{key}").first()
            if u is None:
                u = models.User(name=" ".join(p["name"].split()), email=_new_email(db, p["name"]), role="Employee",
                                hashed_password=unusable_password(), must_change_password=True,
                                import_key=f"structure:{key}", location=loc.name)
                for f, v in want.items():
                    if v not in (None, []):
                        setattr(u, f, v)
                if p.get("aliases"):
                    u.aliases = p["aliases"]
                db.add(u)
                db.flush()
                rep.add("users created")
                rep.line(f"  create {p['name']} -> {p['division']} / {loc.name} / {p['company']} / "
                         f"{p.get('department') or '-'}"
                         + (f" (candidates: {', '.join(p['department_candidates'])})"
                            if not p.get("department") and p.get("department_candidates") else ""))
            else:
                rep.add("users already imported")
            from ..importers.matching import Person
            people.add(Person(u.id, u.name, u.employee_no, True, u.location_id, u.aliases))
        json_users[key] = u
    db.flush()

    # ── Pass 2: managers and department heads ──
    def resolve(name):
        if not name:
            return None
        k = N.name_key(name)
        if k in json_users:
            return json_users[k]
        if k in json_aliases:
            return json_users.get(json_aliases[k])
        m = people.match(name)
        return db.get(models.User, m["user_id"]) if m["status"] == "matched" else None

    json_aliases = {N.name_key(a): key for key, p in primary.items() for a in (p.get("aliases") or [])}
    for key, u in json_users.items():
        p = primary[key]
        if p.get("manager"):
            mgr = resolve(p["manager"])
            if mgr is None:
                rep.line(f"  WARN   manager '{p['manager']}' of {p['name']} not found")
                issues.raise_issue(db, "unmatched_manager", f"structure:mgr:{u.id}", user_id=u.id,
                                   details={"value": p["manager"]})
            elif u.manager_id is None and mgr.id != u.id:
                u.manager_id = mgr.id
                rep.add("managers set")
            elif u.manager_id not in (None, mgr.id):
                rep.line(f"    DIFF manager of {p['name']}: DB #{u.manager_id} vs JSON {p['manager']}")
        if p.get("is_department_head_of"):
            dname = p["is_department_head_of"]
            codes = MULTI_SITE_HEADS.get(dname) or [DIVISION_CODE[p["division"]]]
            for code in codes:
                d = S.department(S.site_by_code[code].id, dname)
                if d is None:
                    rep.line(f"  WARN   department '{dname}' missing at {code}")
                elif d.head_user_id is None:
                    d.head_user_id = u.id
                    rep.add("department heads set")
                    rep.line(f"  head   {p['name']} -> {dname} ({code})")
                elif d.head_user_id != u.id:
                    rep.line(f"    DIFF head of {dname} ({code}): DB #{d.head_user_id} vs JSON {p['name']}")

    # ── Pass 3: devices ──
    all_devices = db.query(models.Device).order_by(models.Device.id).all()
    by_serial: dict[str, list[models.Device]] = defaultdict(list)
    for d in all_devices:
        s = N.serial(d.serial_number)
        if s:
            by_serial[s].append(d)
    seen_in_json: dict[str, str] = {}
    linked_db_devices: set[int] = set()

    for key, rows in rows_by_key.items():
        p0 = primary[key]
        u = json_users.get(key)
        device_only = p0["is_shared_account"] or key in DEVICE_ONLY
        if u is None and not device_only:
            continue
        first_device = None
        for p in rows:
            loc = loc_of(p["division"], p["location"])
            site = S.sites[loc.site_id]
            for i, dev in enumerate(p.get("devices") or []):
                serial = raw_serial(dev.get("serial"))
                norm = N.serial(serial)
                ikey = f"structure:{key}:{loc.name}:{i}:{norm or (dev.get('model') or '').strip()}"
                existing_key = db.query(models.Device).filter(models.Device.import_key == ikey).first()
                if existing_key is not None:
                    rep.add("devices already imported")
                    if norm:
                        seen_in_json.setdefault(norm, p["name"])
                    linked_db_devices.add(existing_key.id)
                    first_device = first_device or existing_key
                    continue
                holder = None if device_only else u
                if norm and norm in seen_in_json:
                    kind = "same_device_twice" if seen_in_json[norm] == p["name"] else "duplicate_serial"
                    if issues.raise_issue(db, kind, f"structure:dup:{norm}:{key}", user_id=holder.id if holder else None,
                                          device_id=by_serial[norm][0].id if by_serial.get(norm) else None,
                                          details={"serial": serial, "holders": [],
                                                   "json_holders": [seen_in_json[norm], p["name"]]}):
                        rep.line(f"  DUP    {serial}: {p['name']} and {seen_in_json[norm]} -> one device, kept with the first")
                        rep.add("duplicate serials recorded")
                    continue
                match = by_serial.get(norm, []) if norm else []
                if match:
                    d = match[0]
                    seen_in_json[norm] = p["name"]
                    if (holder and d.assigned_user_id == holder.id) or (device_only and d.assigned_user_id is None) or \
                            (device_only and d.assigned_user_id and N.name_key(names.get(d.assigned_user_id)) == key):
                        linked_db_devices.add(d.id)
                        first_device = first_device or d
                        if d.import_key is not None:
                            rep.add("devices already imported")
                            continue
                        if d.location_id is None:
                            d.location_id = loc.id
                        d.import_key = ikey
                        rep.add("devices linked")
                        db.add(models.DeviceHistory(device_id=d.id, from_user_id=d.assigned_user_id,
                                                    to_user_id=d.assigned_user_id, to_location_id=loc.id,
                                                    source="structure_import", note="Linked to company structure"))
                    else:
                        cur = names.get(d.assigned_user_id) or "no one"
                        leaver = N.name_key(cur) in leavers
                        if issues.raise_issue(db, "leaver_holds_device" if leaver else "serial_kept_with_holder",
                                              f"structure:kept:{norm}", device_id=d.id,
                                              user_id=holder.id if holder else None,
                                              details={"serial": serial, "holder_id": d.assigned_user_id, "holder": cur,
                                                       "json_holder": p["name"]}):
                            rep.line(f"  KEPT   {serial} ({p['name']}) stays with #{d.assigned_user_id} {cur}"
                                     f"{' (leaver: probably handed over)' if leaver else ''}")
                            rep.add("serials kept with current holder")
                    continue
                if norm:
                    seen_in_json[norm] = p["name"]
                t = "Laptop" if dev.get("type") == "Laptop" else "Desktop"
                nd = models.Device(
                    assigned_user_id=holder.id if holder else None, location_id=loc.id, site=site.name,
                    location=loc.name, type=t, brand=dev.get("brand"), model=dev.get("model"), serial_number=serial,
                    has_laptop=t == "Laptop", has_pc=t == "Desktop", import_key=ikey,
                    notes=f"count: {dev['count']}" if (dev.get("count") or 1) > 1 else None)
                if dev.get("os") is not None:
                    setattr(nd, "lp_os" if t == "Laptop" else "pc_os", str(dev["os"]))
                db.add(nd)
                db.flush()
                if norm:
                    by_serial[norm].append(nd)
                db.add(models.DeviceHistory(device_id=nd.id, to_user_id=nd.assigned_user_id, to_location_id=loc.id,
                                            source="structure_import", note="Created from company structure"))
                first_device = first_device or nd
                rep.add("devices created" + (" (location only)" if holder is None else ""))
        # Monitor / accessories text -> notes on the person's first device
        extra = "; ".join(x for x in (f"Monitor: {p0['monitor']}" if p0.get("monitor") else None,
                                      f"Accessories: {p0['accessories']}" if p0.get("accessories") else None) if x)
        if extra and first_device is not None and extra not in (first_device.notes or ""):
            first_device.notes = ((first_device.notes + "\n") if first_device.notes else "") + extra
            rep.add("device notes added")
        # A matched user's existing device that the JSON doesn't list
        if u is not None and not device_only:
            for d in all_devices:
                if d.assigned_user_id == u.id and not d.cleared and d.id not in linked_db_devices and d.import_key is None:
                    if issues.raise_issue(db, "inventory_differs", f"structure:differs:{d.id}", device_id=d.id,
                                          user_id=u.id, details={"db_serial": d.serial_number,
                                                                 "json_serials": [x.get("serial") for r in rows for x in r.get("devices") or []]}):
                        rep.line(f"  DIFFER #{d.id} of {p0['name']}: DB serial {d.serial_number or '(empty)'} not in the JSON")
                        rep.add("inventory differences recorded")

    # ── DB users not in the JSON ──
    matched_ids = {u.id for u in json_users.values()}
    for pid, pr in list(people.by_id.items()):
        k = N.name_key(pr.name)
        if pid in matched_ids or k in rows_by_key:
            continue
        u = db.get(models.User, pid)
        if k in leavers:
            rep.add("leavers found")
            if deactivate and u.is_active:
                u.is_active = False
                db.add(models.AccessAudit(target_user_id=u.id, action="deactivate", after={"source": "structure import: leaver"}))
                rep.add("leavers deactivated")
            for d in all_devices:
                if d.assigned_user_id == u.id and not d.cleared:
                    issues.raise_issue(db, "leaver_holds_device", f"structure:leaver:{d.id}", device_id=d.id,
                                       user_id=u.id, details={"serial": d.serial_number, "holder": pr.name})
            rep.line(f"  LEAVER #{pid} {pr.name}{' -> deactivated' if deactivate else ''}")
        elif u.role == "Admin" or permissions.effective_permissions(db, pid):
            continue
        else:
            if u.location_id is None and S.location(u.location):
                u.location_id = S.location(u.location).id
            issues.raise_issue(db, "unmatched_person", f"structure:unmatched:{pid}", user_id=pid,
                               details={"name": pr.name, "legacy_location": u.location})
            rep.line(f"  UNMATCHED DB user #{pid} {pr.name} (not in the JSON)")
            rep.add("db users not in json")
    db.flush()


def _deactivate_device_account(db: Session, u: models.User, loc: models.Location, rep: Report) -> None:
    """A device-only 'user' (a PC name, a shared line PC): keep the account but
    block it, and attach its devices to the location instead."""
    if u is None:
        return
    if u.is_active:
        u.is_active = False
        db.add(models.AccessAudit(target_user_id=u.id, action="deactivate",
                                  after={"source": "structure import: device-only account"}))
        rep.add("device-only accounts deactivated")
    u.is_shared_account = True
    for d in db.query(models.Device).filter(models.Device.assigned_user_id == u.id):
        db.add(models.DeviceHistory(device_id=d.id, from_user_id=u.id, to_user_id=None, from_location_id=d.location_id,
                                    to_location_id=loc.id, source="structure_import",
                                    note="Device-only account: device attached to its location"))
        d.assigned_user_id = None
        d.location_id = loc.id
        rep.add("devices moved to location")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--json", required=True)
    ap.add_argument("--apply", action="store_true", help="write the changes (default: dry run)")
    ap.add_argument("--confirm-matches", help='JSON file {"JSON name": db_user_id} for confirmed spelling variants')
    ap.add_argument("--deactivate-accounts", action="store_true", help="deactivate leavers and device-only accounts")
    args = ap.parse_args(argv)

    from ..database import SessionLocal, engine
    # Bring the schema up to date first (same idempotent steps as app startup),
    # so the import works whether or not the new backend has been deployed yet.
    from .. import main as app_main          # importing it runs create_all() for new tables
    app_main.run_migrations()
    data = json.load(open(args.json, encoding="utf-8"))
    confirm = json.load(open(args.confirm_matches, encoding="utf-8")) if args.confirm_matches else {}
    print(f"Database: {engine.url.render_as_string(hide_password=True)}")
    print("== PLAN (dry run, nothing written) ==" if not args.apply else "== APPLYING ==")
    db = SessionLocal()
    rep = Report()
    try:
        run(db, data, confirm_matches=confirm, deactivate=args.deactivate_accounts, rep=rep)
        for ln in rep.lines:
            print(ln)
        print("== SUMMARY ==")
        for k, v in sorted(rep.counts.items()):
            print(f"  {k:40s} {v}")
        if args.apply:
            db.commit()
            print("Committed.")
        else:
            db.rollback()
            print("Rolled back (dry run). Re-run with --apply to write.")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    sys.exit(main())
