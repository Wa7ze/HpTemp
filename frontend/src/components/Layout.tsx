import { NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useNavDirection } from '../contexts/NavigationContext'
import { Monitor, TicketCheck, LogOut, LayoutDashboard, Database, UserX, ChevronRight } from 'lucide-react'

interface LayoutProps { children: React.ReactNode; title: string; subtitle?: string }

export default function Layout({ children, title, subtitle }: LayoutProps) {
  const { user, logout, isAdmin } = useAuth()
  const direction = useNavDirection()
  const location = useLocation()

  const handleLogout = () => { logout(); window.location.href = '/login' }

  const navItems = [
    ...(isAdmin ? [
      { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard'  },
      { to: '/inventory', icon: Database,         label: 'Inventory'  },
      { to: '/clearances',icon: UserX,            label: 'Clearances' },
    ] : []),
    { to: '/tickets', icon: TicketCheck, label: 'Tickets' },
  ]

  return (
    <div className="flex min-h-screen bg-bg">
      <aside className="w-56 shrink-0 flex flex-col bg-surface border-r border-border">
        <div className="flex items-center gap-3 px-4 py-5 border-b border-border">
          <div className="w-8 h-8 rounded-xl bg-accent-gradient flex items-center justify-center shadow-glow-sm">
            <Monitor className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="font-semibold text-primary text-sm">IT Portal</p>
            <p className="text-muted text-xs">Helpdesk & Inventory</p>
          </div>
        </div>

        <nav className="flex-1 px-2 py-3 space-y-0.5">
          {navItems.map(({ to, icon: Icon, label }) => (
            <NavLink key={to} to={to}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                  isActive ? 'bg-accent/12 text-accent border border-accent/20' : 'text-muted hover:text-primary hover:bg-surface-2'
                }`}
            >
              {({ isActive }) => (
                <>
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-accent' : ''}`} />
                  <span className="flex-1">{label}</span>
                  {isActive && <ChevronRight className="w-3 h-3 text-accent" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-2 border-t border-border">
          <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-surface-2 mb-1.5">
            <div className="w-7 h-7 rounded-full bg-accent-gradient flex items-center justify-center shrink-0">
              <span className="text-white text-xs font-bold">{user?.name?.charAt(0)?.toUpperCase() ?? 'U'}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-primary text-xs font-medium truncate">{user?.name}</p>
              <p className="text-muted text-xs">{user?.role}</p>
            </div>
          </div>
          <button onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-muted hover:text-red-400 hover:bg-red-500/8 text-sm transition-all">
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="px-7 py-5 border-b border-border bg-surface/60 shrink-0">
          <h1 className="text-lg font-semibold text-primary">{title}</h1>
          {subtitle && <p className="text-muted text-xs mt-0.5">{subtitle}</p>}
        </header>
        <div key={location.pathname}
          className={`flex-1 p-7 overflow-auto ${direction === 'down' ? 'animate-slide-down' : 'animate-slide-up'}`}>
          {children}
        </div>
      </main>
    </div>
  )
}
