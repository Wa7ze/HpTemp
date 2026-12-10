from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, DateTime, Text, JSON, LargeBinary, UniqueConstraint
from sqlalchemy.orm import relationship, deferred
from sqlalchemy.ext.hybrid import hybrid_property
from sqlalchemy.sql import func
from .database import Base
from . import crypto


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)

    # Stored encrypted in DB; plaintext accessed via hybrid_property below
    _name  = Column("name",  String, nullable=False)
    _email = Column("email", String, nullable=False)

    # HMAC hashes — searchable, deterministic, but not reversible without the key
    name_hash  = Column(String, index=True,  nullable=True)
    email_hash = Column(String, unique=True, index=True, nullable=True)

    role     = Column(String, default="Employee", index=True)
    location = Column(String)
    hashed_password = Column(String, nullable=False)
    must_change_password = Column(Boolean, default=True, nullable=False, server_default='true')
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    last_login  = Column(DateTime(timezone=True), nullable=True)

    # ── Company structure (all nullable: Admin/test accounts have no location) ──
    location_id   = Column(Integer, ForeignKey("locations.id"), nullable=True, index=True)
    company_id    = Column(Integer, ForeignKey("companies.id"), nullable=True, index=True)
    department_id = Column(Integer, ForeignKey("departments.id"), nullable=True, index=True)
    manager_id    = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    employee_no   = Column(String, nullable=True, unique=True)
    title         = Column(String, nullable=True)
    is_shared_account = Column(Boolean, default=False, nullable=False, server_default="false")
    is_active     = Column(Boolean, default=True, nullable=False, server_default="true")
    department_candidates = Column(JSON, nullable=True)
    import_key    = Column(String, nullable=True, unique=True)
    # Other spellings of the name (e.g. "Ahmed Reda"), encrypted like the name itself
    _aliases      = Column("aliases", Text, nullable=True)

    location_ref   = relationship("Location", foreign_keys=[location_id])
    company_ref    = relationship("Company", foreign_keys=[company_id])
    department_ref = relationship("Department", foreign_keys=[department_id])
    manager        = relationship("User", remote_side=[id], foreign_keys=[manager_id])

    devices         = relationship("Device", back_populates="assigned_user", foreign_keys="Device.assigned_user_id")
    tickets_created = relationship("Ticket", back_populates="creator",       foreign_keys="Ticket.creator_id")

    # ── Transparent encrypt/decrypt on name ──────────────────────────────────
    @hybrid_property
    def name(self) -> str:
        return crypto.safe_decrypt(self._name)

    @name.setter
    def name(self, value: str) -> None:
        if value:
            self._name     = crypto.encrypt(value)
            self.name_hash = crypto.lookup_hash(value)
        else:
            self._name     = value
            self.name_hash = None

    # ── Transparent encrypt/decrypt on email ─────────────────────────────────
    @hybrid_property
    def email(self) -> str:
        return crypto.safe_decrypt(self._email)

    @email.setter
    def email(self, value: str) -> None:
        if value:
            self._email     = crypto.encrypt(value)
            self.email_hash = crypto.lookup_hash(value)
        else:
            self._email     = value
            self.email_hash = None

    @property
    def aliases(self) -> list[str]:
        import json
        raw = crypto.safe_decrypt(self._aliases)
        try:
            return json.loads(raw) if raw else []
        except ValueError:
            return []

    @aliases.setter
    def aliases(self, values: list[str]) -> None:
        import json
        self._aliases = crypto.encrypt(json.dumps(values)) if values else None

    @property
    def can_login(self) -> bool:
        """Accounts created by imports get an unusable password ("!" prefix)
        until an admin sets one."""
        return bool(self.is_active) and not (self.hashed_password or "").startswith("!")


class Device(Base):
    __tablename__ = "devices"

    id = Column(Integer, primary_key=True, index=True)
    assigned_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)

    site     = Column(String, index=True)
    location = Column(String)

    device_name   = Column(String)
    brand         = Column(String)
    model         = Column(String)
    serial_number = Column(String)

    has_laptop = Column(Boolean, default=False)
    has_pc     = Column(Boolean, default=False)

    lp_os = Column(String)
    pc_os = Column(String)

    screen_count = Column(Integer, default=0)

    cleared          = Column(Boolean, default=False, index=True)
    cleared_at       = Column(DateTime(timezone=True), nullable=True, index=True)
    cleared_by_id    = Column(Integer, ForeignKey("users.id"), nullable=True)
    clearance_notes  = Column(String, nullable=True)

    ext_num      = Column(String)
    employee_num = Column(String)
    ip_address   = Column(String)

    type            = Column(String)
    windows_version = Column(String)
    has_monitor     = Column(Boolean, default=False)
    pc_name         = Column(String)

    location_id = Column(Integer, ForeignKey("locations.id"), nullable=True, index=True)
    notes       = Column(Text, nullable=True)
    import_key  = Column(String, nullable=True, unique=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    assigned_user = relationship("User", back_populates="devices",  foreign_keys=[assigned_user_id])
    cleared_by    = relationship("User", foreign_keys=[cleared_by_id])
    location_ref  = relationship("Location", foreign_keys=[location_id])


class Ticket(Base):
    __tablename__ = "tickets"

    id          = Column(Integer, primary_key=True, index=True)
    creator_id  = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    title       = Column(String, nullable=False)
    description = Column(Text)
    status      = Column(String, default="Open", index=True)
    assigned_to = Column(String, default="IT Support")
    priority    = Column(String, default="Normal")
    closed_by   = Column(Integer, ForeignKey("users.id"), nullable=True)
    resolution_notes = Column(Text)
    created_at  = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at  = Column(DateTime(timezone=True), onupdate=func.now())

    approval_required          = Column(Boolean, default=False)
    approval_requested_from_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    approval_status            = Column(String, nullable=True, index=True)
    approval_resolved_by_id    = Column(Integer, ForeignKey("users.id"), nullable=True)
    approval_resolved_at       = Column(DateTime(timezone=True), nullable=True)

    phone_number    = Column(String, nullable=True)
    employee_number = Column(String, nullable=True)
    ext_num         = Column(String, nullable=True)

    creator           = relationship("User", back_populates="tickets_created", foreign_keys=[creator_id])
    closer            = relationship("User", foreign_keys=[closed_by])
    approver          = relationship("User", foreign_keys=[approval_requested_from_id])
    approval_resolver = relationship("User", foreign_keys=[approval_resolved_by_id])


class DevicePhoto(Base):
    __tablename__ = "device_photos"
    id         = Column(Integer, primary_key=True, index=True)
    device_id  = Column(Integer, ForeignKey("devices.id"), nullable=False, index=True)
    filename   = Column(String)
    # Deferred: list queries never pull the (large) full image unless asked
    photo_data = deferred(Column(Text))
    thumb_data = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class TicketPhoto(Base):
    __tablename__ = "ticket_photos"
    id         = Column(Integer, primary_key=True, index=True)
    ticket_id  = Column(Integer, ForeignKey("tickets.id"), nullable=False, index=True)
    filename   = Column(String)
    photo_data = deferred(Column(Text))
    thumb_data = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Site(Base):
    __tablename__ = "sites"
    id   = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False, unique=True)
    code = Column(String, nullable=True, unique=True)   # HO / SC / FAC: stable even if renamed


class UserInfoLog(Base):
    __tablename__ = "user_info_logs"
    id             = Column(Integer, primary_key=True, index=True)
    user_id        = Column(Integer, ForeignKey("users.id"), nullable=False)
    changed_by_id  = Column(Integer, ForeignKey("users.id"), nullable=True)
    field_name     = Column(String, nullable=False)
    old_value      = Column(String, nullable=True)
    new_value      = Column(String, nullable=True)
    is_first_login = Column(Boolean, default=False)
    created_at     = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    user       = relationship("User", foreign_keys=[user_id])
    changed_by = relationship("User", foreign_keys=[changed_by_id])


# ── Company structure ────────────────────────────────────────────────────────

class Location(Base):
    __tablename__ = "locations"
    __table_args__ = (UniqueConstraint("site_id", "name", name="uq_locations_site_name"),)
    id      = Column(Integer, primary_key=True)
    site_id = Column(Integer, ForeignKey("sites.id"), nullable=False, index=True)
    name    = Column(String, nullable=False)
    city    = Column(String, nullable=True)
    legacy_names = Column(JSON, nullable=True)   # old free-text values, e.g. ["HO-6TH"]

    site = relationship("Site")


class Company(Base):
    __tablename__ = "companies"
    id        = Column(Integer, primary_key=True)
    code      = Column(String, nullable=False, unique=True)
    name      = Column(String, nullable=False)
    parent_id = Column(Integer, ForeignKey("companies.id"), nullable=True)
    aliases   = Column(JSON, nullable=True)


class Department(Base):
    __tablename__ = "departments"
    __table_args__ = (UniqueConstraint("site_id", "name", name="uq_departments_site_name"),)
    id      = Column(Integer, primary_key=True)
    site_id = Column(Integer, ForeignKey("sites.id"), nullable=False, index=True)
    name    = Column(String, nullable=False)
    name_ar = Column(String, nullable=True)
    default_location_id = Column(Integer, ForeignKey("locations.id"), nullable=True)
    head_user_id        = Column(Integer, ForeignKey("users.id"), nullable=True)

    site = relationship("Site")


class DeviceHistory(Base):
    __tablename__ = "device_history"
    id               = Column(Integer, primary_key=True)
    device_id        = Column(Integer, ForeignKey("devices.id"), nullable=False, index=True)
    from_user_id     = Column(Integer, ForeignKey("users.id"), nullable=True)
    to_user_id       = Column(Integer, ForeignKey("users.id"), nullable=True)
    from_location_id = Column(Integer, ForeignKey("locations.id"), nullable=True)
    to_location_id   = Column(Integer, ForeignKey("locations.id"), nullable=True)
    changed_by_id    = Column(Integer, ForeignKey("users.id"), nullable=True)
    source           = Column(String, nullable=True)   # structure_import / docx_import / excel_import / data_issue / manual
    source_file_id   = Column(Integer, ForeignKey("import_files.id"), nullable=True, index=True)
    note             = Column(Text, nullable=True)
    details          = Column(JSON, nullable=True)
    created_at       = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class DataIssue(Base):
    __tablename__ = "data_issues"
    id          = Column(Integer, primary_key=True)
    kind        = Column(String, nullable=False, index=True)
    status      = Column(String, nullable=False, default="open", server_default="open", index=True)
    device_id   = Column(Integer, ForeignKey("devices.id"), nullable=True, index=True)
    user_id     = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    related_id  = Column(Integer, nullable=True)
    source_file_id = Column(Integer, ForeignKey("import_files.id"), nullable=True)
    details     = Column(JSON, nullable=True)
    fingerprint = Column(String, nullable=False, unique=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    resolved_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    resolution  = Column(Text, nullable=True)


# ── Users & Access ───────────────────────────────────────────────────────────

class AccessGroup(Base):
    __tablename__ = "access_groups"
    id          = Column(Integer, primary_key=True)
    name        = Column(String, nullable=False, unique=True)
    description = Column(String, nullable=True)
    is_system   = Column(Boolean, default=False, nullable=False, server_default="false")
    legacy_role = Column(String, nullable=True)   # role label kept in users.role for this group
    created_at  = Column(DateTime(timezone=True), server_default=func.now())


class GroupPermission(Base):
    __tablename__ = "group_permissions"
    group_id   = Column(Integer, ForeignKey("access_groups.id", ondelete="CASCADE"), primary_key=True)
    permission = Column(String, primary_key=True)


class UserGroup(Base):
    __tablename__ = "user_groups"
    user_id  = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    group_id = Column(Integer, ForeignKey("access_groups.id", ondelete="CASCADE"), primary_key=True, index=True)


class UserPermission(Base):
    """Extra individual grants on top of a user's groups."""
    __tablename__ = "user_permissions"
    user_id    = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    permission = Column(String, primary_key=True)


class AccessAudit(Base):
    __tablename__ = "access_audit"
    id             = Column(Integer, primary_key=True)
    actor_id       = Column(Integer, ForeignKey("users.id"), nullable=True)
    target_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    group_id       = Column(Integer, nullable=True, index=True)
    action         = Column(String, nullable=False)
    before         = Column(JSON, nullable=True)
    after          = Column(JSON, nullable=True)
    created_at     = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    actor = relationship("User", foreign_keys=[actor_id])


# ── Imports (Excel + Word handover forms) ────────────────────────────────────

class ImportBatch(Base):
    __tablename__ = "import_batches"
    id            = Column(Integer, primary_key=True)
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at    = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    status        = Column(String, nullable=False, default="preview")   # preview / confirmed / discarded
    confirmed_at  = Column(DateTime(timezone=True), nullable=True)
    summary       = Column(JSON, nullable=True)

    created_by = relationship("User", foreign_keys=[created_by_id])
    files      = relationship("ImportFile", back_populates="batch", order_by="ImportFile.id")


class ImportFile(Base):
    __tablename__ = "import_files"
    id        = Column(Integer, primary_key=True)
    batch_id  = Column(Integer, ForeignKey("import_batches.id"), nullable=False, index=True)
    filename  = Column(String, nullable=False)
    kind      = Column(String, nullable=False)   # docx / xlsx
    sha256    = Column(String, nullable=False, index=True)
    size      = Column(Integer, nullable=False)
    content   = deferred(Column(LargeBinary, nullable=True))
    parsed    = Column(JSON, nullable=True)     # list of extracted records
    decisions = Column(JSON, nullable=True)     # admin edits / choices
    plan      = Column(JSON, nullable=True)     # last plan shown to the admin
    status    = Column(String, nullable=False, default="preview")  # preview / imported / skipped / failed
    error     = Column(Text, nullable=True)
    changes   = Column(JSON, nullable=True)     # what the confirm actually changed
    imported_at = Column(DateTime(timezone=True), nullable=True)

    batch = relationship("ImportBatch", back_populates="files")
