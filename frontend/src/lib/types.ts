// Shapes returned by the API (mirror backend/app/schemas.py)

export interface UserRef {
  id: number
  name: string
  email: string
  role?: string
  location?: string | null
  employee_no?: string | null
  title?: string | null
  location_id?: number | null
  company_id?: number | null
  department_id?: number | null
  manager_id?: number | null
  is_active?: boolean
  can_login?: boolean
}

export interface AppUser extends UserRef {
  role: string
  last_login: string | null
  created_at: string | null
  must_change_password?: boolean
}

export interface Ticket {
  id: number
  title: string
  description: string
  status: string
  assigned_to: string
  priority: string
  resolution_notes: string | null
  creator_id: number
  closed_by: number | null
  created_at: string
  updated_at: string | null
  creator: UserRef | null
  closer: UserRef | null
  approval_required: boolean
  approval_requested_from_id: number | null
  approval_status: string | null
  approval_resolved_at?: string | null
  approver: UserRef | null
  approval_resolver: UserRef | null
  phone_number: string | null
  employee_number: string | null
  ext_num: string | null
}

export interface Device {
  id: number
  site: string | null
  location: string | null
  device_name: string | null
  brand: string | null
  model: string | null
  serial_number: string | null
  has_laptop: boolean
  has_pc: boolean
  lp_os: string | null
  pc_os: string | null
  screen_count: number
  ext_num: string | null
  employee_num: string | null
  ip_address: string | null
  cleared: boolean
  cleared_at: string | null
  clearance_notes: string | null
  created_at: string | null
  photo_count: number
  assigned_user: UserRef | null
  location_id?: number | null
  notes?: string | null
  type?: string | null
}

export interface Photo {
  id: number
  filename: string | null
  thumb_data: string | null
  photo_data?: string | null
  created_at: string | null
}

export interface Site { id: number; name: string; code?: string | null }

export interface Options { sites: string[]; locations: string[]; brands: string[]; os: string[] }

export interface Stats {
  total_devices: number
  total_users: number
  closed_tickets: number
  active_sessions: number
  laptops: number
  desktops: number
}

export interface InfoLog {
  id: number
  user_id: number
  changed_by_id: number | null
  field_name: string
  old_value: string | null
  new_value: string | null
  is_first_login: boolean
  created_at: string | null
  user: UserRef | null
  changed_by: UserRef | null
}
