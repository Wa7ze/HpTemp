// In-browser stand-in for the FastAPI backend, used only by the login-page preview.
// When demo mode is on, lib/api.ts routes every request here instead of the network,
// so the real pages render against hardcoded data and can be clicked through freely.
// All changes live in memory and vanish on page reload.

import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { createDemoDb, type DemoDb, type DemoDevice, type DemoTicket, type DemoUser } from './mockData'
import { ALL_PERMISSIONS, ROLE_PERMISSIONS } from '../lib/permissions'

const CLOSER_ROLES     = new Set(['Admin', 'IT Support', 'Network', 'Odoo', 'ERP'])
const EDITOR_ROLES     = new Set(['Admin', 'IT Support'])
const INVENTORY_ROLES  = new Set(['Admin', 'IT Support', 'Network'])
const DEPTS            = ['IT Support', 'Network', 'Odoo']

let db: DemoDb = createDemoDb()
let currentUserId = 1
const devicePhotos: { id: number; device_id: number; filename: string | null; photo_data: string; created_at: string }[] = []
const ticketPhotos: { id: number; ticket_id: number; filename: string | null; photo_data: string; created_at: string }[] = []

export function setDemoUser(id: number) { currentUserId = id }
export function getDemoUser(id: number): DemoUser | undefined { return db.users.find(u => u.id === id) }
export function resetDemoData() {
  db = createDemoDb()
  devicePhotos.length = 0
  ticketPhotos.length = 0
}

// ── Serializers (mirror the backend response schemas) ────────────────────────

const userRef = (id: number | null) => {
  const u = id == null ? undefined : db.users.find(x => x.id === id)
  return u ? { id: u.id, name: u.name, email: u.email, role: u.role, location: u.location } : null
}

const serializeUser = (u: DemoUser) => ({ ...u })

const serializeDevice = (d: DemoDevice) => ({
  ...d,
  photo_count: devicePhotos.filter(p => p.device_id === d.id).length,
  assigned_user: userRef(d.assigned_user_id),
})

const serializeTicket = (t: DemoTicket) => ({
  ...t,
  creator:           userRef(t.creator_id),
  closer:            userRef(t.closed_by),
  approver:          userRef(t.approval_requested_from_id),
  approval_resolver: userRef(t.approval_resolved_by_id),
})

const byNewest = (a: { created_at: string | null }, b: { created_at: string | null }) =>
  (b.created_at ?? '').localeCompare(a.created_at ?? '')

// ── Helpers ──────────────────────────────────────────────────────────────────

class HttpError extends Error {
  constructor(public status: number, public detail: string) { super(detail) }
}

const nextId = () => ++db.nextId
const now = () => new Date().toISOString()

function me(): DemoUser {
  const u = db.users.find(x => x.id === currentUserId)
  if (!u) throw new HttpError(401, 'Not authenticated')
  return u
}

function requireRole(roles: Set<string>) {
  if (!roles.has(me().role)) throw new HttpError(403, 'Not allowed in this role')
}

function myActiveDevice(userId: number) {
  return db.devices.find(d => d.assigned_user_id === userId && !d.cleared)
}

function parseBody(data: unknown): any {
  if (data instanceof FormData) return data
  if (typeof data === 'string') { try { return JSON.parse(data) } catch { return {} } }
  return data ?? {}
}

function readFile(file: File): Promise<string> {
  return new Promise(resolve => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => resolve('')
    reader.readAsDataURL(file)
  })
}

async function photoFromForm(form: FormData) {
  const file = form.get('file')
  if (!(file instanceof File)) throw new HttpError(400, 'No file supplied')
  return { filename: file.name, photo_data: await readFile(file) }
}

// ── Router ───────────────────────────────────────────────────────────────────

type Handler = (m: RegExpMatchArray, body: any, params: Record<string, any>) => unknown | Promise<unknown>
const routes: [string, RegExp, Handler][] = []
const on = (method: string, pattern: string, handler: Handler) =>
  routes.push([method, new RegExp('^' + pattern.replace(/:\w+/g, '([^/]+)') + '$'), handler])

// Auth / users ---------------------------------------------------------------

on('get', '/users/me', () => ({ ...serializeUser(me()), permissions: ROLE_PERMISSIONS[me().role] ?? [], groups: GROUP_OF_ROLE[me().role] ? [GROUP_OF_ROLE[me().role]] : [] }))

on('get', '/users', () => { requireRole(INVENTORY_ROLES); return db.users.map(serializeUser) })

on('post', '/users/me/change-password', () => ({ message: 'Password changed' }))

on('patch', '/users/me/profile', (_m, body) => {
  const u = me()
  const device = myActiveDevice(u.id)
  const log = (field_name: string, old_value: string | null, new_value: string | null) =>
    db.infoLogs.push({ id: nextId(), user_id: u.id, changed_by_id: u.id, field_name, old_value, new_value,
                       is_first_login: !!body.is_first_login, created_at: now() })

  if (body.name != null) {
    const name = String(body.name).trim().split(/\s+/).map((w: string) => w[0]?.toUpperCase() + w.slice(1).toLowerCase()).join(' ')
    if (name && name !== u.name) { log('name', u.name, name); u.name = name }
  }
  if (body.email != null) {
    const email = String(body.email).trim().toLowerCase()
    if (email && email !== u.email) {
      if (db.users.some(x => x.id !== u.id && x.email === email)) throw new HttpError(400, 'Email already in use')
      log('email', u.email, email); u.email = email
    }
  }
  for (const field of ['ext_num', 'ip_address'] as const) {
    if (body[field] != null && device) {
      const val = String(body[field]).trim() || null
      if (val !== device[field]) { log(field, device[field], val); device[field] = val }
    }
  }
  if (body.employee_num != null && device && !device.employee_num) {
    const val = String(body.employee_num).trim() || null
    if (val) { log('employee_num', null, val); device.employee_num = val }
  }
  return serializeUser(u)
})

on('patch', '/users/:id/set-password', () => { requireRole(INVENTORY_ROLES); return { message: 'Password updated' } })

on('patch', '/users/:id', (m, body) => {
  requireRole(INVENTORY_ROLES)
  const u = db.users.find(x => x.id === Number(m[1]))
  if (!u) throw new HttpError(404, 'User not found')
  if (body.email) u.email = String(body.email).toLowerCase()
  if (body.role) u.role = body.role
  if (body.name) u.name = body.name
  return serializeUser(u)
})

on('delete', '/users/:id', m => {
  requireRole(INVENTORY_ROLES)
  const id = Number(m[1])
  db.users = db.users.filter(u => u.id !== id)
  db.devices.forEach(d => { if (d.assigned_user_id === id) d.assigned_user_id = null })
  return null
})

on('get', '/users/info-logs', () => {
  requireRole(EDITOR_ROLES)
  return [...db.infoLogs].sort(byNewest).map(l => ({ ...l, user: userRef(l.user_id), changed_by: userRef(l.changed_by_id) }))
})

on('post', '/users/info-logs/:id/revert', m => {
  requireRole(EDITOR_ROLES)
  const log = db.infoLogs.find(l => l.id === Number(m[1]))
  if (!log) throw new HttpError(404, 'Log entry not found')
  const u = db.users.find(x => x.id === log.user_id)
  if (!u) throw new HttpError(404, 'User not found')
  if (log.field_name === 'name') u.name = log.old_value || u.name
  else if (log.field_name === 'email') { if (log.old_value) u.email = log.old_value }
  else {
    const device = myActiveDevice(u.id)
    if (device && ['ext_num', 'employee_num', 'ip_address'].includes(log.field_name)) {
      (device as any)[log.field_name] = log.old_value
    }
  }
  db.infoLogs = db.infoLogs.filter(l => l.id !== log.id)
  return { message: 'Reverted' }
})

// Devices --------------------------------------------------------------------

on('get', '/devices/stats', () => {
  const active = db.devices.filter(d => !d.cleared)
  const laptops = active.filter(d => d.has_laptop).length
  const desktops = active.filter(d => d.has_pc).length
  const cutoff = Date.now() - 2 * 3_600_000
  return {
    total_devices: laptops + desktops,
    total_users: db.users.filter(u => u.role !== 'Admin').length,
    closed_tickets: db.tickets.filter(t => t.status === 'Closed').length,
    active_sessions: db.users.filter(u => u.last_login && new Date(u.last_login).getTime() >= cutoff).length,
    laptops, desktops,
  }
})

on('get', '/devices/options', () => {
  requireRole(INVENTORY_ROLES)
  const uniq = (vals: (string | null)[]) => [...new Set(vals.filter((v): v is string => !!v && !!v.trim()))].sort()
  const siteNames = db.sites.map(s => s.name)
  return {
    sites: [...siteNames, ...uniq(db.devices.map(d => d.site)).filter(s => !siteNames.includes(s))],
    locations: uniq(db.devices.map(d => d.location)),
    brands: uniq(db.devices.map(d => d.brand)),
    os: uniq(db.devices.flatMap(d => [d.lp_os, d.pc_os])),
  }
})

on('get', '/devices/clearances', () => {
  requireRole(INVENTORY_ROLES)
  return db.devices.filter(d => d.cleared).sort((a, b) => (b.cleared_at ?? '').localeCompare(a.cleared_at ?? '')).map(serializeDevice)
})

on('get', '/devices/my', () => db.devices.filter(d => d.assigned_user_id === me().id && !d.cleared).map(serializeDevice))

on('get', '/devices', (_m, _b, params) => {
  requireRole(INVENTORY_ROLES)
  let list = db.devices.filter(d => !d.cleared)
  const s = String(params.search ?? '').toLowerCase()
  if (s) list = list.filter(d =>
    [d.device_name, d.brand, d.model, d.serial_number, d.location, d.ext_num, d.employee_num, d.ip_address,
     userRef(d.assigned_user_id)?.name].some(v => v?.toLowerCase().includes(s)))
  if (params.site)     list = list.filter(d => d.site === params.site)
  if (params.location) list = list.filter(d => d.location === params.location)
  if (params.brand)    list = list.filter(d => d.brand === params.brand)
  if (params.os)       list = list.filter(d => [d.lp_os, d.pc_os].some(o => o?.toLowerCase().includes(String(params.os).toLowerCase())))
  if (params.dtype === 'laptop') list = list.filter(d => d.has_laptop)
  if (params.dtype === 'pc')     list = list.filter(d => d.has_pc)
  if (params.dtype === 'both')   list = list.filter(d => d.has_laptop && d.has_pc)
  return list.map(serializeDevice)
})

on('post', '/devices', (_m, body) => {
  requireRole(INVENTORY_ROLES)
  let userId: number | null = null
  const name = String(body.employee_name ?? '').trim()
  if (name) {
    userId = nextId()
    const email = `${name.toLowerCase().replace(/\s+/g, '.')}@company.com`
    db.users.push({ id: userId, name, email, role: 'Employee', location: body.location || null,
                    must_change_password: true, last_login: null, created_at: now() })
  }
  const device: DemoDevice = {
    id: nextId(), site: body.site || null, location: body.location || null, device_name: body.device_name || null,
    brand: body.brand || null, model: body.model || null, serial_number: body.serial_number || null,
    has_laptop: !!body.has_laptop, has_pc: !!body.has_pc, lp_os: body.lp_os || null, pc_os: body.pc_os || null,
    screen_count: Number(body.screen_count ?? 0), ext_num: body.ext_num || null, employee_num: body.employee_num || null,
    ip_address: body.ip_address || null, cleared: false, cleared_at: null, clearance_notes: null,
    created_at: now(), assigned_user_id: userId,
  }
  db.devices.push(device)
  return serializeDevice(device)
})

const findDevice = (id: string) => {
  const d = db.devices.find(x => x.id === Number(id))
  if (!d) throw new HttpError(404, 'Device not found')
  return d
}

on('patch', '/devices/:id/clear', (m, body) => {
  requireRole(INVENTORY_ROLES)
  const d = findDevice(m[1])
  Object.assign(d, { cleared: true, cleared_at: now(), clearance_notes: body.clearance_notes ?? null })
  return serializeDevice(d)
})

on('patch', '/devices/:id/restore', m => {
  requireRole(INVENTORY_ROLES)
  const d = findDevice(m[1])
  Object.assign(d, { cleared: false, cleared_at: null, clearance_notes: null })
  return serializeDevice(d)
})

on('patch', '/devices/:id', (m, body) => {
  requireRole(INVENTORY_ROLES)
  const d = findDevice(m[1])
  for (const [k, v] of Object.entries(body)) {
    if (k in d && k !== 'id') (d as any)[k] = v === '' ? null : v
  }
  return serializeDevice(d)
})

// Lists carry only the thumbnail (images) — the full file comes from the item route, like the real API
const photoMeta = <T extends { photo_data: string }>({ photo_data, ...rest }: T) =>
  ({ ...rest, thumb_data: photo_data.startsWith('data:image/') ? photo_data : null })

on('get', '/devices/:id/photos', m => devicePhotos.filter(p => p.device_id === Number(m[1])).map(photoMeta))

on('get', '/devices/photos/:id', m => {
  const p = devicePhotos.find(x => x.id === Number(m[1]))
  if (!p) throw new HttpError(404, 'Photo not found')
  return { ...photoMeta(p), photo_data: p.photo_data }
})

on('post', '/devices/:id/photos', async (m, form) => {
  requireRole(INVENTORY_ROLES)
  const photo = { id: nextId(), device_id: Number(m[1]), created_at: now(), ...(await photoFromForm(form)) }
  devicePhotos.push(photo)
  return photoMeta(photo)
})

on('delete', '/devices/photos/:id', m => {
  const i = devicePhotos.findIndex(p => p.id === Number(m[1]))
  if (i >= 0) devicePhotos.splice(i, 1)
  return null
})

// Sites ----------------------------------------------------------------------

on('get', '/sites', () => db.sites)

on('post', '/sites', (_m, body) => {
  requireRole(new Set(['Admin']))
  const site = { id: nextId(), name: String(body.name).trim() }
  db.sites.push(site)
  return site
})

on('patch', '/sites/:id', (m, body) => {
  requireRole(new Set(['Admin']))
  const site = db.sites.find(s => s.id === Number(m[1]))
  if (!site) throw new HttpError(404, 'Site not found')
  const old = site.name
  site.name = String(body.name).trim()
  db.devices.forEach(d => { if (d.site === old) d.site = site.name })
  return site
})

// Excel upload — pretend it worked
on('post', '/upload/excel', () => {
  requireRole(INVENTORY_ROLES)
  return {
    users_created: 0, devices_updated: 0,
    errors: ['Preview mode: uploads are simulated and no data was imported.'],
    columns_found: ['Name', 'Email', 'Location', 'Device Name', 'Brand', 'Model', 'Serial Number'],
  }
})

// Tickets --------------------------------------------------------------------

on('get', '/tickets/approvals/my', () =>
  db.tickets.filter(t => t.approval_requested_from_id === me().id && t.approval_status === 'pending')
    .sort(byNewest).map(serializeTicket))

on('get', '/tickets/approvals/history', () =>
  db.tickets.filter(t => t.approval_requested_from_id === me().id && ['approved', 'rejected'].includes(t.approval_status ?? ''))
    .sort(byNewest).map(serializeTicket))

on('get', '/tickets', (_m, _b, params) => {
  const u = me()
  let list = CLOSER_ROLES.has(u.role) ? db.tickets : db.tickets.filter(t => t.creator_id === u.id)
  if (params.status) list = list.filter(t => t.status === params.status)
  return [...list].sort(byNewest).map(serializeTicket)
})

const KEYWORD_ROUTES: Record<string, string[]> = {
  'Network':    ['wifi', 'internet', 'cable', 'lan', 'network', 'شبكة', 'انترنت'],
  'Odoo':       ['login', 'password', 'account', 'system', 'odoo', 'erp', 'نظام', 'حساب', 'دخول'],
  'IT Support': ['printer', 'screen', 'broken', 'slow', 'monitor', 'keyboard', 'mouse', 'طابعة', 'شاشة', 'بطيء'],
}

on('post', '/tickets', (_m, body) => {
  const u = me()
  const desc = String(body.description ?? '').toLowerCase()
  const dept = DEPTS.includes(body.department) ? body.department
    : Object.entries(KEYWORD_ROUTES).find(([, kws]) => kws.some(k => desc.includes(k)))?.[0] ?? 'IT Support'
  const isEditor = EDITOR_ROLES.has(u.role)
  const needsApproval = isEditor && !!body.approval_required && !!body.approval_requested_from_id
  const device = myActiveDevice(u.id)
  const ticket: DemoTicket = {
    id: nextId(), title: body.title, description: body.description, status: 'Open', assigned_to: dept,
    priority: isEditor && ['Normal', 'Urgent'].includes(body.priority) ? body.priority : 'Normal',
    resolution_notes: null, creator_id: u.id, closed_by: null, created_at: now(), updated_at: null,
    approval_required: needsApproval,
    approval_requested_from_id: needsApproval ? Number(body.approval_requested_from_id) : null,
    approval_status: needsApproval ? 'pending' : null, approval_resolved_by_id: null, approval_resolved_at: null,
    phone_number: body.phone_number || null,
    employee_number: body.employee_number || device?.employee_num || null,
    ext_num: body.ext_num || device?.ext_num || null,
  }
  db.tickets.push(ticket)
  return serializeTicket(ticket)
})

const findTicket = (id: string) => {
  const t = db.tickets.find(x => x.id === Number(id))
  if (!t) throw new HttpError(404, 'Ticket not found')
  return t
}

on('patch', '/tickets/:id/close', (m, body) => {
  requireRole(CLOSER_ROLES)
  const t = findTicket(m[1])
  Object.assign(t, { status: 'Closed', closed_by: me().id, resolution_notes: body.resolution_notes ?? null, updated_at: now() })
  return serializeTicket(t)
})

on('patch', '/tickets/:id/approve', (m, body) => {
  const t = findTicket(m[1])
  if (t.approval_requested_from_id !== me().id) throw new HttpError(403, 'You are not the requested approver for this ticket')
  if (t.approval_status !== 'pending') throw new HttpError(400, 'This ticket is not pending approval')
  t.approval_status = body.action === 'approve' ? 'approved' : 'rejected'
  t.approval_resolved_by_id = me().id
  t.approval_resolved_at = now()
  if (body.action === 'reject' && body.reason) t.resolution_notes = body.reason
  return serializeTicket(t)
})

on('patch', '/tickets/:id', (m, body) => {
  requireRole(EDITOR_ROLES)
  const t = findTicket(m[1])
  for (const [k, v] of Object.entries(body)) {
    if (k in t && k !== 'id' && v !== undefined) (t as any)[k] = v
  }
  t.updated_at = now()
  return serializeTicket(t)
})

on('get', '/tickets/:id/photos', m => ticketPhotos.filter(p => p.ticket_id === Number(m[1])).map(photoMeta))

on('get', '/tickets/ticket-photos/:id', m => {
  const p = ticketPhotos.find(x => x.id === Number(m[1]))
  if (!p) throw new HttpError(404, 'Photo not found')
  return { ...photoMeta(p), photo_data: p.photo_data }
})

on('post', '/tickets/:id/photos', async (m, form) => {
  const photo = { id: nextId(), ticket_id: Number(m[1]), created_at: now(), ...(await photoFromForm(form)) }
  ticketPhotos.push(photo)
  return photoMeta(photo)
})

on('delete', '/tickets/ticket-photos/:id', m => {
  const i = ticketPhotos.findIndex(p => p.id === Number(m[1]))
  if (i >= 0) ticketPhotos.splice(i, 1)
  return null
})

// Company structure, data issues, imports, Users & Access (preview: essentials only) ---

const GROUP_OF_ROLE: Record<string, string> = { Admin: 'Administrators', 'IT Support': 'IT Support', Network: 'Network', ERP: 'ERP', Odoo: 'Odoo' }
const GROUPS = Object.entries(GROUP_OF_ROLE).map(([role, name], i) => ({ id: i + 1, name, role }))
const extraPerms = new Map<number, string[]>()
const dismissed = new Set<string>()

function demoStructure() {
  const code = (n: string) => /head/i.test(n) ? 'HO' : /service/i.test(n) ? 'SC' : /factory/i.test(n) ? 'FAC' : n.slice(0, 3).toUpperCase()
  const sites = db.sites.map(s => ({ ...s, code: code(s.name) }))
  const locations: { id: number; site_id: number; name: string; city: string; legacy_names: string[]; user_count: number }[] = []
  for (const s of sites) {
    const names = [...new Set(db.devices.filter(d => d.site === s.name && d.location).map(d => d.location as string))].sort()
    names.forEach(n => locations.push({ id: 100 + locations.length, site_id: s.id, name: n, city: 'Riyadh', legacy_names: [n], user_count: 0 }))
  }
  const companies = [['AIC', 'Alessa Industries Company'], ['AAPC', 'Alessa Air-conditioning Projects Co.'], ['HAASCO', 'Hamad A. Alessa & Sons Co.'],
    ['ARAC', 'Alessa for Refrigeration and Air Conditioning Co.'], ['AMOC', 'Alessa Maintenance & Operations Co.'], ['UNASSIGNED', 'Unassigned']]
    .map(([c, n], i) => ({ id: i + 1, code: c, name: n, parent_id: null, aliases: [] as string[] }))
  const deptNames: Record<string, [string, string][]> = {
    HO: [['IT Support', 'الدعم الفني'], ['Finance', 'المالية'], ['Human Resources', 'الموارد البشرية'], ['Projects Sales', 'مبيعات المشاريع']],
    SC: [['Service Center', 'مركز الخدمة'], ['Projects Sales', 'مبيعات المشاريع']],
    FAC: [['Production', 'الإنتاج'], ['Quality', 'الجودة'], ['R&D', 'البحث والتطوير']],
  }
  const departments = sites.flatMap(s => (deptNames[s.code] ?? []).map(([n, ar]) => ({ site_id: s.id, name: n, name_ar: ar })))
    .map((d, i) => ({ id: i + 1, ...d, default_location_id: null, head_user_id: null }))
  return { sites, locations, companies, departments }
}

on('get', '/structure', () => demoStructure())

on('get', '/import/people', (_m, _b, params) => {
  const q = String(params.q ?? '').toLowerCase()
  return db.users.filter(u => !q || u.name.toLowerCase().includes(q))
    .map(u => ({ id: u.id, name: u.name, employee_no: null, location_id: null, is_active: true })).slice(0, 30)
})

function demoIssues() {
  requireRole(new Set(['Admin']))
  const out: any[] = []
  const bySerial = new Map<string, DemoDevice[]>()
  for (const d of db.devices.filter(x => !x.cleared && x.serial_number)) bySerial.set(d.serial_number!, [...(bySerial.get(d.serial_number!) ?? []), d])
  for (const [serial, ds] of bySerial) if (ds.length > 1) out.push({
    id: 9000 + ds[0].id, kind: 'duplicate_serial', details: { serial },
    holders: ds.map(d => ({ device_id: d.id, user_id: d.assigned_user_id, user_name: userRef(d.assigned_user_id)?.name ?? null, device: d })),
  })
  for (const u of db.users.filter(x => x.role === 'Employee').slice(0, 2))
    out.push({ id: 9500 + u.id, kind: 'no_department', details: { candidates: ['Finance', 'Projects Sales'] }, holders: [], user: { id: u.id, name: u.name, employee_no: null, location_id: null, department_id: null, company_id: null, department_candidates: ['Finance', 'Projects Sales'] } })
  return out.filter(i => !dismissed.has(String(i.id)))
    .map(i => ({ status: 'open', created_at: now(), device: null, user: null, source_file: null, ...i }))
}
on('get', '/data-issues', () => demoIssues())
on('get', '/data-issues/summary', () => {
  const list = demoIssues()
  const by_kind: Record<string, number> = {}
  list.forEach(i => { by_kind[i.kind] = (by_kind[i.kind] ?? 0) + 1 })
  return { total: list.length, by_kind }
})
on('post', '/data-issues/:id/resolve', m => { dismissed.add(m[1]); return { ok: true, resolution: 'Resolved in preview' } })

on('get', '/import/batches', () => [])
on('get', '/import/history', () => [])
on('post', '/import/preview', () => { throw new HttpError(400, 'Importing files is turned off in the preview') })

const CATALOG_MODULES: [string, string[]][] = [
  ['Dashboard', ['dashboard.view']],
  ['Tickets', ALL_PERMISSIONS.filter(p => p.startsWith('tickets.'))],
  ['Inventory', ALL_PERMISSIONS.filter(p => p.startsWith('inventory.'))],
  ['Structure', ['structure.manage']],
  ['Users', ALL_PERMISSIONS.filter(p => /^(users|sessions|info_updates)\./.test(p))],
  ['Access', ['access.manage']],
]
on('get', '/access/permissions', () => { requireRole(new Set(['Admin']))
  return CATALOG_MODULES.map(([module, perms]) => ({ module, permissions: perms.map(k => ({ key: k, label: k, label_ar: k })) })) })
on('get', '/access/groups', () => { requireRole(new Set(['Admin']))
  return GROUPS.map(g => ({ id: g.id, name: g.name, description: null, is_system: g.role === 'Admin', legacy_role: g.role,
    permissions: ROLE_PERMISSIONS[g.role] ?? [], member_count: db.users.filter(u => u.role === g.role).length })) })
on('get', '/access/users', () => { requireRole(new Set(['Admin']))
  return db.users.map(u => ({ id: u.id, name: u.name, email: u.email, role: u.role, employee_no: null, title: null,
    location_id: null, company_id: null, department_id: null, site_id: null, group_ids: GROUPS.filter(g => g.role === u.role).map(g => g.id),
    extra_count: (extraPerms.get(u.id) ?? []).length, computers: db.devices.filter(d => d.assigned_user_id === u.id && d.device_name).map(d => d.device_name),
    is_active: true, can_login: true, is_shared_account: false, last_login: u.last_login })) })
function accessDetail(id: number) {
  const u = db.users.find(x => x.id === id)
  if (!u) throw new HttpError(404, 'User not found')
  const fromGroup = ROLE_PERMISSIONS[u.role] ?? []
  const extra = extraPerms.get(id) ?? []
  const eff = new Map<string, string[]>()
  fromGroup.forEach(p => eff.set(p, [GROUP_OF_ROLE[u.role]]))
  extra.forEach(p => eff.set(p, [...(eff.get(p) ?? []), 'extra']))
  return {
    user: { id: u.id, name: u.name, email: u.email, role: u.role, employee_no: null, title: null, location_id: null, company_id: null,
      department_id: null, manager_id: null, manager_name: null, department_candidates: [], is_active: true, can_login: true,
      is_shared_account: false, legacy_location: u.location, last_login: u.last_login, created_at: u.created_at },
    reports: [],
    devices: db.devices.filter(d => d.assigned_user_id === id).map(d => ({ id: d.id, type: null, brand: d.brand, model: d.model,
      serial_number: d.serial_number, device_name: d.device_name, has_laptop: d.has_laptop, has_pc: d.has_pc, cleared: d.cleared, location_id: null })),
    group_ids: GROUPS.filter(g => g.role === u.role).map(g => g.id),
    extra_permissions: extra,
    effective: [...eff.entries()].map(([permission, sources]) => ({ permission, sources })),
    audit: [],
  }
}
on('get', '/access/users/:id', m => { requireRole(new Set(['Admin'])); return accessDetail(Number(m[1])) })
on('put', '/access/users/:id/groups', (m, body) => {
  requireRole(new Set(['Admin']))
  const u = db.users.find(x => x.id === Number(m[1]))
  const ids: number[] = body.group_ids ?? []
  if (u && u.id === me().id && !ids.includes(1)) throw new HttpError(400, 'You cannot remove your own access management')
  if (u) u.role = GROUPS.find(g => ids.includes(g.id))?.role ?? 'Employee'
  return accessDetail(Number(m[1]))
})
on('put', '/access/users/:id/permissions', (m, body) => { requireRole(new Set(['Admin'])); extraPerms.set(Number(m[1]), body.permissions ?? []); return accessDetail(Number(m[1])) })
on('put', '/access/groups/:id/permissions', () => { throw new HttpError(400, 'Group permissions can’t be changed in the preview') })
on('post', '/access/groups', () => { throw new HttpError(400, 'Groups can’t be created in the preview') })

// ── Axios adapter ────────────────────────────────────────────────────────────

export async function mockAdapter(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
  const method = (config.method ?? 'get').toLowerCase()
  const [path, query] = (config.url ?? '').split('?')
  const params: Record<string, any> = { ...Object.fromEntries(new URLSearchParams(query ?? '')), ...(config.params ?? {}) }

  // Small delay so loading spinners flash like they would against the real API
  await new Promise(r => setTimeout(r, 120 + Math.random() * 180))

  const respond = (status: number, data: unknown, headers: Record<string, string> = {}): AxiosResponse => ({
    data, status, statusText: String(status), headers, config, request: {},
  })

  for (const [m, re, handler] of routes) {
    const match = m === method && path.match(re)
    if (!match) continue
    try {
      let data = await handler(match, parseBody(config.data), params)
      // Same optional limit/offset pagination + X-Total-Count header as the real API
      const headers: Record<string, string> = {}
      if (Array.isArray(data)) {
        headers['x-total-count'] = String(data.length)
        if (params.limit) {
          const off = Number(params.offset ?? 0)
          data = data.slice(off, off + Number(params.limit))
        }
      }
      return respond(data === null ? 204 : 200, data, headers)
    } catch (e) {
      if (!(e instanceof HttpError)) throw e
      const res = respond(e.status, { detail: e.detail })
      throw new AxiosError(e.detail, AxiosError.ERR_BAD_REQUEST, config, null, res)
    }
  }
  const res = respond(404, { detail: `Preview has no mock for ${method.toUpperCase()} ${path}` })
  throw new AxiosError('Not found', AxiosError.ERR_BAD_REQUEST, config, null, res)
}
