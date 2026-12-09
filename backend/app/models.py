from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, DateTime, Text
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

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    assigned_user = relationship("User", back_populates="devices",  foreign_keys=[assigned_user_id])
    cleared_by    = relationship("User", foreign_keys=[cleared_by_id])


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
