import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { NavigationProvider } from './contexts/NavigationContext'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Inventory from './pages/Inventory'
import Clearances from './pages/Clearances'
import Tickets from './pages/Tickets'
import Sessions from './pages/Sessions'
import InfoUpdates from './pages/InfoUpdates'
import ChangePasswordModal from './components/ChangePasswordModal'
import FirstLoginProfileModal from './components/FirstLoginProfileModal'

const DASHBOARD_ROLES  = new Set(['Admin', 'IT Support', 'Network', 'Odoo', 'ERP'])
const INVENTORY_ROLES  = new Set(['Admin', 'IT Support', 'Network'])
const SESSIONS_ROLES   = new Set(['Admin', 'IT Support'])
const INFO_UPDATE_ROLES = new Set(['Admin', 'IT Support'])

function ProtectedRoute({ children, allowedRoles }: { children: React.ReactNode; allowedRoles?: Set<string> }) {
  const token = localStorage.getItem('token')
  const stored = localStorage.getItem('user')
  if (!token || !stored) return <Navigate to="/login" replace />
  const user = JSON.parse(stored)
  if (allowedRoles && !allowedRoles.has(user.role)) return <Navigate to="/tickets" replace />
  return <>{children}</>
}

function FirstLoginGate({ children }: { children: React.ReactNode }) {
  const { user, setUser } = useAuth()
  const [showPasswordModal, setShowPasswordModal] = useState(false)
  const [showProfileModal, setShowProfileModal] = useState(false)

  useEffect(() => {
    if (user?.must_change_password) {
      setShowPasswordModal(true)
    }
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
      {showPasswordModal && <ChangePasswordModal onChanged={handlePasswordChanged} />}
      {showProfileModal && user && (
        <FirstLoginProfileModal
          userName={user.name}
          userEmail={user.email}
          onDone={handleProfileDone}
        />
      )}
    </>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <NavigationProvider>
          <FirstLoginGate>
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
          </FirstLoginGate>
        </NavigationProvider>
      </BrowserRouter>
    </AuthProvider>
  )
}
