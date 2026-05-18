import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import { Monitor, Users, TicketCheck, Activity, Laptop, ChevronRight } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../contexts/AuthContext'

interface Stats {
  total_devices: number
  total_users: number
  closed_tickets: number
  active_sessions: number
  laptops: number
  desktops: number
}

export default function Dashboard() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [stats, setStats] = useState<Stats | null>(null)

  const role = user?.role ?? ''
  const canSeeSessions  = role === 'Admin' || role === 'IT Support'
  const canSeeInventory = role === 'Admin' || role === 'IT Support' || role === 'Network'

  useEffect(() => {
    api.get<Stats>('/devices/stats').then(({ data }) => setStats(data))
  }, [])

  const total      = stats?.total_devices ?? 0
  const laptopPct  = total > 0 ? Math.round((stats?.laptops  ?? 0) / total * 100) : 0
  const desktopPct = total > 0 ? Math.round((stats?.desktops ?? 0) / total * 100) : 0

  const devicesCard = (
    <>
      <div className="flex items-start justify-between mb-3">
        <p className="text-muted text-xs font-medium uppercase tracking-wide">Total Devices</p>
        <div className="w-10 h-10 rounded-xl bg-accent-gradient flex items-center justify-center shadow-glow-sm shrink-0">
          <Monitor className="w-5 h-5 text-white" />
        </div>
      </div>
      <p className="text-6xl font-bold text-accent leading-none">{stats?.total_devices ?? '—'}</p>
      <p className="text-muted text-sm mt-2">devices tracked across all sites</p>
      <div className="mt-auto pt-6 space-y-4">
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="flex items-center gap-2 text-muted"><Laptop className="w-3.5 h-3.5 text-accent" /> Laptops</span>
            <span className="text-primary font-semibold tabular-nums">{stats?.laptops ?? 0}</span>
          </div>
          <div className="w-full bg-surface-3 rounded-full h-1.5">
            <div className="bg-accent h-1.5 rounded-full transition-all duration-700" style={{ width: `${laptopPct}%` }} />
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="flex items-center gap-2 text-muted"><Monitor className="w-3.5 h-3.5 text-stone-400" /> Desktops</span>
            <span className="text-primary font-semibold tabular-nums">{stats?.desktops ?? 0}</span>
          </div>
          <div className="w-full bg-surface-3 rounded-full h-1.5">
            <div className="bg-stone-400 h-1.5 rounded-full transition-all duration-700" style={{ width: `${desktopPct}%` }} />
          </div>
        </div>
      </div>
      {canSeeInventory && (
        <div className="mt-4 flex items-center gap-1.5 text-xs text-accent/80 group-hover:text-accent transition-colors font-medium">
          View inventory <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
        </div>
      )}
    </>
  )

  return (
    <Layout title="Dashboard" subtitle="Overview of devices, users, and activity">
      <div className="grid grid-cols-1 sm:grid-cols-2 sm:grid-rows-2 gap-4 sm:flex-1 sm:min-h-0">

        {/* Total Devices */}
        {canSeeInventory ? (
          <button onClick={() => navigate('/inventory')}
            className="card p-6 flex flex-col text-left w-full group border-accent/30 bg-accent/5 hover:border-accent/50 transition-all cursor-pointer">
            {devicesCard}
          </button>
        ) : (
          <div className="card p-6 flex flex-col border-accent/30 bg-accent/5">
            {devicesCard}
          </div>
        )}

        {/* Employees */}
        <div className="card p-6 flex flex-col">
          <div className="flex items-start justify-between mb-3">
            <p className="text-muted text-xs font-medium uppercase tracking-wide">Employees</p>
            <div className="w-10 h-10 rounded-xl bg-surface-2 border border-border flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-muted" />
            </div>
          </div>
          <p className="text-6xl font-bold text-primary leading-none">{stats?.total_users ?? '—'}</p>
          <p className="text-muted text-sm mt-2">registered in system</p>
          <div className="mt-auto pt-6 space-y-2">
            {[
              { label: 'IT Support', color: 'bg-blue-400' },
              { label: 'Network',    color: 'bg-cyan-400' },
              { label: 'Odoo / ERP', color: 'bg-amber-400' },
              { label: 'Employee',   color: 'bg-stone-400' },
            ].map(({ label, color }) => (
              <div key={label} className="flex items-center gap-2 text-xs text-muted">
                <div className={`w-1.5 h-1.5 rounded-full ${color} shrink-0`} />
                {label}
              </div>
            ))}
          </div>
        </div>

        {/* Closed Tickets */}
        <button
          onClick={() => navigate('/tickets', { state: { view: 'analysis' } })}
          className="card p-6 flex flex-col text-left w-full group hover:border-emerald-500/30 transition-all cursor-pointer"
        >
          <div className="flex items-start justify-between mb-3">
            <p className="text-muted text-xs font-medium uppercase tracking-wide">Closed Tickets</p>
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/20 group-hover:border-emerald-500/40 group-hover:bg-emerald-500/20 flex items-center justify-center shrink-0 transition-all">
              <TicketCheck className="w-5 h-5 text-emerald-400" />
            </div>
          </div>
          <p className="text-6xl font-bold text-primary leading-none">{stats?.closed_tickets ?? '—'}</p>
          <p className="text-muted text-sm mt-2">resolved issues</p>
          <div className="mt-auto pt-6">
            <div className="flex items-center gap-1.5 text-xs text-emerald-400/80 group-hover:text-emerald-400 transition-colors font-medium">
              View analysis <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </div>
        </button>

        {/* Active Sessions */}
        {canSeeSessions ? (
          <button
            onClick={() => navigate('/sessions')}
            className="card p-6 flex flex-col text-left w-full group hover:border-accent/30 transition-all cursor-pointer"
          >
            <div className="flex items-start justify-between mb-3">
              <p className="text-muted text-xs font-medium uppercase tracking-wide">Active Sessions</p>
              <div className="w-10 h-10 rounded-xl bg-surface-2 border border-border group-hover:border-accent/30 group-hover:bg-accent/8 flex items-center justify-center shrink-0 transition-all">
                <Activity className="w-5 h-5 text-muted group-hover:text-accent transition-colors" />
              </div>
            </div>
            <p className="text-6xl font-bold text-primary leading-none">{stats?.active_sessions ?? '—'}</p>
            <p className="text-muted text-sm mt-2">users online (last 2h)</p>
            <div className="mt-auto pt-6">
              <div className="flex items-center gap-1.5 text-xs text-muted group-hover:text-accent transition-colors font-medium">
                View session details <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </div>
          </button>
        ) : (
          <div className="card p-6 flex flex-col">
            <div className="flex items-start justify-between mb-3">
              <p className="text-muted text-xs font-medium uppercase tracking-wide">Active Sessions</p>
              <div className="w-10 h-10 rounded-xl bg-surface-2 border border-border flex items-center justify-center shrink-0">
                <Activity className="w-5 h-5 text-muted" />
              </div>
            </div>
            <p className="text-6xl font-bold text-primary leading-none">{stats?.active_sessions ?? '—'}</p>
            <p className="text-muted text-sm mt-2">users online (last 2h)</p>
          </div>
        )}

      </div>
    </Layout>
  )
}
