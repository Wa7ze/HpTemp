"""Import engine shared by Excel sheets and Word handover forms.

plan_*  : read-only. Works out, for every extracted record, who the employee
          is, which fields would be filled / are in conflict, and what happens
          to each device. The admin's decisions (edits, keep/use choices,
          picked user / location, skip) are applied on top.
apply_* : writes exactly what the plan says. Never deletes anything; a value
          that already exists is only replaced when the admin chose "use form
          value" for that field.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from .. import models, crypto, issues
from ..auth import unusable_password
from ..structure import Structure, BUSINESS_UNITS, SITE_HINTS, _key
from . import normalize as N
from .matching import People, Person

EMP_FIELDS = ["name", "employee_no", "title", "location_id", "company_id", "department_id", "manager_id"]
FIELD_LABELS = {
    "name": "Name", "employee_no": "Employee no", "title": "Job title", "location_id": "Location",
    "company_id": "Company", "department_id": "Department", "manager_id": "Manager",
}
DEVICE_FIELDS = ["type", "brand", "model", "serial_number", "device_name", "lp_os", "pc_os",
                 "has_laptop", "has_pc", "screen_count", "site", "location", "ext_num", "employee_num", "ip_address"]
TYPE_FLAGS = {"Laptop": ("has_laptop", "lp_os"), "Desktop": ("has_pc", "pc_os")}


# ── Context ──────────────────────────────────────────────────────────────────

class Context:
    def __init__(self, db: Session):
        self.db = db
        self.struct = Structure(db)
        self.people = People(db)
        self.devices: dict[int, models.Device] = {}
        self.by_serial: dict[str, list[int]] = {}
        self.by_user: dict[int, list[int]] = {}
        for d in db.query(models.Device).order_by(models.Device.id):
            self._index(d)
        self.unassigned = self.struct.company_by_code("UNASSIGNED")

    def _index(self, d: models.Device) -> None:
        self.devices[d.id] = d
        s = N.serial(d.serial_number)
        if s:
            ids = self.by_serial.setdefault(s, [])
            if d.id not in ids:
                ids.append(d.id)
        if d.assigned_user_id:
            ids = self.by_user.setdefault(d.assigned_user_id, [])
            if d.id not in ids:
                ids.append(d.id)

    def reindex(self, d: models.Device) -> None:
        """Call after a device changed holder or serial."""
        for uid, lst in self.by_user.items():
            if uid != d.assigned_user_id and d.id in lst:
                lst.remove(d.id)
        for key, lst in self.by_serial.items():
            if d.id in lst and key != N.serial(d.serial_number):
                lst.remove(d.id)
        self._index(d)

    def user_devices(self, uid: int | None, include_cleared=False) -> list[models.Device]:
        if not uid:
            return []
        ds = [self.devices[i] for i in self.by_user.get(uid, [])]
        return [d for d in ds if include_cleared or not d.cleared]

    # display helpers
    def loc_name(self, lid):
        loc = self.struct.locations.get(lid) if lid else None
        if not loc:
            return None
        site = self.struct.sites.get(loc.site_id)
        return f"{site.name if site else ''} / {loc.name}".strip(" /")

    def comp_name(self, cid):
        c = self.struct.companies.get(cid) if cid else None
        return c.code if c else None

    def dept_name(self, did):
        d = self.struct.departments.get(did) if did else None
        if not d:
            return None
        site = self.struct.sites.get(d.site_id)
        return f"{d.name} ({site.code or site.name})" if site else d.name

    def display(self, key, value):
        if value is None or value == "":
            return None
        return {"location_id": self.loc_name, "company_id": self.comp_name, "department_id": self.dept_name,
                "manager_id": self.people.name}.get(key, lambda v: v)(value)


# ── Resolution rules ─────────────────────────────────────────────────────────

def resolve_company(ctx: Context, company_raw, department_raw, site_code) -> dict:
    """Company rule from the structure brief:
    1. Factory users are always ARAC.
    2. A business unit named in the Department field wins (APC/APCC -> AAPC, ARAAC -> ARAC).
    3. Otherwise the Company field (with aliases).
    """
    dept_comp = ctx.struct.company(department_raw) if department_raw else None
    dept_is_bu = bool(dept_comp and dept_comp.code in BUSINESS_UNITS)
    out = {"company_id": None, "source": None, "department_consumed": dept_is_bu, "unknown": None}
    if site_code == "FAC":
        c = ctx.struct.company_by_code("ARAC")
        out.update(company_id=c.id if c else None, source="factory users are always ARAC")
        return out
    if dept_is_bu:
        out.update(company_id=dept_comp.id, source=f"business unit '{department_raw}' in the Department field")
        return out
    if company_raw:
        c = ctx.struct.company(company_raw)
        if c:
            out.update(company_id=c.id, source="Company field")
        else:
            out["unknown"] = company_raw
    return out


def resolve_department(ctx: Context, raw, site_id) -> dict:
    out = {"department_id": None, "site_hint": None, "unknown": None, "candidates": []}
    if not raw:
        return out
    k = _key(raw)
    if k in SITE_HINTS:
        out["site_hint"] = SITE_HINTS[k]
        return out
    if site_id is not None:
        d = ctx.struct.department(site_id, raw)
        if d:
            out["department_id"] = d.id
            return out
    else:
        # Site not known yet (new employee without a location): only a unique name resolves
        from ..structure import DEPARTMENT_ALIASES
        name = DEPARTMENT_ALIASES.get(k, raw.strip())
        matches = [x for x in ctx.struct.departments.values() if _key(x.name) == _key(name)]
        if len(matches) == 1:
            out["department_id"] = matches[0].id
        elif matches:
            out["candidates"] = [m.id for m in matches]
        else:
            out["unknown"] = raw
        return out
    out["unknown"] = raw
    return out


def device_values(entry: dict) -> dict:
    """Map an extracted device (Word form row) onto Device columns."""
    t = entry.get("type")
    vals = {"type": t, "brand": entry.get("brand"), "model": entry.get("model"),
            "serial_number": entry.get("serial"), "device_name": entry.get("computer_name")}
    flag, os_col = TYPE_FLAGS.get(t, (None, None))
    if flag:
        vals[flag] = True
    if entry.get("os"):
        vals[os_col or "pc_os"] = entry["os"]
    return {k: v for k, v in vals.items() if v not in (None, "")}


def _empty(v) -> bool:
    return v is None or v == "" or v is False or v == 0


def _field_rows(current: dict, incoming: dict, choices: dict, new: bool, ctx: Context | None = None,
                labels: dict | None = None) -> list[dict]:
    rows = []
    for k, v in incoming.items():
        if v is None or v == "":
            continue
        cur = current.get(k)
        if new:
            action = "set"
        elif cur == v or (isinstance(v, str) and isinstance(cur, str) and cur.strip().lower() == v.strip().lower()):
            action = "same"
        elif _empty(cur):
            action = "fill"
        else:
            action = "conflict"
        default = "keep" if action == "conflict" else "use"
        rows.append({
            "key": k, "label": (labels or {}).get(k, k),
            "form": v, "form_display": ctx.display(k, v) if ctx else v,
            "db": cur, "db_display": ctx.display(k, cur) if ctx and not _empty(cur) else (None if _empty(cur) else cur),
            "action": action, "choice": choices.get(k, default),
        })
    return rows


# ── Planning ─────────────────────────────────────────────────────────────────

def _employee_block(ctx: Context, emp: dict, dec: dict) -> dict:
    pick = dec.get("employee") or {}
    mode = pick.get("mode", "auto")
    if mode == "match" and pick.get("user_id") in ctx.people.by_id:
        m = {"status": "matched", "user_id": pick["user_id"], "by": "admin", "suggestions": [], "name_differs": False}
        p = ctx.people.by_id[pick["user_id"]]
        if emp.get("name") and N.name_key(emp["name"]) != N.name_key(p.name):
            m["name_differs"] = True
    elif mode == "new":
        m = {"status": "new", "user_id": None, "by": "admin", "suggestions": [], "name_differs": False}
    else:
        m = ctx.people.match(emp.get("name"), emp.get("employee_no"))
    if m["user_id"]:
        p = ctx.people.by_id[m["user_id"]]
        m["user_name"] = p.name
        m["inactive"] = not p.is_active
    return m


def plan_record(ctx: Context, rec: dict, dec: dict | None = None) -> dict:
    dec = dec or {}
    if dec.get("skip"):
        return {"skipped": True, "blocking": [], "warnings": [], "devices": [], "fields": []}
    emp = dict(rec.get("employee") or {})
    for k, v in (dec.get("edits") or {}).items():
        emp[k] = v
    emp["name"] = N.display_name(emp.get("name"))
    emp["employee_no"], emp_ok = N.employee_no(emp.get("employee_no"))
    set_ids = dec.get("set_ids") or {}
    form = rec.get("form") or {}
    warnings = list(rec.get("warnings") or [])
    blocking: list[str] = []
    planned_issues: list[dict] = []

    m = _employee_block(ctx, emp, dec)
    user = ctx.db.get(models.User, m["user_id"]) if m["user_id"] else None
    is_new = m["status"] == "new"

    # Location: receiver location isn't on Word forms; Excel rows carry a legacy text value
    location_id = set_ids.get("location_id")
    if location_id is None and user is not None:
        location_id = user.location_id
    legacy_loc = ctx.struct.location((rec.get("legacy") or {}).get("location"))
    if location_id is None and legacy_loc is not None:
        location_id = legacy_loc.id
    site_id = ctx.struct.location_site_id(location_id)
    site_code = ctx.struct.site_code(site_id)

    comp = resolve_company(ctx, emp.get("company"), emp.get("department"), site_code)
    company_id = set_ids.get("company_id", comp["company_id"])
    if comp["unknown"] and "company_id" not in set_ids:
        planned_issues.append({"kind": "unknown_company", "details": {"value": comp["unknown"]}})
        warnings.append(f"Unknown company '{comp['unknown']}'")

    dept = {"department_id": None, "site_hint": None, "unknown": None, "candidates": []}
    if not comp["department_consumed"]:
        dept = resolve_department(ctx, emp.get("department"), site_id)
    department_id = set_ids.get("department_id", dept["department_id"])
    if dept["site_hint"]:
        warnings.append(f"'{emp.get('department')}' is a Factory site hint, not a department")
    if dept["unknown"] and "department_id" not in set_ids:
        planned_issues.append({"kind": "missing_department", "details": {"value": dept["unknown"]}})
        warnings.append(f"Department '{dept['unknown']}' not found for this site")
    if is_new and location_id is None:
        # Pre-fill the location from the department's default location when known
        d = ctx.struct.departments.get(department_id) if department_id else None
        if d and d.default_location_id:
            location_id = d.default_location_id
        site_id = ctx.struct.location_site_id(location_id)

    # Manager
    manager = {"raw": emp.get("manager"), "status": None, "user_id": None, "suggestions": []}
    if "manager_id" in set_ids:
        manager.update(status="matched", user_id=set_ids["manager_id"], by="admin")
    elif emp.get("manager"):
        mm = ctx.people.match(emp["manager"])
        manager.update(status=mm["status"], user_id=mm["user_id"], by=mm["by"], suggestions=mm["suggestions"])
        if mm["status"] != "matched":
            planned_issues.append({"kind": "unmatched_manager", "details": {"value": emp["manager"]}})
    if manager["user_id"] and manager["user_id"] == m["user_id"]:
        manager.update(status="review", user_id=None)
    if manager["user_id"]:
        manager["user_name"] = ctx.people.name(manager["user_id"])

    if emp.get("employee_no") and not emp_ok:
        planned_issues.append({"kind": "unusual_employee_no", "details": {"value": emp["employee_no"]}})
    if emp.get("employee_no") and emp_ok:
        holder = ctx.people.by_emp.get(emp["employee_no"].upper())
        if holder and holder != m["user_id"]:
            warnings.append(f"Employee no {emp['employee_no']} already belongs to {ctx.people.name(holder)}")
            emp["employee_no"] = None

    incoming = {
        "name": emp.get("name"), "employee_no": emp.get("employee_no") if emp_ok else None,
        "title": emp.get("title"), "location_id": location_id if (is_new or "location_id" in set_ids or
                                                                 (user is not None and user.location_id is None)) else None,
        "company_id": company_id, "department_id": department_id, "manager_id": manager["user_id"],
    }
    current = {}
    if user is not None:
        current = {k: getattr(user, k) for k in EMP_FIELDS}
        current["name"] = ctx.people.name(user.id)
        # UNASSIGNED is a placeholder, so a real company fills it rather than conflicting
        if ctx.unassigned and current.get("company_id") == ctx.unassigned.id:
            current["company_id"] = None
    fields = _field_rows(current, incoming, dec.get("choices") or {}, is_new, ctx, FIELD_LABELS)
    if user is not None:
        # The name is never changed automatically: a differing name is a conflict kept as in the DB
        for f in fields:
            if f["key"] == "name" and f["action"] in ("conflict", "fill") and N.name_key(f["form"]) != N.name_key(f["db"] or ""):
                f["action"] = "conflict"
                f["choice"] = (dec.get("choices") or {}).get("name", "keep")
        fields = [f for f in fields if not (f["key"] == "name" and f["action"] == "same")]

    if m["status"] == "review":
        blocking.append("Pick who this employee is (or create a new employee)")
    if is_new and not emp.get("name"):
        blocking.append("The new employee needs a name")
    if is_new and location_id is None:
        blocking.append("Pick a location for the new employee")

    # Devices
    dev_plans = []
    dev_decs = dec.get("devices") or {}
    if rec.get("kind") == "xlsx":
        dev_plans.append(_plan_legacy_device(ctx, rec, user, dev_decs.get("0") or {}, location_id))
    for i, entry in enumerate(rec.get("devices") or []):
        dd = dev_decs.get(str(i)) or {}
        e = dict(entry)
        for k, v in (dd.get("edits") or {}).items():
            e[k] = N.serial(v) if k == "serial" else v
        dev_plans.append(_plan_device(ctx, e, i, user, dd, form, location_id))
    for dp in dev_plans:
        if dp.get("issue"):
            planned_issues.append(dp["issue"])
        warnings.extend(dp.pop("warnings", []))

    # Accessories / serial-less monitor -> notes on the main device
    notes = None
    acc = list(rec.get("accessories") or [])
    if acc:
        when = form.get("date") or "form"
        notes = f"Handover {when}: " + ", ".join(acc)

    return {
        "employee": {**m, "name": emp.get("name"), "employee_no": emp.get("employee_no"), "is_new": is_new},
        "location_id": location_id, "site_id": site_id,
        "company_source": comp["source"],
        "department_candidates": dept.get("candidates") or [],
        "manager": manager,
        "fields": fields,
        "devices": dev_plans,
        "notes": notes,
        "monitor_without_serial": bool(rec.get("monitor_without_serial")),
        "issues": planned_issues,
        "blocking": blocking,
        "warnings": warnings,
        "unknown_labels": rec.get("unknown_labels") or [],
        "form": form,
    }


def _device_current(d: models.Device) -> dict:
    return {k: getattr(d, k) for k in DEVICE_FIELDS}


def _plan_device(ctx: Context, entry: dict, idx: int, user, dd: dict, form: dict, location_id) -> dict:
    vals = device_values(entry)
    s = vals.get("serial_number")
    uid = user.id if user is not None else None
    existing = [ctx.devices[i] for i in ctx.by_serial.get(s, [])] if s else []
    out = {"idx": idx, "type": entry.get("type"), "brand": entry.get("brand"), "model": entry.get("model"),
           "serial": s, "computer_name": entry.get("computer_name"), "status": entry.get("status"),
           "device_id": None, "holder_id": None, "holder_name": None, "warnings": [], "issue": None}
    if len(existing) > 1:
        out["warnings"].append(f"Serial {s} is already on {len(existing)} devices")
    ex = existing[0] if existing else None
    if ex is not None:
        out["device_id"] = ex.id
        out["holder_id"] = ex.assigned_user_id
        out["holder_name"] = ctx.people.name(ex.assigned_user_id)
        if ex.cleared:
            out["choices"], default = ["reissue", "skip"], "reissue"
        elif uid and ex.assigned_user_id == uid:
            out["choices"], default = ["update", "skip"], "update"
        else:
            out["choices"] = ["move", "keep"]
            default = "move" if form.get("form_type") == "relocation" else "keep"
    else:
        rows = [d for d in ctx.user_devices(uid) if not N.serial(d.serial_number) and _compatible(d, entry.get("type"))]
        if rows:
            out["device_id"] = rows[0].id
            out["choices"], default = ["fill_row", "new", "skip"], "fill_row"
        else:
            out["choices"], default = ["new", "skip"], "new"
    choice = dd.get("choice") if dd.get("choice") in out["choices"] else default
    out["action"] = choice
    target = ctx.devices.get(out["device_id"]) if out["device_id"] else None
    if choice in ("update", "fill_row", "reissue", "move") and target is not None:
        out["changes"] = _field_rows(_device_current(target), vals, dd.get("choices") or {}, False)
    elif choice == "new":
        out["changes"] = _field_rows({}, vals, {}, True)
    else:
        out["changes"] = []
    if choice == "keep" and ex is not None:
        out["issue"] = {"kind": "serial_kept_with_holder", "device_id": ex.id,
                        "details": {"serial": s, "holder_id": ex.assigned_user_id, "holder": out["holder_name"],
                                    "form_employee": user.id if user is not None else None}}
    if entry.get("status") == "Replacement" and uid:
        others = [d for d in ctx.user_devices(uid) if d.id != out["device_id"] and _compatible(d, entry.get("type"))
                  and N.serial(d.serial_number) != s]
        if others:
            out["replaces"] = [o.id for o in others]
    return out


def _compatible(d: models.Device, t: str | None) -> bool:
    if t == "Laptop":
        return bool(d.has_laptop) or d.type == "Laptop" or (not d.has_pc and not d.type)
    if t == "Desktop":
        return bool(d.has_pc) or d.type == "Desktop" or (not d.has_laptop and not d.type)
    return d.type == t


def _plan_legacy_device(ctx: Context, rec: dict, user, dd: dict, location_id) -> dict:
    """Excel rows describe one device row per person (legacy layout)."""
    legacy = {k: v for k, v in (rec.get("legacy") or {}).items() if v not in (None, "")}
    if location_id and "location_id" not in legacy:
        legacy["location_id"] = location_id
    s = N.serial(legacy.get("serial_number"))
    uid = user.id if user is not None else None
    out = {"idx": "0", "legacy": True, "type": None, "brand": legacy.get("brand"), "model": legacy.get("model"),
           "serial": s, "device_id": None, "holder_id": None, "holder_name": None, "warnings": [], "issue": None}
    mine = ctx.user_devices(uid, include_cleared=True)
    target = None
    if mine:
        active = [d for d in mine if not d.cleared]
        target = active[0] if active else mine[0]
        out["device_id"] = target.id
        out["holder_id"] = uid
        out["choices"], default = (["update", "skip"], "update") if not target.cleared else (["reissue", "skip"], "reissue")
    else:
        ex = ctx.devices.get(ctx.by_serial.get(s, [None])[0]) if s and ctx.by_serial.get(s) else None
        if ex is not None:
            out.update(device_id=ex.id, holder_id=ex.assigned_user_id, holder_name=ctx.people.name(ex.assigned_user_id))
            out["choices"], default = ["move", "keep", "new"], "keep"
        else:
            out["choices"], default = ["new", "skip"], "new"
    choice = dd.get("choice") if dd.get("choice") in out["choices"] else default
    out["action"] = choice
    if choice in ("update", "reissue", "move") and out["device_id"]:
        cur = _device_current(ctx.devices[out["device_id"]])
        cur["location_id"] = ctx.devices[out["device_id"]].location_id
        out["changes"] = _field_rows(cur, legacy, dd.get("choices") or {}, False)
    elif choice == "new":
        out["changes"] = _field_rows({}, legacy, {}, True)
    else:
        out["changes"] = []
    if choice == "keep" and out["device_id"]:
        out["issue"] = {"kind": "serial_kept_with_holder", "device_id": out["device_id"],
                        "details": {"serial": s, "holder_id": out["holder_id"], "holder": out["holder_name"]}}
    return out


def record_signature(p: dict) -> list:
    """The parts of a plan that, if changed by someone else meanwhile, need a new review."""
    if p.get("skipped"):
        return ["skipped"]
    e = p["employee"]
    return [e["status"], e.get("user_id"),
            [(d.get("action"), d.get("device_id"), d.get("holder_id")) for d in p["devices"]]]


# ── Applying ─────────────────────────────────────────────────────────────────

def _new_email(db: Session, name: str) -> str:
    parts = name.split()
    first_initial = re.sub(r"[^a-z]", "", parts[0].lower())[:1] if parts else "u"
    last = re.sub(r"[^a-z]", "", parts[-1].lower()) if parts else "user"
    base = (first_initial + last) or "user"
    email, n = f"{base}@alessa.com.sa", 1
    while db.query(models.User.id).filter(models.User.email_hash == crypto.lookup_hash(email)).first():
        email, n = f"{base}{n}@alessa.com.sa", n + 1
    return email


def _chosen(row: dict) -> bool:
    return row["action"] in ("set", "fill") and row["choice"] != "keep" or row["action"] == "conflict" and row["choice"] == "use"


def apply_record(ctx: Context, rec: dict, p: dict, *, actor, source: str, source_file_id: int | None,
                 import_key: str | None, note: str) -> dict:
    """Write one planned record. Returns a change log."""
    db = ctx.db
    log = {"user": None, "user_changes": [], "devices": [], "issues": []}
    if p.get("skipped"):
        return log
    e = p["employee"]
    if p["blocking"]:
        raise ValueError("; ".join(p["blocking"]))
    vals = {f["key"]: f["form"] for f in p["fields"] if _chosen(f)}
    if e["is_new"]:
        user = models.User(name=vals.get("name") or e["name"], email=_new_email(db, vals.get("name") or e["name"]),
                           role="Employee", hashed_password=unusable_password(), must_change_password=True,
                           import_key=import_key)
        db.add(user)
        db.flush()
        log["user_created"] = True
    else:
        user = db.get(models.User, e["user_id"])
    log["user"] = user.id
    for f in p["fields"]:
        if not _chosen(f):
            continue
        if f["key"] == "name":
            if not e["is_new"]:
                user.name = f["form"]
        else:
            setattr(user, f["key"], f["form"])
        if f["key"] == "location_id" and f["form"]:
            loc = ctx.struct.locations.get(f["form"])
            if loc and not user.location:
                user.location = loc.name
        log["user_changes"].append({"field": f["key"], "before": f["db_display"] or f["db"],
                                    "after": f["form_display"] or f["form"], "action": f["action"]})
    if e["is_new"]:
        ctx.people.add(Person(user.id, user.name, user.employee_no, True, user.location_id, []))
    db.flush()

    loc = ctx.struct.locations.get(user.location_id) if user.location_id else None
    site = ctx.struct.sites.get(loc.site_id) if loc else None
    main_device = None
    for dp in p["devices"]:
        act = dp["action"]
        if act in ("skip", "keep"):
            continue
        if act == "new":
            d = models.Device(assigned_user_id=user.id, location_id=user.location_id,
                              site=site.name if site else None, location=loc.name if loc else None)
            db.add(d)
            for c in dp["changes"]:
                setattr(d, c["key"], c["form"])
            db.flush()
            ctx._index(d)
            db.add(models.DeviceHistory(device_id=d.id, to_user_id=user.id, to_location_id=user.location_id,
                                        changed_by_id=actor.id if actor else None, source=source,
                                        source_file_id=source_file_id, note=note, details={"action": "new"}))
            log["devices"].append({"device_id": d.id, "action": "new",
                                   "changes": [{"field": c["key"], "after": c["form"]} for c in dp["changes"]]})
        else:
            d = ctx.devices[dp["device_id"]]
            from_user, from_loc = d.assigned_user_id, d.location_id
            changed = []
            for c in dp["changes"]:
                if _chosen(c):
                    changed.append({"field": c["key"], "before": c["db"], "after": c["form"]})
                    setattr(d, c["key"], c["form"])
            if act in ("move", "reissue", "fill_row", "update") and d.assigned_user_id != user.id:
                d.assigned_user_id = user.id
                if user.location_id:
                    d.location_id = user.location_id
                    d.site = site.name if site else d.site
                    d.location = loc.name if loc else d.location
            if d.location_id is None and user.location_id:
                d.location_id = user.location_id
            if act == "reissue" and d.cleared:
                d.cleared, d.cleared_at, d.cleared_by_id, d.clearance_notes = False, None, None, None
            db.flush()
            ctx.reindex(d)
            db.add(models.DeviceHistory(device_id=d.id, from_user_id=from_user, to_user_id=d.assigned_user_id,
                                        from_location_id=from_loc, to_location_id=d.location_id,
                                        changed_by_id=actor.id if actor else None, source=source,
                                        source_file_id=source_file_id, note=note,
                                        details={"action": act, "changes": changed}))
            log["devices"].append({"device_id": d.id, "action": act, "changes": changed,
                                   "from_user": from_user, "to_user": d.assigned_user_id})
        if main_device is None and (d.has_laptop or d.has_pc or d.type in ("Laptop", "Desktop", None)):
            main_device = d
        for old_id in dp.get("replaces") or []:
            issues.raise_issue(db, "previous_device_replaced", f"replaced:{old_id}:{d.id}", device_id=old_id,
                               user_id=user.id, related_id=d.id, source_file_id=source_file_id,
                               details={"new_device_id": d.id, "serial": dp.get("serial")})
            log["issues"].append("previous_device_replaced")

    if p.get("notes") or p.get("monitor_without_serial"):
        target = main_device or next(iter(ctx.user_devices(user.id)), None)
        if target is not None:
            if p.get("notes") and p["notes"] not in (target.notes or ""):
                target.notes = ((target.notes + "\n") if target.notes else "") + p["notes"]
                log["notes"] = {"device_id": target.id, "added": p["notes"]}
            if p.get("monitor_without_serial"):
                target.has_monitor = True
                if not target.screen_count:
                    target.screen_count = 1

    fid = source_file_id or "x"
    for it in p["issues"]:
        fp = f"import:{fid}:{user.id}:{it['kind']}:{(it.get('details') or {}).get('value') or it.get('device_id') or ''}"
        if issues.raise_issue(db, it["kind"], fp, user_id=user.id, device_id=it.get("device_id"),
                              source_file_id=source_file_id, details=it.get("details")):
            log["issues"].append(it["kind"])
    db.flush()
    return log
