"""Company structure reference data and lookups.

Sites are the division level (HO / SC / FAC). Seeding only ever ADDS rows that
are missing; it never renames, moves or deletes anything, so it is safe to run
on every startup against production.
"""
from __future__ import annotations

import re
from sqlalchemy.orm import Session
from . import models

# site code -> (default site name, legacy name matchers)
SITES = {
    "HO":  "Head Office",
    "SC":  "Service Center",
    "FAC": "Factory",
}

# (site code, location, city, legacy free-text values seen in devices.location / users.location)
LOCATIONS = [
    ("HO",  "Showroom",     "Riyadh",         ["Show room", "Showroom"]),
    ("HO",  "HO-1st Floor", "Riyadh",         ["HO-1st", "HO-1ST"]),
    ("HO",  "HO-2nd Floor", "Riyadh",         ["HO-2nd", "HO-2ND"]),
    ("HO",  "HO-3rd Floor", "Riyadh",         ["HO-3rd", "HO-3RD"]),
    ("HO",  "HO-6th Floor", "Riyadh",         ["HO-6TH", "HO-6th"]),
    ("HO",  "HO-7th Floor", "Riyadh",         ["HO-7TH", "HO-7th"]),
    ("SC",  "Riyadh SC",    "Riyadh",         ["RYD-SC"]),
    ("SC",  "Dammam SC",    "Dammam",         []),
    ("SC",  "Mekkah SC",    "Mekkah",         []),
    ("SC",  "Khamis SC",    "Khamis Mushait", []),
    ("SC",  "Buraidah SC",  "Buraidah",       []),
    ("FAC", "Admin",        "Riyadh",         ["ADMIN"]),
    ("FAC", "H-VAC",        "Riyadh",         ["H-VAC"]),
    ("FAC", "APL",          "Riyadh",         ["APL"]),
    ("FAC", "Warehouse",    "Riyadh",         ["WH"]),
]

# code, name, parent, aliases
COMPANIES = [
    ("AIC",        "Alessa Industries Company",                          None,  []),
    ("HAASCO",     "Hamad A. Alessa & Sons Co.",                         "AIC", []),
    ("ARAC",       "Alessa for Refrigeration and Air Conditioning Co.",  "AIC", ["ARAAC"]),
    ("AAPC",       "Alessa Air-conditioning Projects Co.",               "AIC", ["APC", "APCC"]),
    ("AMOC",       "Alessa Maintenance & Operations Co.",                "AIC", []),
    ("UNASSIGNED", "Unassigned",                                         None,  []),
]
BUSINESS_UNITS = {"AAPC", "HAASCO", "AMOC", "ARAC"}

# site code, department, default location, arabic name
DEPARTMENTS = [
    ("HO", "IT Support",         "HO-1st Floor", "الدعم الفني"),
    ("HO", "Network",            "HO-1st Floor", "الشبكات"),
    ("HO", "ERP",                "HO-1st Floor", "تخطيط الموارد"),
    ("HO", "Human Resources",    "HO-2nd Floor", "الموارد البشرية"),
    ("HO", "Legal",              "HO-2nd Floor", "الشؤون القانونية"),
    ("HO", "Employee Affairs",   "HO-2nd Floor", "شؤون الموظفين"),
    ("HO", "Talent Acquisition", "HO-2nd Floor", "استقطاب المواهب"),
    ("HO", "Projects Sales",     "HO-3rd Floor", "مبيعات المشاريع"),
    ("HO", "Sales",              "HO-6th Floor", "المبيعات"),
    ("HO", "Finance",            "HO-6th Floor", "المالية"),
    ("HO", "Purchasing",         "HO-6th Floor", "المشتريات"),
    ("HO", "Marketing",          "HO-6th Floor", "التسويق"),
    ("HO", "Management",         "HO-7th Floor", "الإدارة العليا"),
    ("SC", "Service Center",     None,           "مركز الخدمة"),
    ("SC", "Projects Sales",     None,           "مبيعات المشاريع"),
    ("FAC", "R&D",               "H-VAC",        "البحث والتطوير"),
    ("FAC", "Lab",               "H-VAC",        "المختبر"),
    ("FAC", "Quality",           "H-VAC",        "الجودة"),
    ("FAC", "Production",        "APL",          "الإنتاج"),
    ("FAC", "Human Resources",   "Admin",        "الموارد البشرية"),
]

# Department aliases (normalized key -> canonical name). Same rules as the brief.
DEPARTMENT_ALIASES = {
    "hr": "Human Resources",
    "hr services": "Human Resources",
    "human resources": "Human Resources",
    "human resource": "Human Resources",
    "الموارد البشرية": "Human Resources",
    "laboratory": "Lab",
    "lab": "Lab",
    "sales": "Projects Sales",
    "aapc sales": "Projects Sales",
    "aapc-sales": "Projects Sales",
    "projects sales": "Projects Sales",
    "project sales": "Projects Sales",
    "r&d": "R&D",
    "rnd": "R&D",
    "research and development": "R&D",
    "it": "IT Support",
    "it support": "IT Support",
}
# Values that are Factory site hints, not departments
SITE_HINTS = {"h-fact": "FAC", "hvact rnd": "FAC", "hvac rnd": "FAC", "h fact": "FAC"}


def _key(s: str | None) -> str:
    return re.sub(r"\s+", " ", (s or "").strip().lower())


def seed(db: Session) -> dict:
    """Insert any missing sites codes, locations, companies and departments.
    Never modifies existing rows except filling an empty sites.code."""
    created = {"site_codes": 0, "locations": 0, "companies": 0, "departments": 0}

    sites = db.query(models.Site).all()
    by_code = {s.code: s for s in sites if s.code}
    for code, default_name in SITES.items():
        if code in by_code:
            continue
        site = next((s for s in sites if s.name == default_name and not s.code), None)
        if site is None:
            site = models.Site(name=default_name)
            db.add(site)
        site.code = code
        by_code[code] = site
        created["site_codes"] += 1
    db.flush()

    loc_rows = {(l.site_id, l.name): l for l in db.query(models.Location).all()}
    for code, name, city, legacy in LOCATIONS:
        site = by_code[code]
        if (site.id, name) not in loc_rows:
            loc = models.Location(site_id=site.id, name=name, city=city, legacy_names=legacy)
            db.add(loc)
            loc_rows[(site.id, name)] = loc
            created["locations"] += 1
    db.flush()

    comp_rows = {c.code: c for c in db.query(models.Company).all()}
    for code, name, parent, aliases in COMPANIES:
        if code not in comp_rows:
            c = models.Company(code=code, name=name, aliases=aliases)
            db.add(c)
            comp_rows[code] = c
            created["companies"] += 1
    db.flush()
    for code, _, parent, _ in COMPANIES:
        if parent and comp_rows[code].parent_id is None:
            comp_rows[code].parent_id = comp_rows[parent].id

    dept_rows = {(d.site_id, d.name): d for d in db.query(models.Department).all()}
    for code, name, default_loc, name_ar in DEPARTMENTS:
        site = by_code[code]
        if (site.id, name) in dept_rows:
            continue
        loc = loc_rows.get((site.id, default_loc)) if default_loc else None
        db.add(models.Department(site_id=site.id, name=name, name_ar=name_ar,
                                 default_location_id=loc.id if loc else None))
        created["departments"] += 1
    db.flush()
    return created


class Structure:
    """In-memory view of the structure tables for fast lookups during imports."""

    def __init__(self, db: Session):
        self.sites = {s.id: s for s in db.query(models.Site).all()}
        self.site_by_code = {s.code: s for s in self.sites.values() if s.code}
        self.locations = {l.id: l for l in db.query(models.Location).all()}
        self.companies = {c.id: c for c in db.query(models.Company).all()}
        self.departments = {d.id: d for d in db.query(models.Department).all()}

        self._loc_by_key: dict[str, models.Location] = {}
        for l in self.locations.values():
            for n in [l.name, *(l.legacy_names or [])]:
                self._loc_by_key.setdefault(_key(n), l)
        self._comp_by_key: dict[str, models.Company] = {}
        for c in self.companies.values():
            for n in [c.code, *(c.aliases or [])]:
                self._comp_by_key[_key(n)] = c

    def site_code(self, site_id: int | None) -> str | None:
        s = self.sites.get(site_id) if site_id else None
        return s.code if s else None

    def location(self, raw: str | None) -> models.Location | None:
        return self._loc_by_key.get(_key(raw)) if raw else None

    def company(self, raw: str | None) -> models.Company | None:
        return self._comp_by_key.get(_key(raw)) if raw else None

    def company_by_code(self, code: str) -> models.Company | None:
        return self._comp_by_key.get(_key(code))

    def department(self, site_id: int | None, raw: str | None) -> models.Department | None:
        if not raw:
            return None
        name = DEPARTMENT_ALIASES.get(_key(raw), raw.strip())
        for d in self.departments.values():
            if _key(d.name) == _key(name) and (site_id is None or d.site_id == site_id):
                return d
        return None

    def department_names(self) -> set[str]:
        return {_key(d.name) for d in self.departments.values()}

    def location_site_id(self, location_id: int | None) -> int | None:
        l = self.locations.get(location_id) if location_id else None
        return l.site_id if l else None
