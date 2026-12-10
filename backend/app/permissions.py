"""Users & Access: permission catalog, effective permissions and the
`require(...)` dependency used by every protected endpoint.

Effective permissions = union of the user's groups' permissions and their
extra individual grants. There are no DENY overrides.
"""
from __future__ import annotations

from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session

from . import models, cache
from .database import get_db

# module -> [(permission, english label, arabic label)]
CATALOG: list[tuple[str, list[tuple[str, str, str]]]] = [
    ("Dashboard", [
        ("dashboard.view", "View the dashboard", "عرض لوحة المعلومات"),
    ]),
    ("Tickets", [
        ("tickets.view_all", "See all tickets (not only their own)", "عرض كل التذاكر"),
        ("tickets.close", "Close tickets", "إغلاق التذاكر"),
        ("tickets.edit", "Edit tickets, set priority, request approval, analysis", "تعديل التذاكر وطلب الموافقة"),
        ("tickets.attachments_all", "View photos on other people's tickets", "عرض صور تذاكر الآخرين"),
        ("tickets.attachments_delete", "Delete ticket photos", "حذف صور التذاكر"),
    ]),
    ("Inventory", [
        ("inventory.view", "View inventory, clearances and device photos", "عرض المخزون"),
        ("inventory.edit", "Add and edit devices, upload photos", "إضافة وتعديل الأجهزة"),
        ("inventory.clear", "Clear and restore devices", "إخلاء واستعادة الأجهزة"),
        ("inventory.import", "Import Excel sheets and Word handover forms", "استيراد ملفات Excel ونماذج التسليم"),
        ("inventory.data_issues", "View and resolve data issues", "عرض ومعالجة مشاكل البيانات"),
    ]),
    ("Structure", [
        ("structure.manage", "Manage sites, locations, companies, departments", "إدارة الهيكل التنظيمي"),
    ]),
    ("Users", [
        ("users.view", "View the user list", "عرض المستخدمين"),
        ("users.create", "Create users", "إنشاء مستخدمين"),
        ("users.edit", "Edit users", "تعديل المستخدمين"),
        ("users.delete", "Delete users", "حذف المستخدمين"),
        ("users.set_password", "Set user passwords", "تعيين كلمات المرور"),
        ("sessions.view", "View active sessions", "عرض الجلسات"),
        ("info_updates.view", "View profile update log", "عرض سجل تحديث البيانات"),
        ("info_updates.revert", "Revert profile updates", "التراجع عن تحديثات البيانات"),
    ]),
    ("Access", [
        ("access.manage", "Manage groups, permissions and roles", "إدارة الصلاحيات والمجموعات"),
    ]),
]
ALL_PERMISSIONS: list[str] = [p for _, items in CATALOG for p, _, _ in items]

_TICKET_STAFF = ["dashboard.view", "tickets.view_all", "tickets.close"]
_INVENTORY = ["inventory.view", "inventory.edit", "inventory.clear"]
_USERS_BASIC = ["users.view", "users.create", "users.edit", "users.delete"]

# Seeded groups reproduce exactly what each legacy role could do.
# name -> (legacy role, description, permissions, is_system)
SEED_GROUPS: dict[str, tuple[str, str, list[str], bool]] = {
    "Administrators": ("Admin", "Full access", ALL_PERMISSIONS, True),
    "IT Support": ("IT Support", "IT helpdesk staff",
                   _TICKET_STAFF + ["tickets.edit", "tickets.attachments_all"] + _INVENTORY + _USERS_BASIC
                   + ["sessions.view", "info_updates.view", "info_updates.revert"], False),
    "Network": ("Network", "Network team", _TICKET_STAFF + _INVENTORY + _USERS_BASIC, False),
    "ERP": ("ERP", "ERP team", list(_TICKET_STAFF), False),
    "Odoo": ("Odoo", "Odoo team", list(_TICKET_STAFF), False),
}
# Priority when choosing the legacy users.role label from a user's groups
ROLE_PRIORITY = ["Admin", "IT Support", "Network", "ERP", "Odoo"]


def seed_groups(db: Session) -> bool:
    """Create the seeded groups and put every user in the group matching their
    current role. Runs only once (when no groups exist yet), so later admin
    edits are never overwritten."""
    if db.query(models.AccessGroup.id).first():
        return False
    groups = {}
    for name, (role, desc, perms, system) in SEED_GROUPS.items():
        g = models.AccessGroup(name=name, description=desc, is_system=system, legacy_role=role)
        db.add(g)
        db.flush()
        for p in perms:
            db.add(models.GroupPermission(group_id=g.id, permission=p))
        groups[role] = g
    for uid, role in db.query(models.User.id, models.User.role).all():
        if role in groups:
            db.add(models.UserGroup(user_id=uid, group_id=groups[role].id))
    db.commit()
    return True


def effective_permissions(db: Session, user_id: int) -> dict[str, list[str]]:
    """{permission: [sources]} where a source is a group name or "extra"."""
    def load():
        out: dict[str, list[str]] = {}
        rows = (db.query(models.GroupPermission.permission, models.AccessGroup.name)
                  .join(models.AccessGroup, models.AccessGroup.id == models.GroupPermission.group_id)
                  .join(models.UserGroup, models.UserGroup.group_id == models.AccessGroup.id)
                  .filter(models.UserGroup.user_id == user_id).all())
        for perm, gname in rows:
            out.setdefault(perm, []).append(gname)
        for (perm,) in db.query(models.UserPermission.permission).filter(models.UserPermission.user_id == user_id):
            out.setdefault(perm, []).append("extra")
        return out
    return cache.get_or_set(f"perms:{user_id}", 30, load)


def permission_set(db: Session, user: models.User) -> set[str]:
    return set(effective_permissions(db, user.id))


def has(db: Session, user: models.User, perm: str) -> bool:
    return perm in effective_permissions(db, user.id)


def require(*perms: str, any_of: bool = False):
    """FastAPI dependency: the current user must hold every permission
    (or, with any_of=True, at least one)."""
    from .routers.auth import get_current_user_dep

    def dep(current_user: models.User = Depends(get_current_user_dep), db: Session = Depends(get_db)):
        mine = permission_set(db, current_user)
        ok = any(p in mine for p in perms) if any_of else all(p in mine for p in perms)
        if not ok:
            raise HTTPException(status_code=403, detail="You don't have permission to do this")
        return current_user
    return dep


def legacy_role_for(db: Session, user_id: int) -> str:
    roles = {r for (r,) in db.query(models.AccessGroup.legacy_role)
                              .join(models.UserGroup, models.UserGroup.group_id == models.AccessGroup.id)
                              .filter(models.UserGroup.user_id == user_id) if r}
    return next((r for r in ROLE_PRIORITY if r in roles), "Employee")


def holders(db: Session, perm: str) -> set[int]:
    """Active users who currently hold `perm` (bypasses the cache)."""
    via_group = {uid for (uid,) in db.query(models.UserGroup.user_id)
                 .join(models.GroupPermission, models.GroupPermission.group_id == models.UserGroup.group_id)
                 .filter(models.GroupPermission.permission == perm)}
    extra = {uid for (uid,) in db.query(models.UserPermission.user_id).filter(models.UserPermission.permission == perm)}
    ids = via_group | extra
    if not ids:
        return set()
    active = {uid for (uid,) in db.query(models.User.id).filter(models.User.id.in_(ids), models.User.is_active == True)}
    return active
