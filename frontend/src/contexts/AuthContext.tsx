import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import api from '../lib/api'

export interface User {
  id: number
  name: string
  email: string
  role: string
  location: string | null
  must_change_password: boolean
}

export interface AuthContextType {
  user: User | null
  token: string | null
  login: (email: string, password: string) => Promise<User>
  logout: () => void
  setUser: (u: User) => void
  isAdmin: boolean
  isPrivileged: boolean  // can close tickets, see all tickets
  isEditor: boolean      // can edit tickets + set priority (Admin, IT Support)
  userDept: string | null  // the department this user's role maps to
  isDemo?: boolean         // true inside the login-page preview (mock data, no backend)
}

// Roles allowed to close tickets
export const CLOSER_ROLES = new Set(['Admin', 'IT Support', 'Network', 'Odoo', 'ERP'])

// Roles allowed to edit ticket fields and set priority
export const EDITOR_ROLES = new Set(['Admin', 'IT Support'])

// Maps a user's role to their primary department tab
export const ROLE_TO_DEPT: Record<string, string> = {
  'IT Support': 'IT Support',
  'Network':    'Network',
  'Odoo':       'Odoo',
  'ERP':        'Odoo',
}

export const AuthContext = createContext<AuthContextType>(null!)

export function roleFlags(role: string) {
  return {
    isAdmin:      role === 'Admin',
    isPrivileged: CLOSER_ROLES.has(role),
    isEditor:     EDITOR_ROLES.has(role),
    userDept:     ROLE_TO_DEPT[role] ?? null,
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    const stored = localStorage.getItem('user')
    return stored ? JSON.parse(stored) : null
  })
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('token'))

  const login = useCallback(async (email: string, password: string): Promise<User> => {
    const { data } = await api.post('/auth/login', { email, password })
    localStorage.setItem('token', data.access_token)
    localStorage.setItem('user', JSON.stringify(data.user))
    setToken(data.access_token)
    setUser(data.user)
    return data.user
  }, [])

  const logout = useCallback(() => {
    setToken(null)
    setUser(null)
    localStorage.removeItem('token')
    localStorage.removeItem('user')
  }, [])

  const setUserFn = useCallback((u: User) => {
    setUser(u)
    localStorage.setItem('user', JSON.stringify(u))
  }, [])

  // Memoised so consumers only re-render when auth state actually changes
  const value = useMemo<AuthContextType>(() => ({
    user, token, login, logout, setUser: setUserFn, ...roleFlags(user?.role ?? ''),
  }), [user, token, login, logout, setUserFn])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
