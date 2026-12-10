from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from ..database import get_db
from .. import models, schemas, cache
from .auth import get_current_user_dep
from ..permissions import require

router = APIRouter()


class SiteBody(BaseModel):
    name: str


@router.get("", response_model=list[schemas.SiteResponse])
def list_sites(db: Session = Depends(get_db), _: models.User = Depends(get_current_user_dep)):
    return cache.get_or_set(
        "sites:list", 300,
        lambda: [{"id": s.id, "name": s.name, "code": s.code} for s in db.query(models.Site).order_by(models.Site.id)],
    )


@router.post("", response_model=schemas.SiteResponse)
def create_site(body: SiteBody, db: Session = Depends(get_db), _: models.User = Depends(require("structure.manage"))):
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Site name is required")
    if db.query(models.Site).filter(models.Site.name == name).first():
        raise HTTPException(status_code=400, detail="Site already exists")
    site = models.Site(name=name)
    db.add(site)
    db.commit()
    db.refresh(site)
    return site


@router.patch("/{site_id}", response_model=schemas.SiteResponse)
def rename_site(site_id: int, body: SiteBody, db: Session = Depends(get_db), _: models.User = Depends(require("structure.manage"))):
    site = db.query(models.Site).filter(models.Site.id == site_id).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site not found")
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Site name is required")
    if db.query(models.Site).filter(models.Site.name == name, models.Site.id != site_id).first():
        raise HTTPException(status_code=400, detail="Site name already in use")
    old_name = site.name
    site.name = name
    # Update all devices that reference the old site name
    db.query(models.Device).filter(models.Device.site == old_name).update(
        {"site": name}, synchronize_session=False
    )
    db.commit()
    db.refresh(site)
    return site
