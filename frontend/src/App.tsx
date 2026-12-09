import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { lazy, Suspense, useState, useEffect } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { NavigationProvider } from './contexts/NavigationContext'
import { DASHBOARD_ROLES, INVENTORY_ROLES, SESSIONS_ROLES, INFO_UPDATE_ROLES } from './lib/roles'
import { makeQueryClient } from './lib/queries'
import { ShellSkeleton } from './components/ui/Skeleton'
import Toaster from './components/ui/Toaster'

// Each page is its own JS chunk, downloaded the first time it is visited
const pageLoaders = {
  dashboard:   () => import('./pages/Dashboard'),
  inventory:   () => import('./pages/Inventory'),
  clearances:  () => import('./pages/Clearances'),
  tickets:     () => import('./pages/Tickets'),
  sessions:    () => import('./pages/Sessions'),
  infoUpdates: () => import('./pages/InfoUpdates'),
}
const Login       = lazy(() => import('./pages/Login'))
const Dashboard   = lazy(pageLoaders.dashboard)
const Inventory   = lazy(pageLoaders.inventory)
const Clearances  = lazy(pageLoaders.clearances)
const Tickets     = lazy(pageLoaders.tickets)
const Sessions    = lazy(pageLoaders.sessions)
const InfoUpdates = lazy(pageLoaders.infoUpdates)
const ChangePasswordModal    = lazy(() => import('./components/ChangePasswordModal'))
const FirstLoginProfileModal = lazy(() => import('./components/FirstLoginProfileModal'))

const queryClient = makeQueryClient()

function ProtectedRoute({ children, allowedRoles }: { children: React.ReactNode; allowedRoles?: Set<string> }) {
  const { user, token } = useAuth()
  if (!token || !user) return <Navigate to="/login" replace />
  if (allowedRoles && !allowedRoles.has(user.role)) return <Navigate to="/tickets" replace />
  return <>{children}</>
}

/** After sign-in, fetch the code for the pages this user can open while the browser is idle,
 *  so later navigation is instant. */
function usePrefetchPages() {
  const { user } = useAuth()
  useEffect(() => {
    if (!user) return
    const role = user.role
    const wanted = [
      pageLoaders.tickets,
      DASHBOARD_ROLES.has(role) && pageLoaders.dashboard,
      INVENTORY_ROLES.has(role) && pageLoaders.inventory,
      INVENTORY_ROLES.has(role) && pageLoaders.clearances,
      SESSIONS_ROLES.has(role) && pageLoaders.sessions,
      INFO_UPDATE_ROLES.has(role) && pageLoaders.infoUpdates,
    ].filter(Boolean) as (() => Promise<unknown>)[]
    const run = () => wanted.forEach(load => load().catch(() => {}))
    const idle = (window as any).requestIdleCallback
    const id = idle ? idle(run, { timeout: 5000 }) : setTimeout(run, 2500)
    return () => { (window as any).cancelIdleCallback?.(id); clearTimeout(id) }
  }, [user?.role])
}

function FirstLoginGate({ children }: { children: React.ReactNode }) {
  const { user, setUser } = useAuth()
  const [showPasswordModal, setShowPasswordModal] = useState(false)
  const [showProfileModal, setShowProfileModal] = useState(false)
  usePrefetchPages()

  useEffect(() => {
    if (user?.must_change_password) setShowPasswordModal(true)
  }, [user?.must_change_password])

  const handlePasswordChanged = (wasFirst: boolean) => {
    setShowPasswordModal(false)
    if (user) setUser({ ...user, must_change_password: false })
    if (wasFirst) setShowProfileModal(true)
  }

  const handleProfileDone = (updatedUser?: { name: string; email: string }) => {
    setShowProfileModal(false)
    if (user && updatedUser) setUser({ ...user, name: updatedUser.name, email: updatedUser.email })
  }

  return (
    <>
      {children}
      <Suspense fallback={null}>
        {showPasswordModal && <ChangePasswordModal onChanged={handlePasswordChanged} />}
        {showProfileModal && user && (
          <FirstLoginProfileModal userName={user.name} userEmail={user.email} onDone={handleProfileDone} />
        )}
      </Suspense>
    </>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      {/* Dot grid behind every page; its spotlight follows the mouse (lib/pointerFx.ts) */}
      <div className="bg-grid" aria-hidden />
      <AuthProvider>
        {/* v7_startTransition keeps the current page on screen while the next page's chunk loads */}
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <NavigationProvider>
            <FirstLoginGate>
              <Suspense fallback={<ShellSkeleton />}>
                <Routes>
                  <Route path="/login"        element={<Login />} />
                  <Route path="/dashboard"    element={<ProtectedRoute allowedRoles={DASHBOARD_ROLES}><Dashboard /></ProtectedRoute>} />
                  <Route path="/inventory"    element={<ProtectedRoute allowedRoles={INVENTORY_ROLES}><Inventory /></ProtectedRoute>} />
                  <Route path="/clearances"   element={<ProtectedRoute allowedRoles={INVENTORY_ROLES}><Clearances /></ProtectedRoute>} />
                  <Route path="/sessions"     element={<ProtectedRoute allowedRoles={SESSIONS_ROLES}><Sessions /></ProtectedRoute>} />
                  <Route path="/info-updates" element={<ProtectedRoute allowedRoles={INFO_UPDATE_ROLES}><InfoUpdates /></ProtectedRoute>} />
                  <Route path="/tickets"      element={<ProtectedRoute><Tickets /></ProtectedRoute>} />
                  <Route path="/approvals"    element={<Navigate to="/tickets" replace />} />
                  <Route path="*"             element={<Navigate to="/tickets" replace />} />
                </Routes>
              </Suspense>
            </FirstLoginGate>
          </NavigationProvider>
        </BrowserRouter>
        <Toaster />
      </AuthProvider>
    </QueryClientProvider>
  )
}
