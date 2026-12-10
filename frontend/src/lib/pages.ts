// The ONE list of signed-in pages. The real router (App.tsx) and the login-page preview
// (demo/DemoPreview.tsx) both build their routes from it, so the preview always shows the
// same pages as production. scripts/check-preview.mjs fails the build if a file in src/pages
// is missing from this list.
import { lazy } from 'react'

export interface PageDef {
  path: string
  /** Permission needed to open it; undefined = every signed-in user */
  perm?: string
  load: () => Promise<{ default: React.ComponentType }>
  Component: React.LazyExoticComponent<React.ComponentType>
}

const page = (path: string, load: PageDef['load'], perm?: string): PageDef =>
  ({ path, perm, load, Component: lazy(load) })

export const PAGES: PageDef[] = [
  page('/dashboard',    () => import('../pages/Dashboard'),   'dashboard.view'),
  page('/inventory',    () => import('../pages/Inventory'),   'inventory.view'),
  page('/clearances',   () => import('../pages/Clearances'),  'inventory.view'),
  page('/sessions',     () => import('../pages/Sessions'),    'sessions.view'),
  page('/info-updates', () => import('../pages/InfoUpdates'), 'info_updates.view'),
  page('/access',       () => import('../pages/UsersAccess'), 'access.manage'),
  page('/tickets',      () => import('../pages/Tickets')),
]
