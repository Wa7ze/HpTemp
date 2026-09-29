// Which roles may open each page (shared by the real router and the login-page preview)
export const DASHBOARD_ROLES   = new Set(['Admin', 'IT Support', 'Network', 'Odoo', 'ERP'])
export const INVENTORY_ROLES   = new Set(['Admin', 'IT Support', 'Network'])
export const SESSIONS_ROLES    = new Set(['Admin', 'IT Support'])
export const INFO_UPDATE_ROLES = new Set(['Admin', 'IT Support'])

// Where a user lands right after signing in
export const landingPath = (role: string) => role === 'Admin' ? '/dashboard' : '/tickets'
