// Hardcoded mock data for the interactive preview on the login page.
// Nothing here touches the backend — see mockAdapter.ts.

export interface DemoUser {
  id: number
  name: string
  email: string
  role: string
  location: string | null
  must_change_password: boolean
  last_login: string | null
  created_at: string | null
}

export interface DemoDevice {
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
  assigned_user_id: number | null
}

export interface DemoTicket {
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
  approval_required: boolean
  approval_requested_from_id: number | null
  approval_status: string | null
  approval_resolved_by_id: number | null
  approval_resolved_at: string | null
  phone_number: string | null
  employee_number: string | null
  ext_num: string | null
}

export interface DemoInfoLog {
  id: number
  user_id: number
  changed_by_id: number | null
  field_name: string
  old_value: string | null
  new_value: string | null
  is_first_login: boolean
  created_at: string | null
}

export interface DemoDb {
  users: DemoUser[]
  devices: DemoDevice[]
  tickets: DemoTicket[]
  infoLogs: DemoInfoLog[]
  sites: { id: number; name: string }[]
  nextId: number
}

// Timestamps are relative to "now" so the preview always looks fresh
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const H = 60
const D = 24 * H

// One login per role — these are the accounts shown in the preview's user picker
export const DEMO_ACCOUNTS: { role: string; userId: number; blurb: string }[] = [
  { role: 'Admin',      userId: 1, blurb: 'Full access to everything' },
  { role: 'IT Support', userId: 2, blurb: 'Inventory, sessions, ticket editing' },
  { role: 'Network',    userId: 3, blurb: 'Inventory + network tickets' },
  { role: 'Odoo',       userId: 4, blurb: 'Dashboard + Odoo tickets' },
  { role: 'ERP',        userId: 5, blurb: 'Dashboard + ERP tickets' },
  { role: 'Employee',   userId: 6, blurb: 'Raise and track own tickets' },
]

export function createDemoDb(): DemoDb {
  const users: DemoUser[] = [
    { id: 1,  name: 'Admin',           email: 'admin@company.com',        role: 'Admin',      location: 'HO-7th',   must_change_password: false, last_login: ago(4),      created_at: ago(400 * D) },
    { id: 2,  name: 'Omar Haddad',     email: 'omar.haddad@company.com',  role: 'IT Support', location: 'HO-7th',   must_change_password: false, last_login: ago(12),     created_at: ago(310 * D) },
    { id: 3,  name: 'Yousef Karim',    email: 'yousef.karim@company.com', role: 'Network',    location: 'HO-6th',   must_change_password: false, last_login: ago(47),     created_at: ago(290 * D) },
    { id: 4,  name: 'Lina Saeed',      email: 'lina.saeed@company.com',   role: 'Odoo',       location: 'HO-2nd',   must_change_password: false, last_login: ago(95),     created_at: ago(250 * D) },
    { id: 5,  name: 'Rami Nasser',     email: 'rami.nasser@company.com',  role: 'ERP',        location: 'Admin',    must_change_password: false, last_login: ago(3 * H),  created_at: ago(220 * D) },
    { id: 6,  name: 'Sara Ahmed',      email: 'sara.ahmed@company.com',   role: 'Employee',   location: 'Showroom', must_change_password: false, last_login: ago(20),     created_at: ago(180 * D) },
    { id: 7,  name: 'Khalid Mansour',  email: 'khalid.m@company.com',     role: 'Employee',   location: 'HO-1st',   must_change_password: false, last_login: ago(35),     created_at: ago(170 * D) },
    { id: 8,  name: 'Nour Hassan',     email: 'nour.hassan@company.com',  role: 'Employee',   location: 'APL',      must_change_password: false, last_login: ago(6 * H),  created_at: ago(160 * D) },
    { id: 9,  name: 'Faisal Al-Amri',  email: 'faisal.amri@company.com',  role: 'Employee',   location: 'H-VAC',    must_change_password: false, last_login: ago(2 * D),  created_at: ago(150 * D) },
    { id: 10, name: 'Huda Salem',      email: 'huda.salem@company.com',   role: 'Employee',   location: 'WH',       must_change_password: false, last_login: ago(80),     created_at: ago(140 * D) },
    { id: 11, name: 'Tariq Zidan',     email: 'tariq.zidan@company.com',  role: 'Employee',   location: 'RYD-SC',   must_change_password: false, last_login: ago(5 * D),  created_at: ago(120 * D) },
    { id: 12, name: 'Mona Fares',      email: 'mona.fares@company.com',   role: 'Employee',   location: 'HO-2nd',   must_change_password: false, last_login: null,        created_at: ago(30 * D) },
  ]

  const dev = (
    id: number, userId: number | null, site: string, location: string, device_name: string,
    brand: string, model: string, kind: 'laptop' | 'pc' | 'both', screens: number,
    ext: string, emp: string, ip: string, createdDaysAgo: number,
  ): DemoDevice => ({
    id, site, location, device_name, brand, model,
    serial_number: `SN-${(id * 7919).toString(36).toUpperCase().padStart(6, '0')}`,
    has_laptop: kind !== 'pc', has_pc: kind !== 'laptop',
    lp_os: kind !== 'pc' ? 'Windows 11 Pro' : null,
    pc_os: kind !== 'laptop' ? (id % 3 === 0 ? 'Windows 10 Pro' : 'Windows 11 Pro') : null,
    screen_count: screens, ext_num: ext, employee_num: emp, ip_address: ip,
    cleared: false, cleared_at: null, clearance_notes: null,
    created_at: ago(createdDaysAgo * D), assigned_user_id: userId,
  })

  const devices: DemoDevice[] = [
    dev(1,  1,  'Head Office', 'HO-7th',   'HO7-ADM-01', 'Dell',   'Latitude 7440',   'laptop', 2, '7001', 'E1001', '10.0.7.11', 400),
    dev(2,  2,  'Head Office', 'HO-7th',   'HO7-ITS-02', 'Lenovo', 'ThinkPad T14',    'both',   2, '7002', 'E1002', '10.0.7.12', 310),
    dev(3,  3,  'Head Office', 'HO-6th',   'HO6-NET-01', 'HP',     'EliteBook 840',   'laptop', 1, '6001', 'E1003', '10.0.6.21', 290),
    dev(4,  4,  'Head Office', 'HO-2nd',   'HO2-ODO-01', 'Dell',   'OptiPlex 7010',   'pc',     2, '2001', 'E1004', '10.0.2.31', 250),
    dev(5,  5,  'Head Office', 'Admin',    'ADM-ERP-01', 'HP',     'ProDesk 400',     'pc',     1, '1101', 'E1005', '10.0.1.41', 220),
    dev(6,  6,  'Showroom',    'Showroom', 'SHR-SAL-01', 'Lenovo', 'IdeaPad 5',       'laptop', 1, '3001', 'E1006', '10.0.3.51', 180),
    dev(7,  7,  'Head Office', 'HO-1st',   'HO1-FIN-01', 'Dell',   'Latitude 5440',   'laptop', 2, '1201', 'E1007', '10.0.1.52', 170),
    dev(8,  8,  'Factory',     'APL',      'APL-PRD-01', 'HP',     'ProDesk 600',     'pc',     1, '4001', 'E1008', '10.0.4.61', 160),
    dev(9,  9,  'Factory',     'H-VAC',    'HVC-ENG-01', 'Dell',   'Precision 3660',  'pc',     3, '4101', 'E1009', '10.0.4.71', 150),
    dev(10, 10, 'Warehouse',   'WH',       'WH-LOG-01',  'Lenovo', 'ThinkCentre M70', 'pc',     1, '5001', 'E1010', '10.0.5.81', 140),
    dev(11, 11, 'Riyadh',      'RYD-SC',   'RYD-SVC-01', 'HP',     'EliteBook 650',   'laptop', 1, '8001', 'E1011', '10.1.0.91', 120),
    dev(12, 12, 'Head Office', 'HO-2nd',   'HO2-HR-03',  'Dell',   'Latitude 3440',   'both',   2, '2003', 'E1012', '10.0.2.33', 30),
    dev(13, null, 'Showroom',  'Showroom', 'SHR-KSK-01', 'HP',     'ProOne 440',      'pc',     1, '3009', '',      '10.0.3.59', 90),
    {
      ...dev(14, null, 'Head Office', 'HO-1st', 'HO1-FIN-04', 'Lenovo', 'ThinkPad E14', 'laptop', 1, '1204', 'E0987', '10.0.1.54', 380),
      cleared: true, cleared_at: ago(9 * D), clearance_notes: 'Employee resigned — laptop returned, wiped and stored in IT room.',
    },
    {
      ...dev(15, null, 'Warehouse', 'WH', 'WH-LOG-03', 'Dell', 'OptiPlex 3000', 'pc', 1, '5003', 'E0950', '10.0.5.83', 420),
      cleared: true, cleared_at: ago(23 * D), clearance_notes: 'End of contract. PC reassigned pending.',
    },
  ]

  const tk = (t: Partial<DemoTicket> & Pick<DemoTicket, 'id' | 'title' | 'description' | 'assigned_to' | 'creator_id' | 'created_at'>): DemoTicket => ({
    status: 'Open', priority: 'Normal', resolution_notes: null, closed_by: null, updated_at: null,
    approval_required: false, approval_requested_from_id: null, approval_status: null,
    approval_resolved_by_id: null, approval_resolved_at: null,
    phone_number: null, employee_number: null, ext_num: null,
    ...t,
  })

  const tickets: DemoTicket[] = [
    tk({ id: 101, title: 'Printer on 1st floor not printing', description: 'The shared printer near finance shows "offline" for everyone since this morning.', assigned_to: 'IT Support', creator_id: 7, created_at: ago(40), priority: 'Urgent', ext_num: '1201', employee_number: 'E1007' }),
    tk({ id: 102, title: 'Wi-Fi keeps disconnecting in showroom', description: 'Internet drops every 10–15 minutes on the showroom wifi, customers are complaining.', assigned_to: 'Network', creator_id: 6, created_at: ago(2 * H), ext_num: '3001', employee_number: 'E1006', phone_number: '0551234567' }),
    tk({ id: 103, title: 'Cannot login to Odoo', description: 'My Odoo account says password expired and the reset link does not arrive.', assigned_to: 'Odoo', creator_id: 6, created_at: ago(5 * H), ext_num: '3001', employee_number: 'E1006' }),
    tk({ id: 104, title: 'Second monitor for new designer', description: 'New hire in H-VAC engineering needs an extra monitor and HDMI cable.', assigned_to: 'IT Support', creator_id: 9, created_at: ago(1 * D), ext_num: '4101', employee_number: 'E1009',
         approval_required: true, approval_requested_from_id: 1, approval_status: 'pending' }),
    tk({ id: 105, title: 'VPN access for remote work', description: 'Requesting VPN access to the network for working from the Riyadh branch.', assigned_to: 'Network', creator_id: 11, created_at: ago(26 * H), ext_num: '8001', employee_number: 'E1011',
         approval_required: true, approval_requested_from_id: 2, approval_status: 'pending' }),
    tk({ id: 106, title: 'ERP purchase order stuck in draft', description: 'PO #4471 cannot be confirmed in the erp system, error on validation.', assigned_to: 'Odoo', creator_id: 10, created_at: ago(2 * D), priority: 'Urgent', ext_num: '5001', employee_number: 'E1010' }),
    tk({ id: 107, title: 'PC very slow at startup', description: 'Takes around 10 minutes to boot, slow when opening Excel too.', assigned_to: 'IT Support', creator_id: 8, created_at: ago(3 * D), ext_num: '4001', employee_number: 'E1008' }),
    tk({ id: 108, title: 'LAN port dead at desk 14', description: 'The network cable port under desk 14 on HO-6th gives no link light.', assigned_to: 'Network', creator_id: 3, created_at: ago(4 * D) }),
    tk({ id: 109, title: 'Keyboard replacement', description: 'Several keys on my keyboard stopped working after a coffee spill.', assigned_to: 'IT Support', creator_id: 6, created_at: ago(6 * D), status: 'Closed', closed_by: 2, updated_at: ago(5 * D), resolution_notes: 'Replaced with a new Logitech keyboard from stock.' }),
    tk({ id: 110, title: 'New Odoo user for sales intern', description: 'Please create an Odoo account for the new sales intern starting Sunday.', assigned_to: 'Odoo', creator_id: 7, created_at: ago(8 * D), status: 'Closed', closed_by: 4, updated_at: ago(7 * D), resolution_notes: 'Account created with Sales / User rights.' }),
    tk({ id: 111, title: 'Access point install in warehouse', description: 'Warehouse loading area has no wifi coverage for the scanners.', assigned_to: 'Network', creator_id: 10, created_at: ago(12 * D), status: 'Closed', closed_by: 3, updated_at: ago(9 * D), resolution_notes: 'Installed Ubiquiti AP near dock 3, coverage confirmed.',
         approval_required: true, approval_requested_from_id: 1, approval_status: 'approved', approval_resolved_by_id: 1, approval_resolved_at: ago(11 * D) }),
    tk({ id: 112, title: 'Request for personal printer', description: 'Would like a dedicated printer at my desk.', assigned_to: 'IT Support', creator_id: 8, created_at: ago(15 * D), status: 'Closed', closed_by: 2, updated_at: ago(14 * D), resolution_notes: 'Shared printer is within 10m, request declined.',
         approval_required: true, approval_requested_from_id: 2, approval_status: 'rejected', approval_resolved_by_id: 2, approval_resolved_at: ago(14 * D) }),
    tk({ id: 113, title: 'Outlook not syncing on laptop', description: 'Emails stuck in outbox since yesterday, account shows disconnected.', assigned_to: 'IT Support', creator_id: 12, created_at: ago(18 * D), status: 'Closed', closed_by: 2, updated_at: ago(17 * D), resolution_notes: 'Re-created Outlook profile.' }),
    tk({ id: 114, title: 'Screen flickering', description: 'Monitor flickers when the laptop is docked.', assigned_to: 'IT Support', creator_id: 6, created_at: ago(22 * D), status: 'Closed', closed_by: 1, updated_at: ago(21 * D), resolution_notes: 'Updated dock firmware and replaced DisplayPort cable.' }),
  ]

  const infoLogs: DemoInfoLog[] = [
    { id: 1, user_id: 12, changed_by_id: 12, field_name: 'name',     old_value: 'mona.fares', new_value: 'Mona Fares',               is_first_login: true,  created_at: ago(30 * D) },
    { id: 2, user_id: 12, changed_by_id: 12, field_name: 'email',    old_value: 'mona.f@company.com', new_value: 'mona.fares@company.com', is_first_login: true, created_at: ago(30 * D) },
    { id: 3, user_id: 6,  changed_by_id: 6,  field_name: 'ext_num',  old_value: '3004', new_value: '3001',                         is_first_login: false, created_at: ago(3 * D) },
    { id: 4, user_id: 7,  changed_by_id: 2,  field_name: 'location', old_value: 'HO-2nd', new_value: 'HO-1st',                     is_first_login: false, created_at: ago(5 * D) },
    { id: 5, user_id: 9,  changed_by_id: 9,  field_name: 'employee_num', old_value: null, new_value: 'E1009',                      is_first_login: true,  created_at: ago(12 * D) },
  ]

  const sites = [
    { id: 1, name: 'Head Office' },
    { id: 2, name: 'Showroom' },
    { id: 3, name: 'Factory' },
    { id: 4, name: 'Warehouse' },
    { id: 5, name: 'Riyadh' },
  ]

  return { users, devices, tickets, infoLogs, sites, nextId: 1000 }
}
