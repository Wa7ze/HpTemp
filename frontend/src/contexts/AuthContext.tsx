import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import api from '../lib/api'
import { permissionsOf } from '../lib/permissions'

export interface User {
  id: number
  name: string
  email: string
  role: string
  location: string | null
  must_change_password: boolean
  permissions?: string[]
  groups?: string[]
}

export interface AuthContextType {
  user: User | null
  token: string | null
  login: (email: string, password: string) => Promise<User>
  logout: () => void
  setUser: (u: User) => void
  /** True when the signed-in user holds this permission (Users & Access) */
  can: (permission: string) => boolean
  isAdmin: boolean       // manages access (Administrators group)
  isPrivileged: boolean  // can see all tickets and close them
  isEditor: boolean      // can edit tickets + set priority
  userDept: string | null  // the department this user's role maps to
  isDemo?: boolean         // true inside the login-page preview (mock data, no backend)
}

// Maps a user's role to their primary department tab
export const ROLE_TO_DEPT: Record<string, string> = {
  'IT Support': 'IT Support',
  'Network':    'Network',
  'Odoo':       'Odoo',
  'ERP':        'Odoo',
}

export const AuthContext = createContext<AuthContextType>(null!)

export function authFlags(user: User | null) {
  const perms = permissionsOf(user)
  return {
    can:          (p: string) => perms.has(p),
    isAdmin:      perms.has('access.manage'),
    isPrivileged: perms.has('tickets.view_all'),
    isEditor:     perms.has('tickets.edit'),
    userDept:     ROLE_TO_DEPT[user?.role ?? ''] ?? null,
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

  // Refresh the saved user once per visit so permission changes made by an admin apply
  useEffect(() => {
    if (!token) return
    api.get<User>('/users/me').then(({ data }) => {
      setUser(prev => {
        if (!prev) return prev
        const next = { ...prev, ...data }
        localStorage.setItem('user', JSON.stringify(next))
        return next
      })
    }).catch(() => {})
  }, [token])

  // Memoised so consumers only re-render when auth state actually changes
  const value = useMemo<AuthContextType>(() => ({
    user, token, login, logout, setUser: setUserFn, ...authFlags(user),
  }), [user, token, login, logout, setUserFn])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
