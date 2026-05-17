import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { NavigationProvider } from './contexts/NavigationContext'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Inventory from './pages/Inventory'
import Clearances from './pages/Clearances'
import Tickets from './pages/Tickets'
import Sessions from './pages/Sessions'
import Approvals from './pages/Approvals'

function ProtectedRoute({ children, adminOnly = false }: { children: React.ReactNode; adminOnly?: boolean }) {
  const token = localStorage.getItem('token')
  const stored = localStorage.getItem('user')
  if (!token || !stored) return <Navigate to="/login" replace />
  const user = JSON.parse(stored)
  if (adminOnly && user.role !== 'Admin') return <Navigate to="/tickets" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <NavigationProvider>
          <Routes>
            <Route path="/login"      element={<Login />} />
            <Route path="/dashboard"  element={<ProtectedRoute adminOnly><Dashboard /></ProtectedRoute>} />
            <Route path="/inventory"  element={<ProtectedRoute adminOnly><Inventory /></ProtectedRoute>} />
            <Route path="/clearances" element={<ProtectedRoute adminOnly><Clearances /></ProtectedRoute>} />
            <Route path="/sessions"   element={<ProtectedRoute adminOnly><Sessions /></ProtectedRoute>} />
            <Route path="/tickets"    element={<ProtectedRoute><Tickets /></ProtectedRoute>} />
            <Route path="/approvals"  element={<ProtectedRoute><Approvals /></ProtectedRoute>} />
            <Route path="*"           element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </NavigationProvider>
      </BrowserRouter>
    </AuthProvider>
  )
}
