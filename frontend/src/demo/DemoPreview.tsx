import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import {
  MemoryRouter, Routes, Route, Navigate, useLocation,
  UNSAFE_LocationContext, UNSAFE_RouteContext,
} from 'react-router-dom'
import {
  ShieldCheck, Wrench, Wifi, HardDrive, Database, User as UserIcon,
  RotateCcw, X, Lock, LogOut, Sparkles,
} from 'lucide-react'
import { AuthContext, authFlags, type User } from '../contexts/AuthContext'
import { permissionsOf } from '../lib/permissions'
import { makeQueryClient } from '../lib/queries'
import { roleLabel } from '../lib/labels'
import { useLang } from '../i18n'
import { NavigationProvider } from '../contexts/NavigationContext'
import { setDemoMode } from '../lib/api'
import { landingPath } from '../lib/roles'
import { PAGES } from '../lib/pages'
import { setPreviewMotion } from '../lib/motion'
import { DEMO_ACCOUNTS } from './mockData'
import { getDemoUser, resetDemoData, setDemoUser } from './mockAdapter'

// The preview renders a real desktop-sized window and scales it to fit the frame,
// so every page lays out exactly as it does in production.
// At least 1440×860 (a typical laptop window); a wider or taller frame shows a bigger window.
const DESKTOP_WIDTH = 1440
const DESKTOP_HEIGHT = 860

const ROLE_ICONS: Record<string, typeof UserIcon> = {
  'Admin':      ShieldCheck,
  'IT Support': Wrench,
  'Network':    Wifi,
  'Odoo':       HardDrive,
  'ERP':        Database,
  'Employee':   UserIcon,
}

function Guard({ perms, perm, children }: { perms: Set<string>; perm?: string; children: React.ReactNode }) {
  if (perm && !perms.has(perm)) return <Navigate to="/tickets" replace />
  return <>{children}</>
}

// Fake browser address bar so it's clear which page of the real site is showing
function AddressBar() {
  const { pathname } = useLocation()
  const { t } = useLang()
  return (
    <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 border-b border-border bg-surface/90 shrink-0">
      <div className="flex gap-1.5 shrink-0">
        <span className="w-2.5 h-2.5 rounded-full bg-red-400/60" />
        <span className="w-2.5 h-2.5 rounded-full bg-amber-400/60" />
        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/60" />
      </div>
      <div className="flex-1 min-w-0 flex items-center gap-1.5 bg-surface-2 border border-border rounded-lg px-2.5 py-1 text-xs text-muted">
        <Lock className="w-3 h-3 shrink-0" />
        <span className="truncate" dir="ltr">it-portal{pathname}</span>
      </div>
      <span className="hidden sm:inline text-[10px] uppercase tracking-wider text-accent/80 font-semibold shrink-0">{t('demo.mockData')}</span>
    </div>
  )
}

/** Lays the site out at a real desktop width, then shrinks it to fit the available space. */
function ScaledDesktop({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ scale: 1, width: DESKTOP_WIDTH, height: DESKTOP_HEIGHT })
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth, h = el.clientHeight
      if (!w || !h) return
      const scale = Math.min(w / DESKTOP_WIDTH, h / DESKTOP_HEIGHT)
      setSize({ scale, width: w / scale, height: h / scale })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={box} className="relative flex-1 min-h-0 overflow-hidden">
      {/* `transform` also keeps fixed-position modals and menus inside this window */}
      <div className="demo-desktop absolute top-0 start-0 origin-top-left rtl:origin-top-right"
        style={{ width: size.width, height: size.height, transform: `scale(${size.scale})` }}>
        {children}
      </div>
    </div>
  )
}

function DemoSite({ user, setUser, onSignOut }: { user: User; setUser: (u: User) => void; onSignOut: () => void }) {
  const perms = permissionsOf(user)
  // Own cache per preview session, so one demo role never sees another's cached data
  const [queryClient] = useState(makeQueryClient)
  return (
    <QueryClientProvider client={queryClient}>
    <AuthContext.Provider value={{
      user, token: 'demo', setUser,
      login: async () => user,
      logout: onSignOut,
      ...authFlags(user),
      isDemo:       true,
    }}>
      {/* Detach from the outer BrowserRouter so the preview navigates on its own, without touching the real URL */}
      <UNSAFE_LocationContext.Provider value={null as any}>
        <UNSAFE_RouteContext.Provider value={{ outlet: null, matches: [], isDataRoute: false }}>
          <MemoryRouter initialEntries={[landingPath(perms)]}>
            <NavigationProvider>
              <div className="flex flex-col h-full">
                <AddressBar />
                <ScaledDesktop>
                  <Suspense fallback={null}>
                    <Routes>
                      {/* Same page list as production (lib/pages.ts) */}
                      {PAGES.map(({ path, perm, Component }) => (
                        <Route key={path} path={path} element={<Guard perms={perms} perm={perm}><Component /></Guard>} />
                      ))}
                      <Route path="*" element={<Navigate to="/tickets" replace />} />
                    </Routes>
                  </Suspense>
                </ScaledDesktop>
              </div>
            </NavigationProvider>
          </MemoryRouter>
        </UNSAFE_RouteContext.Provider>
      </UNSAFE_LocationContext.Provider>
    </AuthContext.Provider>
    </QueryClientProvider>
  )
}

export default function DemoPreview({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t, td, lang } = useLang()
  const [role, setRole] = useState(DEMO_ACCOUNTS[0].role)
  const [user, setUser] = useState<User | null>(null)
  const [signedOut, setSignedOut] = useState(false)
  const [resetCount, setResetCount] = useState(0)
  // Faster, lighter animations inside the preview (set before the pages first render)
  useState(() => setPreviewMotion(true))

  // Route all API calls to the mock backend while the preview exists
  useEffect(() => {
    setDemoMode(true)
    setPreviewMotion(true)
    document.documentElement.classList.add('demo-open')
    return () => { setDemoMode(false); setPreviewMotion(false); document.documentElement.classList.remove('demo-open') }
  }, [])

  useEffect(() => {
    const account = DEMO_ACCOUNTS.find(a => a.role === role)!
    setDemoUser(account.userId)
    const u = getDemoUser(account.userId)
    setUser(u ? { id: u.id, name: u.name, email: u.email, role: u.role, location: u.location, must_change_password: false } : null)
    setSignedOut(false)
  }, [role, resetCount])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const reset = () => { resetDemoData(); setResetCount(c => c + 1) }

  return (
    <div
      className={`fixed inset-0 z-40 flex items-center justify-center p-1.5 pt-14 sm:p-6 sm:pt-16 transition-colors duration-500 ${
        visible ? 'bg-black/55 backdrop-blur-sm' : 'bg-transparent pointer-events-none'
      }`}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        className={`card flex flex-col w-full h-full sm:w-[80vw] sm:h-[80vh] max-w-[1600px] overflow-hidden shadow-card-lg
          transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]
          ${visible ? 'translate-x-0 opacity-100' : '-translate-x-[120vw] rtl:translate-x-[120vw] opacity-0'}`}
        role="dialog"
        aria-modal="true"
        aria-label={t('demo.title')}
      >
        {/* Header: title + user picker */}
        <div className="px-2.5 sm:px-4 pt-2 sm:pt-3 pb-2 sm:pb-2.5 border-b border-border shrink-0">
          <div className="flex items-center gap-2 mb-2 sm:mb-2.5">
            <Sparkles className="w-4 h-4 text-accent shrink-0" />
            <p className="text-primary text-sm font-semibold">{t('demo.title')}</p>
            <p className="hidden md:block text-muted text-xs truncate">— {t('demo.hint')}</p>
            <div className="ms-auto flex items-center gap-1 shrink-0">
              <button onClick={reset} className="btn-ghost px-2.5 py-1.5 text-xs" title={t('demo.reset')}>
                <RotateCcw className="w-3.5 h-3.5" /><span className="hidden sm:inline">{t('demo.reset')}</span>
              </button>
              <button onClick={onClose} className="icon-btn" aria-label={t('common.close')}>
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto scrollbar-none" role="tablist">
            {DEMO_ACCOUNTS.map(a => {
              const Icon = ROLE_ICONS[a.role] ?? UserIcon
              const active = a.role === role
              return (
                <button
                  key={a.role}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setRole(a.role)}
                  title={td(`demo.blurb.${a.role}`, a.blurb)}
                  className={`flex items-center gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-sm whitespace-nowrap border transition-all shrink-0 ${
                    active
                      ? 'bg-accent/12 text-accent border-accent/30 shadow-glow-sm'
                      : 'text-muted border-border hover:text-primary hover:bg-surface-2'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="font-medium">{roleLabel(a.role, lang)}</span>
                  <span className={`hidden xl:inline text-xs ${active ? 'text-accent/70' : 'text-muted-2'}`}>· {td(`demo.blurb.${a.role}`, a.blurb)}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* The site itself, rendered as a scaled desktop window (see ScaledDesktop) */}
        <div className="demo-frame relative flex-1 min-h-0 flex flex-col bg-bg">
          {signedOut ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-center p-6">
              <LogOut className="w-10 h-10 text-muted/40" />
              <p className="text-primary font-medium">{t('demo.signedOut')}</p>
              <button onClick={() => setSignedOut(false)} className="btn-primary">
                {t('demo.signBackIn', { role: roleLabel(role, lang) })}
              </button>
            </div>
          ) : user && (
            <DemoSite
              key={`${role}-${resetCount}`}
              user={user}
              setUser={setUser}
              onSignOut={() => setSignedOut(true)}
            />
          )}
        </div>
      </div>
    </div>
  )
}
