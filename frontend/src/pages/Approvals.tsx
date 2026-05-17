import { useEffect, useState } from 'react'
import Layout from '../components/Layout'
import { CheckCircle2, XCircle, Clock, Loader2 } from 'lucide-react'
import api from '../lib/api'
import { formatDistanceToNow } from 'date-fns'

interface TicketUser { id: number; name: string; email: string; role?: string }
interface Ticket {
  id: number; title: string; description: string; assigned_to: string
  priority: string; creator: TicketUser | null; approval_status: string | null
  created_at: string
}

export default function Approvals() {
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [loading, setLoading] = useState(true)
  const [acting, setActing] = useState<number | null>(null)

  const load = () => {
    setLoading(true)
    api.get<Ticket[]>('/tickets/approvals/my')
      .then(({ data }) => setTickets(data))
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  const act = async (id: number, action: 'approve' | 'reject') => {
    setActing(id)
    try {
      await api.patch(`/tickets/${id}/approve`, { action })
      setTickets(t => t.filter(tk => tk.id !== id))
    } finally { setActing(null) }
  }

  return (
    <Layout title="Pending Approvals" subtitle="Tickets waiting for your approval">
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
        </div>
      ) : tickets.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <CheckCircle2 className="w-12 h-12 text-emerald-400/40" />
          <p className="text-primary font-medium">All caught up</p>
          <p className="text-muted text-sm">No tickets are waiting for your approval</p>
        </div>
      ) : (
        <div className="space-y-3">
          {tickets.map(t => (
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
                    onClick={() => act(t.id, 'reject')}
                    disabled={acting === t.id}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm text-red-400 bg-red-500/8 border border-red-500/20 hover:bg-red-500/15 transition-colors disabled:opacity-50"
                  >
                    {acting === t.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                    Reject
                  </button>
                  <button
                    onClick={() => act(t.id, 'approve')}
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
      )}
    </Layout>
  )
}
