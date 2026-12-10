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
    role: Optional[str] = None
    name: Optional[str] = None
    title: Optional[str] = None
    employee_no: Optional[str] = None
    location_id: Optional[int] = None
    company_id: Optional[int] = None
    department_id: Optional[int] = None
    manager_id: Optional[int] = None
    is_active: Optional[bool] = None
    # Send true to clear the matching field (None means "leave unchanged")
    clear_fields: List[str] = []


class UserResponse(UserBase):
    id: int
    created_at: Optional[datetime] = None
    last_login: Optional[datetime] = None
    must_change_password: bool = True
    employee_no: Optional[str] = None
    title: Optional[str] = None
    location_id: Optional[int] = None
    company_id: Optional[int] = None
    department_id: Optional[int] = None
    manager_id: Optional[int] = None
    is_active: bool = True
    is_shared_account: bool = False
    can_login: bool = True

    class Config:
        from_attributes = True


class MeResponse(UserResponse):
    permissions: List[str] = []
    groups: List[str] = []


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class AdminSetPasswordRequest(BaseModel):
    new_password: str
    force_change: bool = False


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    ext_num: Optional[str] = None
    employee_num: Optional[str] = None
    ip_address: Optional[str] = None
    is_first_login: bool = False


class UserInfoLogResponse(BaseModel):
    id: int
    user_id: int
    changed_by_id: Optional[int] = None
    field_name: str
    old_value: Optional[str] = None
    new_value: Optional[str] = None
    is_first_login: bool = False
    created_at: Optional[datetime] = None
    user: Optional[UserResponse] = None
    changed_by: Optional[UserResponse] = None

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
    photo_count: int = 0
    location_id: Optional[int] = None
    notes: Optional[str] = None
    type: Optional[str] = None

    class Config:
        from_attributes = True


class SiteResponse(BaseModel):
    id: int
    name: str
    code: Optional[str] = None
    class Config:
        from_attributes = True


class DeviceCreate(BaseModel):
    employee_name: str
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


class DeviceUpdate(BaseModel):
    location_id: Optional[int] = None
    notes: Optional[str] = None
    type: Optional[str] = None
    site: Optional[str] = None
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
    approval_required: bool = False
    approval_requested_from_id: Optional[int] = None
    phone_number: Optional[str] = None
    employee_number: Optional[str] = None
    ext_num: Optional[str] = None


class TicketUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    assigned_to: Optional[str] = None
    priority: Optional[str] = None
    resolution_notes: Optional[str] = None
    approval_required: Optional[bool] = None
    approval_requested_from_id: Optional[int] = None
    phone_number: Optional[str] = None
    employee_number: Optional[str] = None
    ext_num: Optional[str] = None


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
    approval_required: bool = False
    approval_requested_from_id: Optional[int] = None
    approval_status: Optional[str] = None
    approval_resolved_by_id: Optional[int] = None
    approval_resolved_at: Optional[datetime] = None
    approver: Optional[UserResponse] = None
    approval_resolver: Optional[UserResponse] = None
    phone_number: Optional[str] = None
    employee_number: Optional[str] = None
    ext_num: Optional[str] = None

    class Config:
        from_attributes = True


class TicketApprovalAction(BaseModel):
    action: str             # 'approve' or 'reject'
    reason: Optional[str] = None  # rejection reason


class DevicePhotoResponse(BaseModel):
    """List/upload responses carry only the small thumbnail; the full file
    comes from GET .../photos/{id} (photo_data is filled in only there)."""
    id: int
    device_id: int
    filename: Optional[str] = None
    thumb_data: Optional[str] = None
    photo_data: Optional[str] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class TicketPhotoResponse(BaseModel):
    id: int
    ticket_id: int
    filename: Optional[str] = None
    thumb_data: Optional[str] = None
    photo_data: Optional[str] = None
    created_at: Optional[datetime] = None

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
