import { Fragment, useEffect, useState } from 'react'
import Layout from '../components/Layout'
import NewTicketModal from '../components/NewTicketModal'
import CloseTicketModal from '../components/CloseTicketModal'
import { useAuth } from '../contexts/AuthContext'
import { Plus, TicketCheck, Clock, ChevronDown, ChevronUp, Wifi, HardDrive, Layers, CheckCircle2, User } from 'lucide-react'
import api from '../lib/api'
import { formatDistanceToNow } from 'date-fns'

interface TicketUser { id: number; name: string; email: string }

interface Ticket {
  id: number
  title: string
  description: string
  status: string
  assigned_to: string
  resolution_notes: string | null
  creator_id: number
  closed_by: number | null
  created_at: string
  updated_at: string | null
  creator: TicketUser | null
  closer: TicketUser | null
}

const categoryIcon = (cat: string) => {
  if (cat === 'Network') return <Wifi className="w-3.5 h-3.5" />
  if (cat === 'ERP') return <HardDrive className="w-3.5 h-3.5" />
  return <Layers className="w-3.5 h-3.5" />
}

export default function Tickets() {
  const { user, isAdmin } = useAuth()
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [closing, setClosing] = useState<Ticket | null>(null)
  const [expanded, setExpanded] = useState<number | null>(null)

  const loadTickets = () => {
    setLoading(true)
    api.get<Ticket[]>('/tickets')
      .then(({ data }) => setTickets(data))
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadTickets() }, [])

  const canClose = (t: Ticket) =>
    t.status === 'Open' && (t.creator_id === user?.id || isAdmin)

  const openTickets   = tickets.filter(t => t.status === 'Open')
  const closedTickets = tickets.filter(t => t.status === 'Closed')

  const OpenCard = ({ t }: { t: Ticket }) => (
    <div className="card p-4 transition-all duration-150">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="badge-open">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" /> Open
            </span>
            <span className="badge-category flex items-center gap-1">
              {categoryIcon(t.assigned_to)}
              {t.assigned_to}
            </span>
          </div>
          <p className="text-primary font-medium text-sm">{t.title}</p>
          {isAdmin && t.creator && (
            <p className="text-muted text-xs mt-0.5">by {t.creator.name}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-muted text-xs hidden sm:block">
            {t.created_at ? formatDistanceToNow(new Date(t.created_at), { addSuffix: true }) : ''}
          </span>
          {canClose(t) && (
            <button onClick={() => setClosing(t)} className="btn-primary text-xs px-3 py-1.5">
              Close
            </button>
          )}
          <button
            onClick={() => setExpanded(expanded === t.id ? null : t.id)}
            className="btn-ghost p-1.5"
          >
            {expanded === t.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded === t.id && (
        <div className="mt-3 pt-3 border-t border-border">
          <p className="text-muted text-xs font-medium uppercase tracking-wide mb-1">Description</p>
          <p className="text-primary text-sm">{t.description}</p>
        </div>
      )}
    </div>
  )

  return (
    <Layout
      title={isAdmin ? 'All Tickets' : 'My Tickets'}
      subtitle={isAdmin ? 'Manage and resolve support requests' : 'Track your submitted issues'}
    >
      {/* Action bar */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-emerald-400" />
            <span className="text-primary text-sm font-medium">{openTickets.length} open</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-muted" />
            <span className="text-muted text-sm">{closedTickets.length} closed</span>
          </div>
        </div>
        <button onClick={() => setShowNew(true)} className="btn-primary flex items-center gap-2 text-sm">
          <Plus className="w-4 h-4" /> Report Issue
        </button>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
          <p className="text-muted text-sm">Loading tickets…</p>
        </div>
      ) : tickets.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <TicketCheck className="w-10 h-10 text-muted" />
          <p className="text-primary font-medium">No tickets yet</p>
          <p className="text-muted text-sm">Click "Report Issue" to submit your first ticket</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Open tickets */}
          {openTickets.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Clock className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-primary">Open</h3>
              </div>
              <div className="space-y-2">
                {openTickets.map(t => <OpenCard key={t.id} t={t} />)}
              </div>
            </div>
          )}

          {/* Closed tickets monitoring box */}
          {closedTickets.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <CheckCircle2 className="w-4 h-4 text-muted" />
                <h3 className="text-sm font-semibold text-muted">Closed</h3>
                <span className="text-xs text-muted bg-surface-2 border border-border rounded-full px-2 py-0.5">
                  {closedTickets.length}
                </span>
              </div>

              <div className="card overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-surface-2 text-muted text-xs font-medium uppercase tracking-wide">
                      <th className="text-left px-4 py-2.5">Title</th>
                      <th className="text-left px-4 py-2.5">Category</th>
                      {isAdmin && <th className="text-left px-4 py-2.5">Submitted by</th>}
                      <th className="text-left px-4 py-2.5">Closed by</th>
                      <th className="text-left px-4 py-2.5">Closed</th>
                      <th className="px-4 py-2.5"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {closedTickets.map(t => (
                      <Fragment key={t.id}>
                        <tr
                          className="border-b border-border/40 hover:bg-surface-2/40 transition-colors cursor-pointer"
                          onClick={() => setExpanded(expanded === t.id ? null : t.id)}
                        >
                          <td className="px-4 py-3">
                            <p className="text-primary font-medium text-sm">{t.title}</p>
                          </td>
                          <td className="px-4 py-3">
                            <span className="badge-category flex items-center gap-1 w-fit">
                              {categoryIcon(t.assigned_to)}
                              {t.assigned_to}
                            </span>
                          </td>
                          {isAdmin && (
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5 text-muted text-xs">
                                <User className="w-3 h-3" />
                                {t.creator?.name ?? '—'}
                              </div>
                            </td>
                          )}
                          <td className="px-4 py-3">
                            {t.closer ? (
                              <div className="flex items-center gap-1.5">
                                <div className="w-5 h-5 rounded-full bg-accent-gradient flex items-center justify-center shrink-0">
                                  <span className="text-white text-[9px] font-bold">
                                    {t.closer.name.charAt(0).toUpperCase()}
                                  </span>
                                </div>
                                <span className="text-primary text-xs">{t.closer.name}</span>
                              </div>
                            ) : (
                              <span className="text-muted text-xs">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-muted text-xs">
                            {t.updated_at
                              ? formatDistanceToNow(new Date(t.updated_at), { addSuffix: true })
                              : '—'}
                          </td>
                          <td className="px-4 py-3 text-muted">
                            {expanded === t.id
                              ? <ChevronUp className="w-3.5 h-3.5" />
                              : <ChevronDown className="w-3.5 h-3.5" />}
                          </td>
                        </tr>
                        {expanded === t.id && (
                          <tr className="bg-surface-2/30">
                            <td colSpan={isAdmin ? 6 : 5} className="px-4 py-3 space-y-2">
                              <div>
                                <p className="text-muted text-xs font-medium uppercase tracking-wide mb-0.5">Description</p>
                                <p className="text-primary text-sm">{t.description}</p>
                              </div>
                              {t.resolution_notes && (
                                <div className="bg-emerald-500/8 border border-emerald-500/20 rounded-xl p-3">
                                  <p className="text-emerald-400 text-xs font-medium uppercase tracking-wide mb-1">Resolution</p>
                                  <p className="text-primary text-sm">{t.resolution_notes}</p>
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {showNew && <NewTicketModal onClose={() => setShowNew(false)} onCreated={loadTickets} />}
      {closing && (
        <CloseTicketModal
          ticketId={closing.id}
          ticketTitle={closing.title}
          onClose={() => setClosing(null)}
          onClosed={loadTickets}
        />
      )}
    </Layout>
  )
}
