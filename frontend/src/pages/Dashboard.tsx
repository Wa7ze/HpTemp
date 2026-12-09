import { useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import { Monitor, Users, TicketCheck, Activity, Laptop, ChevronRight } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLang } from '../i18n'
import { roleLabel } from '../lib/labels'
import { useStats } from '../lib/queries'
import { motion } from 'framer-motion'
import { DashboardSkeleton } from '../components/ui/Skeleton'
import Count from '../components/ui/Count'
import { useSkeleton, itemVariants, EASE, dur } from '../lib/motion'

// Each tile rises in after the other; the inner card tilts toward the mouse
const Tile = ({ i, children }: { i: number; children: React.ReactNode }) => (
  <motion.div className="flex min-h-0" variants={itemVariants} custom={i} initial="hidden" animate="show">{children}</motion.div>
)

export default function Dashboard() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { t, lang } = useLang()
  const { data: stats, isLoading } = useStats()
  const loading = useSkeleton(isLoading)

  const role = user?.role ?? ''
  const canSeeSessions  = role === 'Admin' || role === 'IT Support'
  const canSeeInventory = role === 'Admin' || role === 'IT Support' || role === 'Network'

  const total      = stats?.total_devices ?? 0
  const laptopPct  = total > 0 ? Math.round((stats?.laptops  ?? 0) / total * 100) : 0
  const desktopPct = total > 0 ? Math.round((stats?.desktops ?? 0) / total * 100) : 0

  // Big number that counts up from zero
  const Num = ({ v, accent }: { v?: number; accent?: boolean }) =>
    <p className={`text-6xl font-bold leading-none tabular ${accent ? 'text-accent' : 'text-primary'}`}>{v == null ? '—' : <Count value={v} />}</p>

  const Head = ({ label, icon }: { label: string; icon: React.ReactNode }) => (
    <div className="flex items-start justify-between mb-3">
      <p className="text-muted text-xs font-semibold uppercase tracking-wide">{label}</p>
      {icon}
    </div>
  )
  const Link = ({ label, cls = 'text-accent/80 group-hover:text-accent' }: { label: string; cls?: string }) => (
    <div className={`flex items-center gap-1.5 text-xs font-medium transition-colors ${cls}`}>
      {label} <ChevronRight className="w-3.5 h-3.5 rtl:-scale-x-100 transition-transform group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
    </div>
  )
  const Bar = ({ icon, label, value, pct, color }: { icon: React.ReactNode; label: string; value: number; pct: number; color: string }) => (
    <div>
      <div className="flex items-center justify-between text-xs mb-1.5">
        <span className="flex items-center gap-2 text-muted">{icon} {label}</span>
        <span className="text-primary font-semibold tabular">{value}</span>
      </div>
      <div className="w-full bg-surface-3 rounded-full h-1.5">
        <motion.div className={`${color} h-1.5 rounded-full`} initial={{ width: 0 }} animate={{ width: `${pct}%` }}
          transition={{ duration: dur(0.9), ease: EASE, delay: dur(0.25) }} />
      </div>
    </div>
  )

  const devicesCard = (
    <>
      <Head label={t('dash.totalDevices')} icon={
        <div className="w-10 h-10 rounded-xl bg-accent-gradient flex items-center justify-center shrink-0"><Monitor className="w-5 h-5 text-white" /></div>} />
      <Num v={stats?.total_devices} accent />
      <p className="text-muted text-sm mt-2">{t('dash.devicesTracked')}</p>
      <div className="mt-auto pt-6 space-y-4">
        <Bar icon={<Laptop className="w-3.5 h-3.5 text-accent" />} label={t('dash.laptops')} value={stats?.laptops ?? 0} pct={laptopPct} color="bg-accent" />
        <Bar icon={<Monitor className="w-3.5 h-3.5 text-stone-400" />} label={t('dash.desktops')} value={stats?.desktops ?? 0} pct={desktopPct} color="bg-stone-400" />
      </div>
      {canSeeInventory && <div className="mt-4"><Link label={t('dash.viewInventory')} /></div>}
    </>
  )

  const sessionsBody = (
    <>
      <Head label={t('dash.activeSessions')} icon={
        <div className="w-10 h-10 rounded-xl bg-surface-2 border border-border flex items-center justify-center shrink-0 transition-colors group-hover:border-accent/30">
          <Activity className="w-5 h-5 text-muted group-hover:text-accent transition-colors" />
        </div>} />
      <Num v={stats?.active_sessions} />
      <p className="text-muted text-sm mt-2">{t('dash.usersOnline')}</p>
      {canSeeSessions && <div className="mt-auto pt-6"><Link label={t('dash.viewSessions')} cls="text-muted group-hover:text-accent" /></div>}
    </>
  )

  const card = 'card p-6 flex flex-col text-start w-full flex-1'

  return (
    <Layout title={t('dash.title')} subtitle={t('dash.subtitle')}>
      {loading ? <DashboardSkeleton /> : (
      <div className="grid grid-cols-1 sm:grid-cols-2 sm:grid-rows-2 gap-4 sm:flex-1 sm:min-h-0">
        <Tile i={0}>
        {canSeeInventory ? (
          <button onClick={() => navigate('/inventory')} data-tilt className={`${card} group border-accent/30 bg-accent/5 hover:border-accent/50 transition-colors`}>{devicesCard}</button>
        ) : (
          <div data-tilt className={`${card} border-accent/30 bg-accent/5`}>{devicesCard}</div>
        )}
        </Tile>

        <Tile i={1}>
        <div data-tilt className={card}>
          <Head label={t('dash.employees')} icon={
            <div className="w-10 h-10 rounded-xl bg-surface-2 border border-border flex items-center justify-center shrink-0"><Users className="w-5 h-5 text-muted" /></div>} />
          <Num v={stats?.total_users} />
          <p className="text-muted text-sm mt-2">{t('dash.registered')}</p>
          <div className="mt-auto pt-6 space-y-2">
            {[
              { label: roleLabel('IT Support', lang), color: 'bg-blue-400' },
              { label: roleLabel('Network', lang),    color: 'bg-cyan-400' },
              { label: `${roleLabel('Odoo', lang)} / ${roleLabel('ERP', lang)}`, color: 'bg-amber-400' },
              { label: roleLabel('Employee', lang),   color: 'bg-stone-400' },
            ].map(({ label, color }) => (
              <div key={label} className="flex items-center gap-2 text-xs text-muted">
                <span className={`w-1.5 h-1.5 rounded-full ${color} shrink-0`} />{label}
              </div>
            ))}
          </div>
        </div>
        </Tile>

        <Tile i={2}>
        <button data-tilt onClick={() => navigate('/tickets', { state: { view: 'analysis' } })} className={`${card} group hover:border-emerald-500/30 transition-colors`}>
          <Head label={t('dash.closedTickets')} icon={
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/20 group-hover:border-emerald-500/40 flex items-center justify-center shrink-0 transition-colors">
              <TicketCheck className="w-5 h-5 text-emerald-400" />
            </div>} />
          <Num v={stats?.closed_tickets} />
          <p className="text-muted text-sm mt-2">{t('dash.resolved')}</p>
          <div className="mt-auto pt-6"><Link label={t('dash.viewAnalysis')} cls="text-emerald-400/80 group-hover:text-emerald-300" /></div>
        </button>
        </Tile>

        <Tile i={3}>
        {canSeeSessions ? (
          <button data-tilt onClick={() => navigate('/sessions')} className={`${card} group hover:border-accent/30 transition-colors`}>{sessionsBody}</button>
        ) : (
          <div data-tilt className={card}>{sessionsBody}</div>
        )}
        </Tile>
      </div>
      )}
    </Layout>
  )
}
