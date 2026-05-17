import { useEffect, useState } from 'react'
import Layout from '../components/Layout'
import { History, ChevronDown, ChevronUp, RotateCcw, Star } from 'lucide-react'
import api from '../lib/api'
import { format } from 'date-fns'

interface LogUser {
  id: number
  name: string
  email: string
  role: string
}

interface InfoLog {
  id: number
  user_id: number
  changed_by_id: number | null
  field_name: string
  old_value: string | null
  new_value: string | null
  is_first_login: boolean
  created_at: string | null
  user: LogUser | null
  changed_by: LogUser | null
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  email: 'Email',
  ext_num: 'Extension No.',
  employee_num: 'Employee No.',
  ip_address: 'IP Address',
}

export default function InfoUpdates() {
  const [logs, setLogs] = useState<InfoLog[]>([])
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<number | null>(null)
  const [reverting, setReverting] = useState<number | null>(null)
  const [revertError, setRevertError] = useState<Record<number, string>>({})

  const load = () => {
    setLoading(true)
    api.get<InfoLog[]>('/users/info-logs')
      .then(({ data }) => setLogs(data))
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  const handleRevert = async (log: InfoLog) => {
    if (!log.old_value && log.field_name !== 'ip_address' && log.field_name !== 'ext_num') return
    setReverting(log.id); setRevertError(e => ({ ...e, [log.id]: '' }))
    try {
      await api.post(`/users/info-logs/${log.id}/revert`)
      load()
    } catch (e: any) {
      setRevertError(prev => ({ ...prev, [log.id]: e.response?.data?.detail ?? 'Revert failed' }))
    } finally {
      setReverting(null)
    }
  }

  const grouped = logs.reduce<Record<number, InfoLog[]>>((acc, log) => {
    const uid = log.user_id
    if (!acc[uid]) acc[uid] = []
    acc[uid].push(log)
    return acc
  }, {})

  return (
    <Layout title="Info Updates" subtitle="Track all user profile changes">
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
        </div>
      ) : logs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-muted">
          <History className="w-10 h-10 mb-3 opacity-30" />
          <p className="text-sm">No profile updates recorded yet</p>
        </div>
      ) : (
        <div className="space-y-3">
          {Object.entries(grouped).map(([, userLogs]) => {
            const user = userLogs[0].user
            const hasFirstLogin = userLogs.some(l => l.is_first_login)
            const isExpanded = expanded === Number(userLogs[0].user_id)

            return (
              <div key={userLogs[0].user_id} className="card overflow-hidden">
                {/* User header — click to expand */}
                <button
                  onClick={() => setExpanded(isExpanded ? null : Number(userLogs[0].user_id))}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-surface-2/60 transition-colors text-left"
                >
                  <div className="w-8 h-8 rounded-full bg-accent-gradient flex items-center justify-center shrink-0 shadow-glow-sm">
                    <span className="text-white text-xs font-bold">{user?.name?.charAt(0)?.toUpperCase() ?? '?'}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-primary text-sm font-medium">{user?.name ?? '—'}</p>
                      {hasFirstLogin && (
                        <span className="flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/25">
                          <Star className="w-2.5 h-2.5" /> First login
                        </span>
                      )}
                    </div>
                    <p className="text-muted text-xs truncate">{user?.email ?? ''}</p>
                  </div>
                  <span className="text-xs text-muted bg-surface-2 border border-border rounded-full px-2 py-0.5 shrink-0">
                    {userLogs.length} update{userLogs.length !== 1 ? 's' : ''}
                  </span>
                  {isExpanded
                    ? <ChevronUp className="w-4 h-4 text-muted shrink-0" />
                    : <ChevronDown className="w-4 h-4 text-muted shrink-0" />}
                </button>

                {/* Expanded log entries */}
                {isExpanded && (
                  <div className="border-t border-border divide-y divide-border/40">
                    {userLogs.map(log => (
                      <div key={log.id} className="px-4 py-3 flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-medium text-primary">
                              {FIELD_LABELS[log.field_name] ?? log.field_name}
                            </span>
                            {log.is_first_login && (
                              <span className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/25">
                                <Star className="w-2.5 h-2.5" /> First login
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-muted line-through">{log.old_value ?? '—'}</span>
                            <span className="text-muted">→</span>
                            <span className="text-emerald-400 font-medium">{log.new_value ?? '—'}</span>
                          </div>
                          <div className="flex items-center gap-2 mt-1 text-[11px] text-muted">
                            {log.created_at && <span>{format(new Date(log.created_at), 'MMM d, yyyy · h:mm aa')}</span>}
                            {log.changed_by && log.changed_by.id !== log.user_id && (
                              <span>· by {log.changed_by.name}</span>
                            )}
                          </div>
                          {revertError[log.id] && (
                            <p className="text-red-400 text-xs mt-1">{revertError[log.id]}</p>
                          )}
                        </div>
                        <button
                          onClick={() => handleRevert(log)}
                          disabled={reverting === log.id}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-muted hover:text-primary hover:bg-surface-2 border border-border transition-colors disabled:opacity-50 shrink-0"
                          title="Revert this change"
                        >
                          <RotateCcw className={`w-3 h-3 ${reverting === log.id ? 'animate-spin' : ''}`} />
                          Revert
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </Layout>
  )
}
