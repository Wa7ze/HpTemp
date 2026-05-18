import { useEffect, useState } from 'react'
import Layout from '../components/Layout'
import { CheckCircle2, XCircle, Clock, Loader2, History, X } from 'lucide-react'
import api from '../lib/api'
import { formatDistanceToNow, format } from 'date-fns'

interface TicketUser { id: number; name: string; email: string; role?: string }
interface Ticket {
  id: number; title: string; description: string; assigned_to: string
  priority: string; creator: TicketUser | null; approval_status: string | null
  approval_resolved_at: string | null; resolution_notes: string | null
  created_at: string
}

type Tab = 'pending' | 'history'

export default function Approvals() {
  const [tab, setTab] = useState<Tab>('pending')
  const [pending, setPending]   = useState<Ticket[]>([])
  const [history, setHistory]   = useState<Ticket[]>([])
  const [loading, setLoading]   = useState(true)
  const [acting, setActing]     = useState<number | null>(null)

  // Denial reason modal state
  const [denyTarget, setDenyTarget] = useState<Ticket | null>(null)
  const [denyReason, setDenyReason] = useState('')
  const [denyLoading, setDenyLoading] = useState(false)

  const load = () => {
    setLoading(true)
    Promise.all([
      api.get<Ticket[]>('/tickets/approvals/my'),
      api.get<Ticket[]>('/tickets/approvals/history'),
    ]).then(([{ data: p }, { data: h }]) => {
      setPending(p)
      setHistory(h)
    }).finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  const approve = async (id: number) => {
    setActing(id)
    try {
      await api.patch(`/tickets/${id}/approve`, { action: 'approve' })
      setPending(t => t.filter(tk => tk.id !== id))
      load()
    } finally { setActing(null) }
  }

  const openDeny = (ticket: Ticket) => {
    setDenyTarget(ticket)
    setDenyReason('')
  }

  const confirmDeny = async () => {
    if (!denyTarget) return
    setDenyLoading(true)
    try {
      await api.patch(`/tickets/${denyTarget.id}/approve`, {
        action: 'reject',
        reason: denyReason.trim() || undefined,
      })
      setPending(t => t.filter(tk => tk.id !== denyTarget.id))
      setDenyTarget(null)
      load()
    } finally { setDenyLoading(false) }
  }

  const tabClass = (t: Tab) =>
    `flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-all border-b-2 -mb-px ${
      tab === t ? 'text-accent border-accent' : 'text-muted border-transparent hover:text-primary hover:border-border'
    }`

  return (
    <Layout title="Approvals" subtitle="Tickets waiting for or resolved by your approval">

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-border mb-5 shrink-0">
        <button onClick={() => setTab('pending')} className={tabClass('pending')}>
          <Clock className="w-3.5 h-3.5" />
          Pending
          {pending.length > 0 && (
            <span className="ml-1 w-4 h-4 rounded-full bg-amber-500/20 text-amber-400 text-[9px] font-bold flex items-center justify-center">
              {pending.length}
            </span>
          )}
        </button>
        <button onClick={() => setTab('history')} className={tabClass('history')}>
          <History className="w-3.5 h-3.5" />
          History
          {history.length > 0 && (
            <span className="ml-1 text-xs text-muted bg-surface-2 border border-border rounded-full px-1.5">
              {history.length}
            </span>
          )}
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
        </div>
      ) : tab === 'pending' ? (
        pending.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-400/40" />
            <p className="text-primary font-medium">All caught up</p>
            <p className="text-muted text-sm">No tickets are waiting for your approval</p>
          </div>
        ) : (
          <div className="space-y-3">
            {pending.map(t => (
              <div key={t.id} className="card p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                      <span className="text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                        <Clock className="w-2.5 h-2.5" /> Pending
                      </span>
                      <span className="text-[10px] text-muted bg-surface-2 border border-border px-2 py-0.5 rounded-full">{t.assigned_to}</span>
                      {t.priority === 'Urgent' && (
                        <span className="text-[10px] text-red-400 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-full">Urgent</span>
                      )}
                    </div>
                    <p className="text-primary font-semibold">{t.title}</p>
                    <p className="text-muted text-sm mt-1 line-clamp-2">{t.description}</p>
                    <div className="flex items-center gap-3 mt-2 text-xs text-muted">
                      {t.creator && <span>by {t.creator.name}</span>}
                      <span>{t.created_at ? formatDistanceToNow(new Date(t.created_at), { addSuffix: true }) : ''}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => openDeny(t)}
                      disabled={acting === t.id}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm text-red-400 bg-red-500/8 border border-red-500/20 hover:bg-red-500/15 transition-colors disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Deny
                    </button>
                    <button
                      onClick={() => approve(t.id)}
                      disabled={acting === t.id}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm text-emerald-400 bg-emerald-500/8 border border-emerald-500/20 hover:bg-emerald-500/15 transition-colors disabled:opacity-50"
                    >
                      {acting === t.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                      Approve
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        /* History tab */
        history.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <History className="w-12 h-12 text-muted/30" />
            <p className="text-muted text-sm">No resolved approvals yet</p>
          </div>
        ) : (
          <div className="space-y-3">
            {history.map(t => {
              const approved = t.approval_status === 'approved'
              return (
                <div key={t.id} className="card p-5">
                  <div className="flex items-start gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                        {approved ? (
                          <span className="text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                            <CheckCircle2 className="w-2.5 h-2.5" /> Approved
                          </span>
                        ) : (
                          <span className="text-[10px] text-red-400 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                            <XCircle className="w-2.5 h-2.5" /> Denied
                          </span>
                        )}
                        <span className="text-[10px] text-muted bg-surface-2 border border-border px-2 py-0.5 rounded-full">{t.assigned_to}</span>
                      </div>
                      <p className="text-primary font-semibold">{t.title}</p>
                      <p className="text-muted text-sm mt-1 line-clamp-2">{t.description}</p>
                      {!approved && t.resolution_notes && (
                        <p className="text-red-400/80 text-xs mt-1.5 italic">Reason: {t.resolution_notes}</p>
                      )}
                      <div className="flex items-center gap-3 mt-2 text-xs text-muted">
                        {t.creator && <span>by {t.creator.name}</span>}
                        {t.approval_resolved_at && (
                          <span>resolved {format(new Date(t.approval_resolved_at), 'MMM d, yyyy')}</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )
      )}

      {/* Denial reason modal */}
      {denyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="card w-full max-w-sm p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-primary">Deny Ticket</h2>
              <button onClick={() => setDenyTarget(null)} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-muted text-sm mb-1 font-medium">{denyTarget.title}</p>
            <p className="text-muted text-xs mb-4">Provide a reason for denying this approval request (optional).</p>
            <textarea
              value={denyReason}
              onChange={e => setDenyReason(e.target.value)}
              rows={3}
              className="input text-sm w-full resize-none mb-4"
              placeholder="Reason for denial…"
            />
            <div className="flex gap-3">
              <button onClick={() => setDenyTarget(null)} className="btn-ghost flex-1 border border-border text-sm">Cancel</button>
              <button
                onClick={confirmDeny}
                disabled={denyLoading}
                className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 border border-red-500/30 text-sm transition-colors disabled:opacity-50"
              >
                {denyLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                {denyLoading ? 'Denying…' : 'Confirm Deny'}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
