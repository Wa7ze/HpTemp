from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, DateTime, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from .database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    role = Column(String, default="Employee")
    location = Column(String)
    hashed_password = Column(String, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    last_login = Column(DateTime(timezone=True), nullable=True)

    devices = relationship("Device", back_populates="assigned_user", foreign_keys="Device.assigned_user_id")
    tickets_created = relationship("Ticket", back_populates="creator", foreign_keys="Ticket.creator_id")


class Device(Base):
    __tablename__ = "devices"

    id = Column(Integer, primary_key=True, index=True)
    assigned_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    # Site (from which Excel sheet the record came: "Head Office", "Factory", "Service Center")
    site = Column(String)

    # Location (sub-department within the site, e.g. "H-VAC", "ADMIN")
    location = Column(String)

    # Device identifiers
    device_name = Column(String)        # "Computer Name" column in Excel
    brand = Column(String)
    model = Column(String)
    serial_number = Column(String)

    # Device types (from LP / PC columns — 1 means employee has that device)
    has_laptop = Column(Boolean, default=False)
    has_pc = Column(Boolean, default=False)

    # Operating systems
    lp_os = Column(String)              # LP-OS column
    pc_os = Column(String)              # PC-OS column

    # Screens (Screen column: 1 = one monitor, 2 = two monitors, etc.)
    screen_count = Column(Integer, default=0)

    # Clearance (soft-delete)
    cleared = Column(Boolean, default=False)
    cleared_at = Column(DateTime(timezone=True), nullable=True)
    cleared_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    clearance_notes = Column(String, nullable=True)

    # Extra info columns
    ext_num = Column(String)          # Extension number
    employee_num = Column(String)     # Employee / payroll number
    ip_address = Column(String)       # Assigned IP address

    # Legacy columns kept for backward compat
    type = Column(String)
    windows_version = Column(String)
    has_monitor = Column(Boolean, default=False)
    pc_name = Column(String)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    assigned_user = relationship("User", back_populates="devices", foreign_keys=[assigned_user_id])
    cleared_by = relationship("User", foreign_keys=[cleared_by_id])


class Ticket(Base):
    __tablename__ = "tickets"

    id = Column(Integer, primary_key=True, index=True)
    creator_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(Text)
    status = Column(String, default="Open")
    assigned_to = Column(String, default="IT Support")
    priority = Column(String, default="Normal")   # "Normal" | "Urgent"
    closed_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    resolution_notes = Column(Text)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    creator = relationship("User", back_populates="tickets_created", foreign_keys=[creator_id])
    closer  = relationship("User", foreign_keys=[closed_by])
