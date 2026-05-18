import { Fragment, useEffect, useState, useMemo } from 'react'
import { useLocation } from 'react-router-dom'
import Layout from '../components/Layout'
import NewTicketModal from '../components/NewTicketModal'
import EditTicketModal from '../components/EditTicketModal'
import { useAuth } from '../contexts/AuthContext'
import {
  Plus, TicketCheck, Clock, ChevronDown, ChevronUp,
  Wifi, HardDrive, Layers, CheckCircle2, User,
  Zap, BarChart3, ChevronLeft, ShieldCheck, Phone, Hash,
  ThumbsUp, ThumbsDown, Loader2, X,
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
  approval_required: boolean
  approval_requested_from_id: number | null
  approval_status: string | null
  approver: TicketUser | null
  approval_resolver: TicketUser | null
  phone_number: string | null
  employee_number: string | null
  ext_num: string | null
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

const ApprovalStatusBadge = ({ status }: { status: string | null }) => {
  if (status === 'pending')  return <span className="text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">Pending</span>
  if (status === 'approved') return <span className="text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">Approved</span>
  if (status === 'rejected') return <span className="text-[10px] text-red-400 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-full">Rejected</span>
  return <span className="text-muted text-xs">—</span>
}

export default function Tickets() {
  const { user, isAdmin, isPrivileged, isEditor, userDept } = useAuth()
  const locationState = useLocation().state as { view?: string } | null
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [editing, setEditing] = useState<Ticket | null>(null)
  const [expanded, setExpanded] = useState<number | null>(null)

  const defaultDept: Dept = (!isAdmin && userDept) ? userDept as Dept : 'All'
  const [activeDept, setActiveDept] = useState<Dept>(defaultDept)

  const [view, setView] = useState<'tickets' | 'analysis' | 'approvals'>(
    locationState?.view === 'analysis' ? 'analysis'
    : locationState?.view === 'approvals' ? 'approvals'
    : 'tickets'
  )
  const [analysisFocus, setAnalysisFocus] = useState<number | null>(null)
  const [analysisSort, setAnalysisSort] = useState<'count' | 'name'>('count')

  // Approvals state
  const [myPending, setMyPending] = useState<Ticket[]>([])
  const [myHistory, setMyHistory] = useState<Ticket[]>([])
  const [approvalTab, setApprovalTab] = useState<'overview' | 'pending' | 'history'>(isEditor ? 'overview' : 'pending')
  const [denyTicket, setDenyTicket] = useState<Ticket | null>(null)
  const [denyReason, setDenyReason] = useState('')
  const [actioning, setActioning] = useState(false)

  const loadTickets = () => {
    setLoading(true)
    api.get<Ticket[]>('/tickets')
      .then(({ data }) => setTickets(data))
      .finally(() => setLoading(false))
  }

  const loadApprovals = () => {
    api.get<Ticket[]>('/tickets/approvals/my').then(({ data }) => setMyPending(data)).catch(() => {})
    api.get<Ticket[]>('/tickets/approvals/history').then(({ data }) => setMyHistory(data)).catch(() => {})
  }

  useEffect(() => { loadTickets(); loadApprovals() }, [])

  const handleApprove = async (ticket: Ticket) => {
    setActioning(true)
    try {
      await api.patch(`/tickets/${ticket.id}/approve`, { action: 'approve' })
      loadApprovals()
      loadTickets()
    } finally { setActioning(false) }
  }

  const handleDeny = async () => {
    if (!denyTicket) return
    setActioning(true)
    try {
      await api.patch(`/tickets/${denyTicket.id}/approve`, { action: 'reject', reason: denyReason })
      setDenyTicket(null)
      setDenyReason('')
      loadApprovals()
      loadTickets()
    } finally { setActioning(false) }
  }

  const openTickets   = tickets.filter(t => t.status === 'Open')
  const closedTickets = tickets.filter(t => t.status === 'Closed')

  const deptFiltered = useMemo(() => {
    if (!isPrivileged) return tickets
    if (activeDept === 'All') return tickets
    return tickets.filter(t => t.assigned_to === activeDept)
  }, [tickets, activeDept, isPrivileged])

  const openFiltered   = deptFiltered.filter(t => t.status === 'Open')
  const closedFiltered = deptFiltered.filter(t => t.status === 'Closed')

  // ── Analysis data ────────────────────────────────────────────────────────────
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

  // ── Contact info strip ───────────────────────────────────────────────────────
  const ContactInfo = ({ t }: { t: Ticket }) => {
    const items = [
      t.creator?.email && { icon: <span className="text-[9px] font-bold">@</span>, label: t.creator.email },
      t.phone_number   && { icon: <Phone className="w-3 h-3" />, label: t.phone_number },
      t.ext_num        && { icon: <span className="text-[9px] font-bold">EXT</span>, label: t.ext_num },
      t.employee_number && { icon: <Hash className="w-3 h-3" />, label: t.employee_number },
    ].filter(Boolean) as { icon: React.ReactNode; label: string }[]

    if (!items.length) return null
    return (
      <div className="flex flex-wrap gap-3 mt-2">
        {items.map((item, i) => (
          <span key={i} className="flex items-center gap-1 text-xs text-muted">
            <span className="text-muted/60">{item.icon}</span>
            {item.label}
          </span>
        ))}
      </div>
    )
  }

  // ── Open card ─────────────────────────────────────────────────────────────────
  const OpenCard = ({ t }: { t: Ticket }) => (
    <div
      className={`card p-4 transition-all duration-150 cursor-pointer hover:border-accent/30 ${t.priority === 'Urgent' ? 'border-red-500/20' : ''}`}
      onClick={() => isEditor ? setEditing(t) : setExpanded(expanded === t.id ? null : t.id)}
    >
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
          {!isEditor && (
            <button
              onClick={e => { e.stopPropagation(); setExpanded(expanded === t.id ? null : t.id) }}
              className="btn-ghost p-1.5"
            >
              {expanded === t.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {expanded === t.id && !isEditor && (
        <div className="mt-3 pt-3 border-t border-border" onClick={e => e.stopPropagation()}>
          <p className="text-muted text-xs font-medium uppercase tracking-wide mb-1">Description</p>
          <p className="text-primary text-sm">{t.description}</p>
          <ContactInfo t={t} />
        </div>
      )}
    </div>
  )

  // ── Dept tab bar ─────────────────────────────────────────────────────────────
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

  // ── View tabs (shown to all users) ───────────────────────────────────────────
  const ViewTabs = () => (
    <div className="flex items-center gap-1 mb-5 border-b border-border overflow-x-auto scrollbar-none">
      <button onClick={() => setView('tickets')}
        className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-all border-b-2 -mb-px ${
          view === 'tickets' ? 'text-accent border-accent' : 'text-muted border-transparent hover:text-primary hover:border-border'
        }`}>
        <TicketCheck className="w-3.5 h-3.5" /> Tickets
      </button>
      {isEditor && (
        <button onClick={() => setView('analysis')}
          className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-all border-b-2 -mb-px ${
            view === 'analysis' ? 'text-accent border-accent' : 'text-muted border-transparent hover:text-primary hover:border-border'
          }`}>
          <BarChart3 className="w-3.5 h-3.5" /> Analysis
        </button>
      )}
      <button onClick={() => setView('approvals')}
        className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-all border-b-2 -mb-px ${
          view === 'approvals' ? 'text-accent border-accent' : 'text-muted border-transparent hover:text-primary hover:border-border'
        }`}>
        <ShieldCheck className="w-3.5 h-3.5" /> Approvals
        {myPending.length > 0 && (
          <span className="w-4 h-4 rounded-full bg-accent text-white text-[9px] font-bold flex items-center justify-center shrink-0">
            {myPending.length > 9 ? '9+' : myPending.length}
          </span>
        )}
      </button>
    </div>
  )

  // ── Analysis view ────────────────────────────────────────────────────────────
  const AnalysisView = () => (
    <div>
      {analysisFocus !== null ? (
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

  // ── Pending approval card ────────────────────────────────────────────────────
  const ApprovalPendingCard = ({ t }: { t: Ticket }) => (
    <div className="card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="badge-category flex items-center gap-1">{deptIcon(t.assigned_to)}{t.assigned_to}</span>
            <PriorityBadge p={t.priority} />
          </div>
          <p className="text-primary font-medium text-sm">{t.title}</p>
          <p className="text-muted text-xs mt-1 line-clamp-2">{t.description}</p>
          {t.creator && <p className="text-muted text-xs mt-1">Requested by <span className="text-primary">{t.creator.name}</span></p>}
        </div>
        <span className="text-muted text-xs shrink-0">
          {t.created_at ? formatDistanceToNow(new Date(t.created_at), { addSuffix: true }) : ''}
        </span>
      </div>
      <div className="flex gap-2 pt-1">
        <button onClick={() => handleApprove(t)} disabled={actioning}
          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs transition-colors disabled:opacity-50">
          {actioning ? <Loader2 className="w-3 h-3 animate-spin" /> : <ThumbsUp className="w-3.5 h-3.5" />}
          Approve
        </button>
        <button onClick={() => { setDenyTicket(t); setDenyReason('') }} disabled={actioning}
          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 border border-red-500/30 text-xs transition-colors disabled:opacity-50">
          <ThumbsDown className="w-3.5 h-3.5" /> Deny
        </button>
      </div>
    </div>
  )

  // ── Approvals view ───────────────────────────────────────────────────────────
  const ApprovalsView = () => {
    const allApprovalTickets = tickets.filter(t => t.approval_required)

    const tabCls = (active: boolean) =>
      `flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-all border-b-2 -mb-px ${
        active ? 'text-accent border-accent' : 'text-muted border-transparent hover:text-primary hover:border-border'
      }`

    return (
      <div>
        {/* Sub-tabs */}
        <div className="flex items-center gap-1 mb-5 border-b border-border overflow-x-auto scrollbar-none">
          {isEditor && (
            <button onClick={() => setApprovalTab('overview')} className={tabCls(approvalTab === 'overview')}>
              Overview
              <span className="text-xs opacity-60">({allApprovalTickets.length})</span>
            </button>
          )}
          <button onClick={() => setApprovalTab('pending')} className={tabCls(approvalTab === 'pending')}>
            Pending
            {myPending.length > 0 && (
              <span className="w-4 h-4 rounded-full bg-accent text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                {myPending.length > 9 ? '9+' : myPending.length}
              </span>
            )}
          </button>
          <button onClick={() => setApprovalTab('history')} className={tabCls(approvalTab === 'history')}>
            History
            <span className="text-xs opacity-60">({myHistory.length})</span>
          </button>
        </div>

        {/* Overview — editors only */}
        {approvalTab === 'overview' && isEditor && (
          allApprovalTickets.length === 0 ? (
            <div className="card p-10 text-center text-muted text-sm">No approval requests yet</div>
          ) : (
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-border bg-surface-2 text-muted text-xs font-medium uppercase tracking-wide">
                      <th className="text-left px-4 py-2.5">Ticket</th>
                      <th className="text-left px-4 py-2.5">Submitted by</th>
                      <th className="text-left px-4 py-2.5">Approver</th>
                      <th className="text-left px-4 py-2.5">Status</th>
                      <th className="text-left px-4 py-2.5">Resolved by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allApprovalTickets.map(t => (
                      <tr key={t.id} className="border-b border-border/40 hover:bg-surface-2/40 cursor-pointer"
                        onClick={() => setEditing(t)}>
                        <td className="px-4 py-3">
                          <p className="text-primary font-medium">{t.title}</p>
                          <p className="text-muted text-xs">{t.assigned_to}</p>
                        </td>
                        <td className="px-4 py-3 text-muted text-xs">{t.creator?.name ?? '—'}</td>
                        <td className="px-4 py-3 text-muted text-xs">{t.approver?.name ?? '—'}</td>
                        <td className="px-4 py-3"><ApprovalStatusBadge status={t.approval_status} /></td>
                        <td className="px-4 py-3 text-muted text-xs">{t.approval_resolver?.name ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        )}

        {/* Pending — approvals I need to act on */}
        {approvalTab === 'pending' && (
          myPending.length === 0 ? (
            <div className="card p-10 text-center text-muted text-sm">No pending approvals assigned to you</div>
          ) : (
            <div className="space-y-3">
              {myPending.map(t => <ApprovalPendingCard key={t.id} t={t} />)}
            </div>
          )
        )}

        {/* History — approvals I have resolved */}
        {approvalTab === 'history' && (
          myHistory.length === 0 ? (
            <div className="card p-10 text-center text-muted text-sm">No resolved approvals</div>
          ) : (
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-border bg-surface-2 text-muted text-xs font-medium uppercase tracking-wide">
                      <th className="text-left px-4 py-2.5">Ticket</th>
                      <th className="text-left px-4 py-2.5">Submitted by</th>
                      <th className="text-left px-4 py-2.5">Status</th>
                      <th className="text-left px-4 py-2.5">Reason</th>
                      <th className="text-left px-4 py-2.5">Resolved</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myHistory.map(t => (
                      <tr key={t.id} className="border-b border-border/40 hover:bg-surface-2/40">
                        <td className="px-4 py-3">
                          <p className="text-primary font-medium">{t.title}</p>
                          <p className="text-muted text-xs">{t.assigned_to}</p>
                        </td>
                        <td className="px-4 py-3 text-muted text-xs">{t.creator?.name ?? '—'}</td>
                        <td className="px-4 py-3"><ApprovalStatusBadge status={t.approval_status} /></td>
                        <td className="px-4 py-3 text-muted text-xs max-w-[200px] truncate">{t.resolution_notes ?? '—'}</td>
                        <td className="px-4 py-3 text-muted text-xs">
                          {t.updated_at ? formatDistanceToNow(new Date(t.updated_at), { addSuffix: true }) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        )}
      </div>
    )
  }

  // ── Main tickets view ─────────────────────────────────────────────────────────
  const TicketsView = () => (
    <>
      {isPrivileged && <DeptTabs />}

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
                              {(t.phone_number || t.ext_num || t.employee_number || t.creator?.email) && (
                                <div className="flex flex-wrap gap-4 text-xs text-muted">
                                  {t.creator?.email && <span><span className="text-muted/60">Email: </span>{t.creator.email}</span>}
                                  {t.phone_number && <span><span className="text-muted/60">Phone: </span>{t.phone_number}</span>}
                                  {t.ext_num && <span><span className="text-muted/60">Ext: </span>{t.ext_num}</span>}
                                  {t.employee_number && <span><span className="text-muted/60">Emp #: </span>{t.employee_number}</span>}
                                </div>
                              )}
                              {t.resolution_notes && (
                                <div className="bg-emerald-500/8 border border-emerald-500/20 rounded-xl p-3">
                                  <p className="text-emerald-400 text-xs font-medium uppercase tracking-wide mb-1">Resolution</p>
                                  <p className="text-primary text-sm">{t.resolution_notes}</p>
                                </div>
                              )}
                              {isEditor && (
                                <button onClick={e => { e.stopPropagation(); setEditing(t) }}
                                  className="flex items-center gap-1.5 text-xs text-muted hover:text-accent transition-colors mt-1">
                                  Edit this ticket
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
      <ViewTabs />

      {view === 'analysis' && isEditor
        ? <AnalysisView />
        : view === 'approvals'
        ? <ApprovalsView />
        : <TicketsView />
      }

      {/* Deny reason modal */}
      {denyTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="card w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-primary">Deny Approval</h3>
              <button onClick={() => setDenyTicket(null)} className="btn-ghost p-1.5"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-muted text-sm mb-3">
              Reason for denying <strong className="text-primary">"{denyTicket.title}"</strong>
            </p>
            <textarea
              value={denyReason}
              onChange={e => setDenyReason(e.target.value)}
              placeholder="Enter denial reason…"
              rows={3}
              className="input w-full text-sm resize-none mb-4"
            />
            <div className="flex gap-3">
              <button onClick={() => setDenyTicket(null)} className="btn-ghost flex-1 border border-border">Cancel</button>
              <button
                onClick={handleDeny}
                disabled={actioning || !denyReason.trim()}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 border border-red-500/30 text-sm transition-colors disabled:opacity-50"
              >
                {actioning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm Deny
              </button>
            </div>
          </div>
        </div>
      )}

      {showNew && <NewTicketModal onClose={() => setShowNew(false)} onCreated={loadTickets} />}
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
