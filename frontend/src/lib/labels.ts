// Fixed system values come from the API in English. They are sent back to the
// API unchanged and only *displayed* through these helpers.
import { translateDynamic, getLang, type Lang } from '../i18n'

export const DEPTS = ['IT Support', 'Network', 'Odoo'] as const
export type Dept = typeof DEPTS[number]

export const ASSIGNABLE_ROLES = ['Employee', 'IT Support', 'Network', 'Odoo', 'ERP'] as const

const make = (prefix: string) => (value: string | null | undefined, lang: Lang = getLang()) =>
  value ? translateDynamic(`${prefix}.${value}`, value, lang) : ''

export const deptLabel     = make('dept')
export const roleLabel     = make('role')
export const statusLabel   = make('status')
export const priorityLabel = make('priority')
export const approvalLabel = make('approval')
export const fieldLabel    = make('field')

export const ROLE_BADGE: Record<string, string> = {
  'Admin':      'bg-violet-500/15 text-violet-300 border-violet-500/25',
  'IT Support': 'bg-blue-500/15 text-blue-300 border-blue-500/25',
  'Network':    'bg-cyan-500/15 text-cyan-300 border-cyan-500/25',
  'Odoo':       'bg-amber-500/15 text-amber-300 border-amber-500/25',
  'ERP':        'bg-yellow-500/15 text-yellow-300 border-yellow-500/25',
}
export const roleBadge = (role?: string | null) =>
  `border ${ROLE_BADGE[role ?? ''] ?? 'bg-surface-2 text-muted border-border'}`
