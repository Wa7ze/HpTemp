import { useState, lazy, Suspense } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useAuth } from '../contexts/AuthContext'
import { useNavDirection } from '../contexts/NavigationContext'
import {
  Monitor, TicketCheck, LogOut, LayoutDashboard, Database, UserX,
  Activity, ChevronRight, Menu, X, ClipboardList, ShieldCheck,
} from 'lucide-react'
import { useLang, type TKey } from '../i18n'
import { roleLabel } from '../lib/labels'
import { useApprovalsMy } from '../lib/queries'
import LanguageToggle from './LanguageToggle'
import { Avatar, CountBadge } from './ui/misc'

const ProfileModal = lazy(() => import('./ProfileModal'))

interface LayoutProps { children: React.ReactNode; title: string; subtitle?: string; actions?: React.ReactNode }

export default function Layout({ children, title, subtitle, actions }: LayoutProps) {
  const { user, logout, isAdmin, isDemo, can } = useAuth()
  const { t, lang } = useLang()
  const direction = useNavDirection()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  // Shared with the Tickets page through the query cache — one request, not two
  const { data: pending } = useApprovalsMy()
  const pendingApprovals = pending?.length ?? 0

  const handleLogout = () => { logout(); if (!isDemo) window.location.href = '/login' }

  const navItems: { to: string; icon: typeof Monitor; label: TKey; badge?: number }[] = [
    ...(can('dashboard.view') ? [{ to: '/dashboard', icon: LayoutDashboard, label: 'nav.dashboard' as TKey }] : []),
    ...(can('inventory.view') ? [
      { to: '/inventory',  icon: Database, label: 'nav.inventory' as TKey },
      { to: '/clearances', icon: UserX,    label: 'nav.clearances' as TKey },
    ] : []),
    ...(can('sessions.view') ? [{ to: '/sessions', icon: Activity, label: 'nav.sessions' as TKey }] : []),
    ...(can('info_updates.view') ? [{ to: '/info-updates', icon: ClipboardList, label: 'nav.infoUpdates' as TKey }] : []),
    ...(can('access.manage') ? [{ to: '/access', icon: ShieldCheck, label: 'nav.access' as TKey }] : []),
    { to: '/tickets', icon: TicketCheck, label: 'nav.tickets', badge: pendingApprovals || undefined },
  ]

  return (
    <div className="flex h-screen overflow-hidden">

      {menuOpen && (
        <div className="fixed inset-0 bg-black/60 z-30 md:hidden animate-fade-in" onClick={() => setMenuOpen(false)} />
      )}

      <aside
        className={`
          fixed inset-y-0 start-0 z-40 w-64 flex flex-col border-e border-border
          transition-transform duration-200
          shadow-[2px_0_24px_rgba(0,0,0,0.40)] rtl:shadow-[-2px_0_24px_rgba(0,0,0,0.40)]
          ${menuOpen ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full'}
          md:relative md:w-56 md:shrink-0 md:translate-x-0 md:rtl:translate-x-0
        `}
        style={{ background: 'linear-gradient(180deg, #1C1814 0%, #171410 60%, #131008 100%)' }}
      >
        {/* Logo */}
        <div className="flex items-center gap-3 px-4 py-5 border-b border-border/70">
          <div className="w-8 h-8 rounded-xl bg-accent-gradient flex items-center justify-center shrink-0">
            <Monitor className="w-4 h-4 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-primary text-sm">{t('app.name')}</p>
            <p className="text-muted text-xs truncate">{t('app.tagline')}</p>
          </div>
          <button onClick={() => setMenuOpen(false)} className="md:hidden icon-btn w-8 h-8" aria-label={t('common.close')}>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Nav links */}
        <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto">
          {navItems.map(({ to, icon: Icon, label, badge }) => (
            <NavLink key={to} to={to}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `nav-item relative isolate flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 ${
                  isActive ? 'text-accent' : 'text-muted hover:text-stone-200 hover:bg-surface-2'
                }`}
            >
              {({ isActive }) => (
                <>
                  {/* The highlight glides from the previous page's link to this one */}
                  {isActive && (
                    <motion.span layoutId="nav-active" aria-hidden
                      className="absolute inset-0 -z-10 rounded-xl bg-accent/12 border border-accent/25"
                      transition={{ type: 'spring', stiffness: 420, damping: 36 }} />
                  )}
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-accent' : ''}`} />
                  <span className="nav-label flex-1">{t(label)}</span>
                  {badge != null && badge > 0 && <CountBadge n={badge} />}
                  {isActive && !(badge != null && badge > 0) && <ChevronRight className="w-3.5 h-3.5 text-accent/70 rtl:-scale-x-100" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Language, profile, sign out */}
        <div className="p-2 border-t border-border/70 space-y-1.5">
          <LanguageToggle />
          <button
            onClick={() => setShowProfile(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-start bg-surface-2/70 border border-border/70 hover:bg-surface-3 transition-colors"
          >
            <Avatar name={user?.name} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-primary text-xs font-medium truncate"><span dir="auto">{user?.name}</span></p>
              <p className="text-muted text-xs truncate">{roleLabel(user?.role, lang)}</p>
            </div>
          </button>
          <button onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-muted hover:text-red-400 hover:bg-red-500/8 text-sm transition-colors">
            <LogOut className="w-4 h-4 rtl:-scale-x-100" /> {t('nav.signOut')}
          </button>
        </div>
      </aside>

      {/* Main area */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header
          className="px-4 md:px-7 py-4 md:py-5 border-b border-border shrink-0 flex items-center gap-3"
          style={{ background: 'linear-gradient(to bottom, rgba(24,20,16,0.92), rgba(20,16,12,0.80))' }}
        >
          <button onClick={() => setMenuOpen(true)} className="md:hidden icon-btn" aria-label={t('nav.openMenu')}>
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-base md:text-lg font-semibold text-primary truncate">{title}</h1>
            {subtitle && <p className="text-muted text-xs mt-0.5 truncate">{subtitle}</p>}
          </div>
          {actions}
        </header>

        <div
          key={location.pathname}
          className={`flex-1 min-h-0 p-4 md:p-7 overflow-auto flex flex-col ${direction === 'down' ? 'animate-slide-down' : 'animate-slide-up'}`}
        >
          {children}
        </div>
      </main>

      {showProfile && user && (
        <Suspense fallback={null}>
          <ProfileModal user={user} isAdmin={isAdmin} onClose={() => setShowProfile(false)} />
        </Suspense>
      )}
    </div>
  )
}
