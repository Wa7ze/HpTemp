import { Fragment, useEffect, useState, useMemo } from 'react'
import Layout from '../components/Layout'
import NewTicketModal from '../components/NewTicketModal'
import CloseTicketModal from '../components/CloseTicketModal'
import EditTicketModal from '../components/EditTicketModal'
import { useAuth } from '../contexts/AuthContext'
import {
  Plus, TicketCheck, Clock, ChevronDown, ChevronUp,
  Wifi, HardDrive, Layers, CheckCircle2, User, Pencil,
  Zap, BarChart3, ChevronLeft,
} from 'lucide-react'
import api from '../lib/api'
import { formatDistanceToNow } from 'date-fns'

interface TicketUser { id: number; name: string; email: string; role?: string }

interface Ticket {
  id: number
  title: string
  description: string
  status: string
  assigned_to: string
  priority: string
  resolution_notes: string | null
  creator_id: number
  closed_by: number | null
  created_at: string
  updated_at: string | null
  creator: TicketUser | null
  closer: TicketUser | null
}

const DEPTS = ['IT Support', 'Network', 'Odoo'] as const
type Dept = typeof DEPTS[number] | 'All'

const deptIcon = (d: string) => {
  if (d === 'Network') return <Wifi className="w-3.5 h-3.5" />
  if (d === 'Odoo') return <HardDrive className="w-3.5 h-3.5" />
  return <Layers className="w-3.5 h-3.5" />
}

const PriorityBadge = ({ p }: { p: string }) =>
  p === 'Urgent'
    ? <span className="flex items-center gap-1 text-[10px] font-medium text-red-400 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-full"><Zap className="w-2.5 h-2.5" />Urgent</span>
    : <span className="text-[10px] font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">Normal</span>

export default function Tickets() {
  const { user, isAdmin, isPrivileged, isEditor, userDept } = useAuth()
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [closing, setClosing] = useState<Ticket | null>(null)
  const [editing, setEditing] = useState<Ticket | null>(null)
  const [expanded, setExpanded] = useState<number | null>(null)

  // Dept tab — default to user's dept if privileged (not admin)
  const defaultDept: Dept = (!isAdmin && userDept) ? userDept as Dept : 'All'
  const [activeDept, setActiveDept] = useState<Dept>(defaultDept)

  // Admin-only: analysis view
  const [view, setView] = useState<'tickets' | 'analysis'>('tickets')
  const [analysisFocus, setAnalysisFocus] = useState<number | null>(null) // closer user id
  const [analysisSort, setAnalysisSort] = useState<'count' | 'name'>('count')

  const loadTickets = () => {
    setLoading(true)
    api.get<Ticket[]>('/tickets')
      .then(({ data }) => setTickets(data))
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadTickets() }, [])

  const canClose = (t: Ticket) => t.status === 'Open' && isPrivileged

  const openTickets   = tickets.filter(t => t.status === 'Open')
  const closedTickets = tickets.filter(t => t.status === 'Closed')

  // Dept-filtered tickets (for privileged users)
  const deptFiltered = useMemo(() => {
    if (!isPrivileged) return tickets
    if (activeDept === 'All') return tickets
    return tickets.filter(t => t.assigned_to === activeDept)
  }, [tickets, activeDept, isPrivileged])

  const openFiltered   = deptFiltered.filter(t => t.status === 'Open')
  const closedFiltered = deptFiltered.filter(t => t.status === 'Closed')

  // ── Analysis data (admin only) ──────────────────────────────────────────────
  const closerStats = useMemo(() => {
    const map = new Map<number, { user: TicketUser; count: number; depts: Record<string, number> }>()
    for (const t of closedTickets) {
      if (!t.closer) continue
      const entry = map.get(t.closer.id) ?? { user: t.closer, count: 0, depts: {} }
      entry.count++
      entry.depts[t.assigned_to] = (entry.depts[t.assigned_to] ?? 0) + 1
      map.set(t.closer.id, entry)
    }
    const arr = Array.from(map.values())
    return analysisSort === 'count'
      ? arr.sort((a, b) => b.count - a.count)
      : arr.sort((a, b) => a.user.name.localeCompare(b.user.name))
  }, [closedTickets, analysisSort])

  const analysisFocusedTickets = useMemo(() => {
    if (analysisFocus === null) return closedTickets
    return closedTickets.filter(t => t.closer?.id === analysisFocus)
  }, [closedTickets, analysisFocus])

  // ── Open card ────────────────────────────────────────────────────────────────
  const OpenCard = ({ t }: { t: Ticket }) => (
    <div className={`card p-4 transition-all duration-150 ${t.priority === 'Urgent' ? 'border-red-500/20' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="badge-open">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" /> Open
            </span>
            <span className="badge-category flex items-center gap-1">
              {deptIcon(t.assigned_to)} {t.assigned_to}
            </span>
            <PriorityBadge p={t.priority} />
          </div>
          <p className="text-primary font-medium text-sm">{t.title}</p>
          {isPrivileged && t.creator && (
            <p className="text-muted text-xs mt-0.5">by {t.creator.name}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-muted text-xs hidden sm:block">
            {t.created_at ? formatDistanceToNow(new Date(t.created_at), { addSuffix: true }) : ''}
          </span>
          {isEditor && (
            <button onClick={() => setEditing(t)} className="btn-ghost p-1.5" title="Edit ticket">
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canClose(t) && (
            <button onClick={() => setClosing(t)} className="btn-primary text-xs px-3 py-1.5">
              Close
            </button>
          )}
          <button onClick={() => setExpanded(expanded === t.id ? null : t.id)} className="btn-ghost p-1.5">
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

  // ── Dept tab bar (privileged only) ──────────────────────────────────────────
  const DeptTabs = () => (
    <div className="flex items-center gap-1 mb-5 border-b border-border overflow-x-auto scrollbar-none">
      {(['All', ...DEPTS] as Dept[]).map(d => (
        <button key={d} onClick={() => setActiveDept(d)}
          className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-all border-b-2 -mb-px ${
            activeDept === d ? 'text-accent border-accent' : 'text-muted border-transparent hover:text-primary hover:border-border'
          }`}>
          {d !== 'All' && deptIcon(d)}
          {d}
          <span className="text-xs opacity-60">
            {d === 'All' ? tickets.length : tickets.filter(t => t.assigned_to === d).length}
          </span>
        </button>
      ))}
    </div>
  )

  // ── Page header tabs (admin: tickets | analysis) ────────────────────────────
  const ViewTabs = () => (
    <div className="flex items-center gap-1 mb-5 border-b border-border overflow-x-auto scrollbar-none">
      <button onClick={() => setView('tickets')}
        className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-all border-b-2 -mb-px ${
          view === 'tickets' ? 'text-accent border-accent' : 'text-muted border-transparent hover:text-primary hover:border-border'
        }`}>
        <TicketCheck className="w-3.5 h-3.5" /> Tickets
      </button>
      <button onClick={() => setView('analysis')}
        className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-all border-b-2 -mb-px ${
          view === 'analysis' ? 'text-accent border-accent' : 'text-muted border-transparent hover:text-primary hover:border-border'
        }`}>
        <BarChart3 className="w-3.5 h-3.5" /> Analysis
      </button>
    </div>
  )

  // ── Analysis view ───────────────────────────────────────────────────────────
  const AnalysisView = () => (
    <div>
      {analysisFocus !== null ? (
        // Focused: show that user's closed tickets
        <>
          <button onClick={() => setAnalysisFocus(null)}
            className="flex items-center gap-1.5 text-sm text-muted hover:text-primary mb-4 transition-colors">
            <ChevronLeft className="w-4 h-4" />
            Back to overview
          </button>
          <p className="text-primary font-semibold mb-3">
            Closed by {closerStats.find(s => s.user.id === analysisFocus)?.user.name ?? '—'}
            <span className="text-muted font-normal text-sm ml-2">({analysisFocusedTickets.length} tickets)</span>
          </p>
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full text-sm whitespace-nowrap">
              <thead>
                <tr className="border-b border-border bg-surface-2 text-muted text-xs font-medium uppercase tracking-wide">
                  <th className="text-left px-4 py-2.5">Title</th>
                  <th className="text-left px-4 py-2.5">Dept</th>
                  <th className="text-left px-4 py-2.5">Priority</th>
                  <th className="text-left px-4 py-2.5">Submitted by</th>
                  <th className="text-left px-4 py-2.5">Closed</th>
                </tr>
              </thead>
              <tbody>
                {analysisFocusedTickets.map(t => (
                  <tr key={t.id} className="border-b border-border/40 hover:bg-surface-2/40">
                    <td className="px-4 py-3 text-primary text-sm font-medium">{t.title}</td>
                    <td className="px-4 py-3">
                      <span className="badge-category flex items-center gap-1 w-fit">{deptIcon(t.assigned_to)}{t.assigned_to}</span>
                    </td>
                    <td className="px-4 py-3"><PriorityBadge p={t.priority} /></td>
                    <td className="px-4 py-3 text-muted text-xs">{t.creator?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-muted text-xs">
                      {t.updated_at ? formatDistanceToNow(new Date(t.updated_at), { addSuffix: true }) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </>
      ) : (
        // Overview: closer stat cards
        <>
          <div className="flex items-center justify-between mb-4">
            <p className="text-primary font-semibold">
              Closed tickets overview
              <span className="text-muted font-normal text-sm ml-2">({closedTickets.length} total)</span>
            </p>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted">Sort by</span>
              <button onClick={() => setAnalysisSort('count')}
                className={`px-2.5 py-1 rounded-lg transition-colors ${analysisSort === 'count' ? 'bg-accent text-white' : 'bg-surface-2 text-muted hover:text-primary'}`}>
                Count
              </button>
              <button onClick={() => setAnalysisSort('name')}
                className={`px-2.5 py-1 rounded-lg transition-colors ${analysisSort === 'name' ? 'bg-accent text-white' : 'bg-surface-2 text-muted hover:text-primary'}`}>
                Name
              </button>
            </div>
          </div>

          {/* Dept summary row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
            {DEPTS.map(d => (
              <div key={d} className="card p-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-surface-2 border border-border flex items-center justify-center">
                  {deptIcon(d)}
                </div>
                <div>
                  <p className="text-muted text-xs">{d}</p>
                  <p className="text-primary font-bold text-xl">{closedTickets.filter(t => t.assigned_to === d).length}</p>
                </div>
              </div>
            ))}
          </div>

          {closerStats.length === 0 ? (
            <div className="card p-10 text-center text-muted text-sm">No closed tickets yet</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {closerStats.map(({ user: u, count, depts }) => (
                <button key={u.id}
                  onClick={() => setAnalysisFocus(u.id)}
                  className="card p-4 text-left hover:border-accent/30 hover:bg-surface-2/50 transition-all group">
                  <div className="flex items-center gap-2.5 mb-3">
                    <div className="w-8 h-8 rounded-full bg-accent-gradient flex items-center justify-center shrink-0">
                      <span className="text-white text-xs font-bold">{u.name.charAt(0).toUpperCase()}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-primary text-sm font-medium truncate">{u.name}</p>
                      <p className="text-muted text-xs">{u.role ?? 'Staff'}</p>
                    </div>
                  </div>
                  <p className="text-accent text-2xl font-bold">{count}</p>
                  <p className="text-muted text-xs mt-0.5">tickets closed</p>
                  <div className="flex flex-wrap gap-1 mt-2">
                    {Object.entries(depts).map(([dept, n]) => (
                      <span key={dept} className="text-[10px] text-muted bg-surface-2 border border-border rounded-full px-2 py-0.5">
                        {dept}: {n}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )

  // ── Main tickets view ────────────────────────────────────────────────────────
  const TicketsView = () => (
    <>
      {isPrivileged && <DeptTabs />}

      {/* Action bar */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-emerald-400" />
            <span className="text-primary text-sm font-medium">{openFiltered.length} open</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-muted" />
            <span className="text-muted text-sm">{closedFiltered.length} closed</span>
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
      ) : deptFiltered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <TicketCheck className="w-10 h-10 text-muted" />
          <p className="text-primary font-medium">No tickets yet</p>
          <p className="text-muted text-sm">Click "Report Issue" to submit your first ticket</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Open tickets */}
          {openFiltered.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Clock className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-primary">Open</h3>
              </div>
              <div className="space-y-2">
                {openFiltered.map(t => <OpenCard key={t.id} t={t} />)}
              </div>
            </div>
          )}

          {/* Closed tickets monitoring box */}
          {closedFiltered.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <CheckCircle2 className="w-4 h-4 text-muted" />
                <h3 className="text-sm font-semibold text-muted">Closed</h3>
                <span className="text-xs text-muted bg-surface-2 border border-border rounded-full px-2 py-0.5">
                  {closedFiltered.length}
                </span>
              </div>

              <div className="card overflow-hidden">
                <div className="overflow-x-auto">
                <table className="w-full text-sm whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-border bg-surface-2 text-muted text-xs font-medium uppercase tracking-wide">
                      <th className="text-left px-4 py-2.5">Title</th>
                      <th className="text-left px-4 py-2.5">Dept</th>
                      <th className="text-left px-4 py-2.5">Priority</th>
                      {isPrivileged && <th className="text-left px-4 py-2.5">Submitted by</th>}
                      <th className="text-left px-4 py-2.5">Closed by</th>
                      <th className="text-left px-4 py-2.5">Closed</th>
                      <th className="px-4 py-2.5"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {closedFiltered.map(t => (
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
                              {deptIcon(t.assigned_to)} {t.assigned_to}
                            </span>
                          </td>
                          <td className="px-4 py-3"><PriorityBadge p={t.priority} /></td>
                          {isPrivileged && (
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
                                  <span className="text-white text-[9px] font-bold">{t.closer.name.charAt(0).toUpperCase()}</span>
                                </div>
                                <span className="text-primary text-xs">{t.closer.name}</span>
                              </div>
                            ) : <span className="text-muted text-xs">—</span>}
                          </td>
                          <td className="px-4 py-3 text-muted text-xs">
                            {t.updated_at ? formatDistanceToNow(new Date(t.updated_at), { addSuffix: true }) : '—'}
                          </td>
                          <td className="px-4 py-3 text-muted">
                            {expanded === t.id ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </td>
                        </tr>
                        {expanded === t.id && (
                          <tr className="bg-surface-2/30">
                            <td colSpan={isPrivileged ? 7 : 6} className="px-4 py-3 space-y-2">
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
                              {isEditor && (
                                <button onClick={e => { e.stopPropagation(); setEditing(t) }}
                                  className="flex items-center gap-1.5 text-xs text-muted hover:text-accent transition-colors mt-1">
                                  <Pencil className="w-3 h-3" /> Edit this ticket
                                </button>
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
            </div>
          )}
        </div>
      )}
    </>
  )

  return (
    <Layout
      title={isAdmin ? 'All Tickets' : isPrivileged ? `${user?.role} — Tickets` : 'My Tickets'}
      subtitle={isAdmin ? 'Manage, analyse, and resolve support requests' : isPrivileged ? 'Manage and close support tickets' : 'Track your submitted issues'}
    >
      {isAdmin && <ViewTabs />}

      {view === 'analysis' && isAdmin
        ? <AnalysisView />
        : <TicketsView />
      }

      {showNew && <NewTicketModal onClose={() => setShowNew(false)} onCreated={loadTickets} />}
      {closing && (
        <CloseTicketModal
          ticketId={closing.id}
          ticketTitle={closing.title}
          onClose={() => setClosing(null)}
          onClosed={loadTickets}
        />
      )}
      {editing && (
        <EditTicketModal
          ticket={editing}
          onClose={() => setEditing(null)}
          onSaved={loadTickets}
        />
      )}
    </Layout>
  )
}
