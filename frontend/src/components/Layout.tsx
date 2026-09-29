import { useState, useEffect } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useNavDirection } from '../contexts/NavigationContext'
import {
  Monitor, TicketCheck, LogOut, LayoutDashboard, Database, UserX,
  Activity, ChevronRight, Menu, X, ClipboardList,
} from 'lucide-react'
import ProfileModal from './ProfileModal'

interface LayoutProps { children: React.ReactNode; title: string; subtitle?: string }

export default function Layout({ children, title, subtitle }: LayoutProps) {
  const { user, logout, isAdmin, isDemo } = useAuth()
  const direction = useNavDirection()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [pendingApprovals, setPendingApprovals] = useState(0)
  const [showProfile, setShowProfile] = useState(false)

  const role = user?.role ?? ''

  useEffect(() => {
    import('../lib/api').then(({ default: api }) => {
      api.get('/tickets/approvals/my')
        .then(({ data }) => setPendingApprovals(Array.isArray(data) ? data.length : 0))
        .catch(() => {})
    })
  }, [])

  const handleLogout = () => { logout(); if (!isDemo) window.location.href = '/login' }

  const navItems: { to: string; icon: any; label: string; badge?: number }[] = [
    ...(['Admin', 'IT Support', 'Network', 'Odoo', 'ERP'].includes(role) ? [
      { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    ] : []),
    ...(['Admin', 'IT Support', 'Network'].includes(role) ? [
      { to: '/inventory',  icon: Database,      label: 'Inventory'  },
      { to: '/clearances', icon: UserX,          label: 'Clearances' },
    ] : []),
    ...(['Admin', 'IT Support'].includes(role) ? [
      { to: '/sessions',     icon: Activity,       label: 'Sessions'     },
      { to: '/info-updates', icon: ClipboardList,  label: 'Info Updates' },
    ] : []),
    { to: '/tickets', icon: TicketCheck, label: 'Tickets', badge: pendingApprovals > 0 ? pendingApprovals : undefined },
  ]

  return (
    <div className="flex h-screen overflow-hidden">

      {menuOpen && (
        <div className="fixed inset-0 bg-black/60 z-30 md:hidden" onClick={() => setMenuOpen(false)} />
      )}

      <aside
        className={`
          fixed inset-y-0 left-0 z-40 w-64 flex flex-col border-r border-border
          transition-transform duration-200
          ${menuOpen ? 'translate-x-0' : '-translate-x-full'}
          md:relative md:w-56 md:shrink-0 md:translate-x-0
        `}
        style={{
          background: 'linear-gradient(180deg, #1C1814 0%, #171410 60%, #131008 100%)',
          boxShadow: '2px 0 24px rgba(0,0,0,0.40)',
        }}
      >
        {/* Logo */}
        <div className="flex items-center gap-3 px-4 py-5 border-b border-border/70">
          <div className="w-8 h-8 rounded-xl bg-accent-gradient flex items-center justify-center shadow-glow-sm shrink-0">
            <Monitor className="w-4 h-4 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-primary text-sm tracking-wide">IT Portal</p>
            <p className="text-muted text-xs">Helpdesk & Inventory</p>
          </div>
          <button
            onClick={() => setMenuOpen(false)}
            className="md:hidden p-1.5 text-muted hover:text-primary hover:bg-surface-2 rounded-lg transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Nav links */}
        <nav className="flex-1 px-2 py-3 space-y-0.5">
          {navItems.map(({ to, icon: Icon, label, badge }) => (
            <NavLink key={to} to={to}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? 'bg-accent/12 text-accent border border-accent/25 shadow-[inset_0_1px_0_rgba(255,200,130,0.08)]'
                    : 'text-muted hover:text-stone-200 hover:bg-surface-2'
                }`}
            >
              {({ isActive }) => (
                <>
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-accent' : ''}`} />
                  <span className="flex-1">{label}</span>
                  {badge != null && badge > 0 && (
                    <span className="w-4 h-4 rounded-full bg-accent text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                      {badge > 9 ? '9+' : badge}
                    </span>
                  )}
                  {isActive && !(badge != null && badge > 0) && <ChevronRight className="w-3 h-3 text-accent/70" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* User + sign out */}
        <div className="p-2 border-t border-border/70">
          {/* Clickable profile */}
          <button
            onClick={() => setShowProfile(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl mb-1.5 text-left hover:bg-surface-2/80 transition-colors"
            style={{ background: 'rgba(40,34,26,0.7)', border: '1px solid rgba(74,66,56,0.5)' }}
          >
            <div className="w-7 h-7 rounded-full bg-accent-gradient flex items-center justify-center shrink-0 shadow-glow-sm">
              <span className="text-white text-xs font-bold">{user?.name?.charAt(0)?.toUpperCase() ?? 'U'}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-primary text-xs font-medium truncate">{user?.name}</p>
              <p className="text-muted text-xs truncate">{user?.role}</p>
            </div>
          </button>
          <button onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-muted hover:text-red-400 hover:bg-red-500/8 text-sm transition-all">
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </div>
      </aside>

      {/* Main area */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header
          className="px-4 md:px-7 py-4 md:py-5 border-b border-border shrink-0 flex items-center gap-3"
          style={{
            background: 'linear-gradient(to bottom, rgba(24,20,16,0.92), rgba(20,16,12,0.80))',
            backdropFilter: 'blur(8px)',
          }}
        >
          <button
            onClick={() => setMenuOpen(true)}
            className="md:hidden p-1.5 text-muted hover:text-primary hover:bg-surface-2 rounded-lg transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-base md:text-lg font-semibold text-primary tracking-tight truncate">{title}</h1>
            {subtitle && <p className="text-muted text-xs mt-0.5 truncate">{subtitle}</p>}
          </div>
        </header>

        <div
          key={location.pathname}
          className={`flex-1 min-h-0 p-4 md:p-7 overflow-auto flex flex-col ${direction === 'down' ? 'animate-slide-down' : 'animate-slide-up'}`}
        >
          {children}
        </div>
      </main>

      {showProfile && user && (
        <ProfileModal user={user} isAdmin={isAdmin} onClose={() => setShowProfile(false)} />
      )}
    </div>
  )
}
