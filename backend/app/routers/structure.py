"""Company structure: sites > locations, companies, departments (per site)."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, cache
from ..permissions import require
from .auth import get_current_user_dep

router = APIRouter()
MANAGE = require("structure.manage")


def load_structure(db: Session) -> dict:
    def load():
        user_counts = dict(db.query(models.User.location_id, func.count(models.User.id))
                             .filter(models.User.is_active == True).group_by(models.User.location_id))
        return {
            "sites": [{"id": s.id, "name": s.name, "code": s.code}
                      for s in db.query(models.Site).order_by(models.Site.id)],
            "locations": [{"id": l.id, "site_id": l.site_id, "name": l.name, "city": l.city,
                           "legacy_names": l.legacy_names or [], "user_count": user_counts.get(l.id, 0)}
                          for l in db.query(models.Location).order_by(models.Location.site_id, models.Location.id)],
            "companies": [{"id": c.id, "code": c.code, "name": c.name, "parent_id": c.parent_id,
                           "aliases": c.aliases or []}
                          for c in db.query(models.Company).order_by(models.Company.id)],
            "departments": [{"id": d.id, "site_id": d.site_id, "name": d.name, "name_ar": d.name_ar,
                             "default_location_id": d.default_location_id, "head_user_id": d.head_user_id}
                            for d in db.query(models.Department).order_by(models.Department.site_id, models.Department.name)],
        }
    return cache.get_or_set("structure:tree", 120, load)


@router.get("/structure")
def get_structure(db: Session = Depends(get_db), _: models.User = Depends(get_current_user_dep)):
    return load_structure(db)


class LocationBody(BaseModel):
    site_id: int | None = None
    name: str | None = None
    city: str | None = None


class CompanyBody(BaseModel):
    code: str | None = None
    name: str | None = None
    parent_id: int | None = None
    aliases: list[str] | None = None


class DepartmentBody(BaseModel):
    site_id: int | None = None
    name: str | None = None
    name_ar: str | None = None
    default_location_id: int | None = None
    head_user_id: int | None = None


def _clean(v: str | None) -> str | None:
    return " ".join(v.split()) if v and v.strip() else None


@router.post("/locations")
def create_location(body: LocationBody, db: Session = Depends(get_db), _: models.User = Depends(MANAGE)):
    name = _clean(body.name)
    if not name or not body.site_id or not db.get(models.Site, body.site_id):
        raise HTTPException(status_code=400, detail="Site and name are required")
    if db.query(models.Location.id).filter(models.Location.site_id == body.site_id, models.Location.name == name).first():
        raise HTTPException(status_code=400, detail="This location already exists in the site")
    loc = models.Location(site_id=body.site_id, name=name, city=_clean(body.city), legacy_names=[])
    db.add(loc)
    db.commit()
    return {"id": loc.id}


@router.patch("/locations/{location_id}")
def update_location(location_id: int, body: LocationBody, db: Session = Depends(get_db), _: models.User = Depends(MANAGE)):
    loc = db.get(models.Location, location_id)
    if not loc:
        raise HTTPException(status_code=404, detail="Location not found")
    if body.name is not None:
        name = _clean(body.name)
        if not name:
            raise HTTPException(status_code=400, detail="Name is required")
        if db.query(models.Location.id).filter(models.Location.site_id == loc.site_id, models.Location.name == name,
                                               models.Location.id != loc.id).first():
            raise HTTPException(status_code=400, detail="This location already exists in the site")
        loc.name = name
    if body.city is not None:
        loc.city = _clean(body.city)
    db.commit()
    return {"id": loc.id}


@router.post("/companies")
def create_company(body: CompanyBody, db: Session = Depends(get_db), _: models.User = Depends(MANAGE)):
    code = (body.code or "").strip().upper()
    name = _clean(body.name)
    if not code or not name:
        raise HTTPException(status_code=400, detail="Code and name are required")
    if db.query(models.Company.id).filter(models.Company.code == code).first():
        raise HTTPException(status_code=400, detail="A company with this code already exists")
    c = models.Company(code=code, name=name, parent_id=body.parent_id,
                       aliases=[a.strip().upper() for a in (body.aliases or []) if a.strip()])
    db.add(c)
    db.commit()
    return {"id": c.id}


@router.patch("/companies/{company_id}")
def update_company(company_id: int, body: CompanyBody, db: Session = Depends(get_db), _: models.User = Depends(MANAGE)):
    c = db.get(models.Company, company_id)
    if not c:
        raise HTTPException(status_code=404, detail="Company not found")
    if body.name is not None and _clean(body.name):
        c.name = _clean(body.name)
    if body.parent_id is not None:
        if body.parent_id == c.id:
            raise HTTPException(status_code=400, detail="A company cannot be its own parent")
        c.parent_id = body.parent_id or None
    if body.aliases is not None:
        c.aliases = [a.strip().upper() for a in body.aliases if a.strip()]
    db.commit()
    return {"id": c.id}


@router.post("/departments")
def create_department(body: DepartmentBody, db: Session = Depends(get_db), _: models.User = Depends(MANAGE)):
    name = _clean(body.name)
    if not name or not body.site_id or not db.get(models.Site, body.site_id):
        raise HTTPException(status_code=400, detail="Site and name are required")
    if db.query(models.Department.id).filter(models.Department.site_id == body.site_id, models.Department.name == name).first():
        raise HTTPException(status_code=400, detail="This department already exists in the site")
    d = models.Department(site_id=body.site_id, name=name, name_ar=_clean(body.name_ar),
                          default_location_id=body.default_location_id, head_user_id=body.head_user_id)
    db.add(d)
    db.commit()
    return {"id": d.id}


@router.patch("/departments/{department_id}")
def update_department(department_id: int, body: DepartmentBody, db: Session = Depends(get_db), _: models.User = Depends(MANAGE)):
    d = db.get(models.Department, department_id)
    if not d:
        raise HTTPException(status_code=404, detail="Department not found")
    sent = body.model_dump(exclude_unset=True)
    if "name" in sent:
        name = _clean(body.name)
        if not name:
            raise HTTPException(status_code=400, detail="Name is required")
        if db.query(models.Department.id).filter(models.Department.site_id == d.site_id, models.Department.name == name,
                                                 models.Department.id != d.id).first():
            raise HTTPException(status_code=400, detail="This department already exists in the site")
        d.name = name
    if "name_ar" in sent:
        d.name_ar = _clean(body.name_ar)
    if "default_location_id" in sent:
        d.default_location_id = body.default_location_id
    if "head_user_id" in sent:
        d.head_user_id = body.head_user_id
    db.commit()
    return {"id": d.id}
