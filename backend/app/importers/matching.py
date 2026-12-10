"""Matching people from imports to existing users.

Order: employee_no, then exact normalized name, then a stored alias
(e.g. "Ahmed Reda" = Ahmed Raza Hashmi). Anything else is never matched
automatically: close spellings are only offered as suggestions.
Names are encrypted, so everything is decrypted once into memory.
"""
from __future__ import annotations

from dataclasses import dataclass
from sqlalchemy.orm import Session

from .. import models
from . import normalize as N

SUGGEST_MIN = 0.85


@dataclass
class Person:
    id: int
    name: str
    employee_no: str | None
    is_active: bool
    location_id: int | None
    aliases: list[str]


class People:
    def __init__(self, db: Session):
        self.by_id: dict[int, Person] = {}
        self.by_emp: dict[str, int] = {}
        self.by_key: dict[str, list[int]] = {}
        self.by_alias: dict[str, list[int]] = {}
        for u in db.query(models.User).all():
            self.add(Person(u.id, u.name or "", u.employee_no, bool(u.is_active), u.location_id, u.aliases))

    def add(self, p: Person) -> None:
        self.by_id[p.id] = p
        if p.employee_no:
            self.by_emp[p.employee_no.upper()] = p.id
        self.by_key.setdefault(N.name_key(p.name), []).append(p.id)
        for a in p.aliases:
            self.by_alias.setdefault(N.name_key(a), []).append(p.id)

    def name(self, uid: int | None) -> str | None:
        return self.by_id[uid].name if uid in self.by_id else None

    def suggestions(self, name: str, exclude: set[int] = frozenset(), limit: int = 3) -> list[dict]:
        if not name:
            return []
        scored = []
        for p in self.by_id.values():
            if p.id in exclude or not p.name:
                continue
            best, why = N.name_similarity(name, p.name)
            for a in p.aliases:
                s, w = N.name_similarity(name, a)
                if s > best:
                    best, why = s, f"similar to alias '{a}'"
            if best >= SUGGEST_MIN:
                scored.append({"id": p.id, "name": p.name, "score": round(best, 2), "reason": why,
                               "is_active": p.is_active})
        scored.sort(key=lambda x: (-x["score"], x["name"]))
        return scored[:limit]

    def match(self, name: str | None, employee_no: str | None = None) -> dict:
        """{status: matched|review|new, user_id, by, suggestions, name_differs}"""
        out = {"status": "new", "user_id": None, "by": None, "suggestions": [], "name_differs": False}
        if employee_no and employee_no.upper() in self.by_emp:
            uid = self.by_emp[employee_no.upper()]
            p = self.by_id[uid]
            out.update(status="matched", user_id=uid, by="employee_no")
            if name and N.name_key(name) != N.name_key(p.name) and N.name_key(name) not in {N.name_key(a) for a in p.aliases}:
                out["name_differs"] = True
            return out
        key = N.name_key(name)
        if not key:
            return out
        hits = self.by_key.get(key, [])
        if len(hits) == 1:
            out.update(status="matched", user_id=hits[0], by="name")
            return out
        if len(hits) > 1:
            out.update(status="review", suggestions=[
                {"id": i, "name": self.by_id[i].name, "score": 1.0, "reason": "several users have this exact name",
                 "is_active": self.by_id[i].is_active} for i in hits])
            return out
        alias_hits = self.by_alias.get(key, [])
        if len(alias_hits) == 1:
            out.update(status="matched", user_id=alias_hits[0], by="alias")
            return out
        sugg = self.suggestions(name)
        if sugg:
            out.update(status="review", suggestions=sugg)
        return out
