// Permissions come from the server (login / /users/me). For a session saved
// before permissions existed, and for the login-page preview, they are derived
// from the legacy role with the same mapping the backend seeds its groups with.
const TICKET_STAFF = ['dashboard.view', 'tickets.view_all', 'tickets.close']
const INVENTORY = ['inventory.view', 'inventory.edit', 'inventory.clear']
const USERS_BASIC = ['users.view', 'users.create', 'users.edit', 'users.delete']

export const ALL_PERMISSIONS = [
  'dashboard.view', 'tickets.view_all', 'tickets.close', 'tickets.edit', 'tickets.attachments_all',
  'tickets.attachments_delete', 'inventory.view', 'inventory.edit', 'inventory.clear', 'inventory.import',
  'inventory.data_issues', 'structure.manage', 'users.view', 'users.create', 'users.edit', 'users.delete',
  'users.set_password', 'sessions.view', 'info_updates.view', 'info_updates.revert', 'access.manage',
]

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  Admin: ALL_PERMISSIONS,
  'IT Support': [...TICKET_STAFF, 'tickets.edit', 'tickets.attachments_all', ...INVENTORY, ...USERS_BASIC,
    'sessions.view', 'info_updates.view', 'info_updates.revert'],
  Network: [...TICKET_STAFF, ...INVENTORY, ...USERS_BASIC],
  ERP: TICKET_STAFF,
  Odoo: TICKET_STAFF,
}

export function permissionsOf(user: { role?: string; permissions?: string[] } | null | undefined): Set<string> {
  if (!user) return new Set()
  return new Set(user.permissions ?? ROLE_PERMISSIONS[user.role ?? ''] ?? [])
}
