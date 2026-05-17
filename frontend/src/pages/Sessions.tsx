import { useEffect, useState } from 'react'
import Layout from '../components/Layout'
import { Activity, Clock, UserMinus, RefreshCw } from 'lucide-react'
import api from '../lib/api'
import { format, formatDistanceToNow } from 'date-fns'

interface SessionUser {
  id: number
  name: string
  email: string
  role: string
  last_login: string | null
  created_at: string | null
}

const ROLE_STYLE: Record<string, string> = {
  'Admin':      'bg-violet-500/15 text-violet-400 border border-violet-500/25',
  'IT Support': 'bg-blue-500/15 text-blue-400 border border-blue-500/25',
  'Network':    'bg-cyan-500/15 text-cyan-400 border border-cyan-500/25',
  'Odoo':       'bg-amber-500/15 text-amber-400 border border-amber-500/25',
  'ERP':        'bg-yellow-500/15 text-yellow-400 border border-yellow-500/25',
}
const roleStyle = (role: string) => ROLE_STYLE[role] ?? 'bg-surface-2 text-muted border border-border'

const CUTOFF_MS = 8 * 3600 * 1000

export default function Sessions() {
  const [users, setUsers] = useState<SessionUser[]>([])
  const [loading, setLoading] = useState(true)
  const [lastRefresh, setLastRefresh] = useState(new Date())

  const load = () => {
    setLoading(true)
    api.get<SessionUser[]>('/users')
      .then(({ data }) => { setUsers(data); setLastRefresh(new Date()) })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
    const id = setInterval(load, 60_000)
    return () => clearInterval(id)
  }, [])

  const now = Date.now()
  const cutoff = new Date(now - CUTOFF_MS)

  const active   = users.filter(u => u.last_login && new Date(u.last_login) > cutoff)
  const inactive = users.filter(u => u.last_login && new Date(u.last_login) <= cutoff)
  const never    = users.filter(u => !u.last_login)

  const UserCard = ({ user, status }: { user: SessionUser; status: 'active' | 'inactive' | 'never' }) => (
    <div className="card p-4 flex items-center gap-3">
      <div className={`w-2 h-2 rounded-full shrink-0 ${
        status === 'active'
          ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.55)]'
          : status === 'inactive'
          ? 'bg-stone-500'
          : 'bg-red-500/60'
      }`} />
      <div className="w-9 h-9 rounded-full bg-accent-gradient flex items-center justify-center shrink-0 shadow-glow-sm">
        <span className="text-white text-sm font-bold">{user.name.charAt(0).toUpperCase()}</span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap mb-0.5">
          <p className="text-primary text-sm font-medium">{user.name}</p>
          <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${roleStyle(user.role)}`}>
            {user.role}
          </span>
        </div>
        <p className="text-muted text-xs truncate">{user.email}</p>
      </div>
      <div className="text-right shrink-0">
        {user.last_login ? (
          <div>
            {status === 'active' && (
              <p className="text-xs font-medium text-emerald-400 mb-0.5">Online</p>
            )}
            <p className={`text-xs tabular-nums ${status === 'active' ? 'text-muted' : 'text-primary'}`}>
              {status === 'active'
                ? format(new Date(user.last_login), 'h:mm aa')
                : format(new Date(user.last_login), 'MMM d · h:mm aa')}
            </p>
          </div>
        ) : (
          <span className="text-xs text-red-400/70">Never</span>
        )}
      </div>
    </div>
  )

  type SectionStatus = 'active' | 'inactive' | 'never'
  const Section = ({
    title, list, status, iconBg, icon,
  }: { title: string; list: SessionUser[]; status: SectionStatus; iconBg: string; icon: React.ReactNode }) => (
    <div>
      <div className="flex items-center gap-2.5 mb-3">
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${iconBg}`}>{icon}</div>
        <h2 className="text-sm font-semibold text-primary">{title}</h2>
        <span className="text-xs text-muted bg-surface-2 border border-border rounded-full px-2.5 py-0.5">
          {list.length}
        </span>
      </div>
      {list.length === 0 ? (
        <div className="card p-5 text-center text-muted text-sm">None</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
          {list.map(u => <UserCard key={u.id} user={u} status={status} />)}
        </div>
      )}
    </div>
  )

  return (
    <Layout title="Sessions" subtitle="User activity and login status · auto-refreshes every minute">

      {/* Summary strip */}
      <div className="grid grid-cols-3 gap-4 mb-7">
        <div className="card p-4 flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.55)] shrink-0" />
          <div>
            <p className="text-muted text-xs">Active now</p>
            <p className="text-primary font-bold text-2xl leading-none mt-0.5">{active.length}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full bg-stone-500 shrink-0" />
          <div>
            <p className="text-muted text-xs">Inactive</p>
            <p className="text-primary font-bold text-2xl leading-none mt-0.5">{inactive.length}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full bg-red-500/60 shrink-0" />
          <div>
            <p className="text-muted text-xs">Never logged in</p>
            <p className="text-primary font-bold text-2xl leading-none mt-0.5">{never.length}</p>
          </div>
        </div>
      </div>

      {loading && users.length === 0 ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="space-y-8">
          <Section
            title="Active — logged in within last 8h"
            list={active}
            status="active"
            iconBg="bg-emerald-500/15 text-emerald-400"
            icon={<Activity className="w-3.5 h-3.5" />}
          />
          <Section
            title="Inactive — previously logged in"
            list={inactive}
            status="inactive"
            iconBg="bg-surface-2 text-muted"
            icon={<Clock className="w-3.5 h-3.5" />}
          />
          <Section
            title="Never logged in"
            list={never}
            status="never"
            iconBg="bg-red-500/10 text-red-400"
            icon={<UserMinus className="w-3.5 h-3.5" />}
          />
        </div>
      )}

      <div className="flex items-center gap-1.5 text-muted text-xs mt-8 pt-4 border-t border-border">
        <RefreshCw className="w-3 h-3" />
        Last updated {formatDistanceToNow(lastRefresh, { addSuffix: true })}
      </div>
    </Layout>
  )
}
