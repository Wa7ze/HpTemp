from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime


class Token(BaseModel):
    access_token: str
    token_type: str
    user: dict


class LoginRequest(BaseModel):
    email: str
    password: str


class UserBase(BaseModel):
    name: str
    email: str
    role: str = "Employee"
    location: Optional[str] = None


class UserCreate(UserBase):
    password: str


class UserUpdate(BaseModel):
    email: Optional[str] = None


class UserResponse(UserBase):
    id: int
    created_at: Optional[datetime] = None
    last_login: Optional[datetime] = None

    class Config:
        from_attributes = True


# ── Device ──────────────────────────────────────────────────────────────────

class DeviceResponse(BaseModel):
    id: int
    assigned_user_id: Optional[int] = None
    assigned_user: Optional[UserResponse] = None
    site: Optional[str] = None
    location: Optional[str] = None
    device_name: Optional[str] = None
    brand: Optional[str] = None
    model: Optional[str] = None
    serial_number: Optional[str] = None
    has_laptop: bool = False
    has_pc: bool = False
    lp_os: Optional[str] = None
    pc_os: Optional[str] = None
    screen_count: int = 0
    ext_num: Optional[str] = None
    employee_num: Optional[str] = None
    ip_address: Optional[str] = None
    cleared: bool = False
    cleared_at: Optional[datetime] = None
    clearance_notes: Optional[str] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class DeviceCreate(BaseModel):
    employee_name: str
    location: Optional[str] = None
    device_name: Optional[str] = None
    brand: Optional[str] = None
    model: Optional[str] = None
    serial_number: Optional[str] = None
    has_laptop: bool = False
    has_pc: bool = False
    lp_os: Optional[str] = None
    pc_os: Optional[str] = None
    screen_count: int = 0
    ext_num: Optional[str] = None
    employee_num: Optional[str] = None
    ip_address: Optional[str] = None


class DeviceUpdate(BaseModel):
    location: Optional[str] = None
    device_name: Optional[str] = None
    brand: Optional[str] = None
    model: Optional[str] = None
    serial_number: Optional[str] = None
    has_laptop: Optional[bool] = None
    has_pc: Optional[bool] = None
    lp_os: Optional[str] = None
    pc_os: Optional[str] = None
    screen_count: Optional[int] = None
    ext_num: Optional[str] = None
    employee_num: Optional[str] = None
    ip_address: Optional[str] = None


class DeviceClear(BaseModel):
    clearance_notes: Optional[str] = None


# ── Ticket ───────────────────────────────────────────────────────────────────

class TicketCreate(BaseModel):
    title: str
    description: str
    department: Optional[str] = None   # manual override; None = auto-route by keyword
    priority: Optional[str] = None     # only honoured for EDITOR_ROLES


class TicketUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    assigned_to: Optional[str] = None
    priority: Optional[str] = None
    resolution_notes: Optional[str] = None


class TicketClose(BaseModel):
    resolution_notes: str


class TicketResponse(BaseModel):
    id: int
    title: str
    description: str
    status: str
    assigned_to: str
    priority: str = "Normal"
    resolution_notes: Optional[str] = None
    creator_id: int
    closed_by: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    creator: Optional[UserResponse] = None
    closer:  Optional[UserResponse] = None

    class Config:
        from_attributes = True


# ── Misc ─────────────────────────────────────────────────────────────────────

class UploadResult(BaseModel):
    users_created: int
    devices_updated: int
    errors: List[str]
    columns_found: List[str] = []


class StatsResponse(BaseModel):
    total_devices: int
    total_users: int
    closed_tickets: int
    active_sessions: int
    laptops: int
    desktops: int
