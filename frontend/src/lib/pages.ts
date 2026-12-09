// The ONE list of signed-in pages. The real router (App.tsx) and the login-page preview
// (demo/DemoPreview.tsx) both build their routes from it, so the preview always shows the
// same pages as production. scripts/check-preview.mjs fails the build if a file in src/pages
// is missing from this list.
import { lazy } from 'react'
import { DASHBOARD_ROLES, INVENTORY_ROLES, SESSIONS_ROLES, INFO_UPDATE_ROLES } from './roles'

export interface PageDef {
  path: string
  /** Roles allowed to open it; undefined = every signed-in user */
  roles?: Set<string>
  load: () => Promise<{ default: React.ComponentType }>
  Component: React.LazyExoticComponent<React.ComponentType>
}

const page = (path: string, load: PageDef['load'], roles?: Set<string>): PageDef =>
  ({ path, roles, load, Component: lazy(load) })

export const PAGES: PageDef[] = [
  page('/dashboard',    () => import('../pages/Dashboard'),   DASHBOARD_ROLES),
  page('/inventory',    () => import('../pages/Inventory'),   INVENTORY_ROLES),
  page('/clearances',   () => import('../pages/Clearances'),  INVENTORY_ROLES),
  page('/sessions',     () => import('../pages/Sessions'),    SESSIONS_ROLES),
  page('/info-updates', () => import('../pages/InfoUpdates'), INFO_UPDATE_ROLES),
  page('/tickets',      () => import('../pages/Tickets')),
]
