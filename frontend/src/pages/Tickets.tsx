import { Fragment, useState, useMemo, memo, lazy, Suspense } from 'react'
import { useLocation } from 'react-router-dom'
import Layout from '../components/Layout'
import { useAuth } from '../contexts/AuthContext'
import {
  Plus, TicketCheck, Clock, ChevronDown, Wifi, HardDrive, Layers, CheckCircle2, User,
  Zap, BarChart3, ChevronLeft, ShieldCheck, Phone, Hash, ThumbsUp, ThumbsDown, AtSign, ShieldX,
} from 'lucide-react'
import { useLang, type TKey } from '../i18n'
import { DEPTS, deptLabel, priorityLabel, approvalLabel, roleLabel } from '../lib/labels'
import { timeAgo } from '../lib/format'
import { useTickets, useApprovalsMy, useApprovalsHistory, useApproval } from '../lib/queries'
import { Tabs, EmptyState, Avatar } from '../components/ui/misc'
import { AnimatePresence, motion } from 'framer-motion'
import { TicketsSkeleton, AnalysisSkeleton } from '../components/ui/Skeleton'
import Count, { CountLabel } from '../components/ui/Count'
import { useSkeleton, itemVariants, rowVariants, viewVariants, layoutTransition, EASE, dur } from '../lib/motion'
import Modal from '../components/ui/Modal'
import { Field, FormActions } from '../components/ui/form'
import type { Ticket } from '../lib/types'

// Modals are only downloaded when first opened
const NewTicketModal  = lazy(() => import('../components/NewTicketModal'))
const EditTicketModal = lazy(() => import('../components/EditTicketModal'))

type DeptTab = typeof DEPTS[number] | 'All'
const CLOSED_PAGE = 50

const DeptIcon = ({ d }: { d: string }) =>
  d === 'Network' ? <Wifi className="w-3.5 h-3.5" /> : d === 'Odoo' ? <HardDrive className="w-3.5 h-3.5" /> : <Layers className="w-3.5 h-3.5" />

function PriorityBadge({ p }: { p: string }) {
  const { lang } = useLang()
  return p === 'Urgent'
    ? <span className="badge bg-red-500/10 text-red-300 border-red-500/20"><Zap className="w-3 h-3" />{priorityLabel('Urgent', lang)}</span>
    : <span className="badge bg-emerald-500/10 text-emerald-300 border-emerald-500/20">{priorityLabel('Normal', lang)}</span>
}

function DeptBadge({ d }: { d: string }) {
  const { lang } = useLang()
  return <span className="badge-category"><DeptIcon d={d} />{deptLabel(d, lang)}</span>
}

function ApprovalBadge({ status }: { status: string | null }) {
  const { lang } = useLang()
  const cls = status === 'pending' ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
    : status === 'approved' ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
    : status === 'rejected' ? 'bg-red-500/10 text-red-300 border-red-500/20' : ''
  return status ? <span className={`badge ${cls}`}>{approvalLabel(status, lang)}</span> : <span className="text-muted text-xs">—</span>
}

function ContactInfo({ t: ticket }: { t: Ticket }) {
  const items = [
    ticket.creator?.email && { icon: <AtSign className="w-3 h-3" />, label: ticket.creator.email },
    ticket.phone_number    && { icon: <Phone className="w-3 h-3" />, label: ticket.phone_number },
    ticket.ext_num         && { icon: <span className="text-[9px] font-bold">EXT</span>, label: ticket.ext_num },
    ticket.employee_number && { icon: <Hash className="w-3 h-3" />, label: ticket.employee_number },
  ].filter(Boolean) as { icon: React.ReactNode; label: string }[]
  if (!items.length) return null
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2.5">
      {items.map((item, i) => (
        <span key={i} className="flex items-center gap-1.5 text-xs text-muted" dir="ltr">
          <span className="text-muted/70">{item.icon}</span>{item.label}
        </span>
      ))}
    </div>
  )
}

// ── Open ticket card (memoised: re-renders only when its ticket changes) ─────
const OpenCard = memo(function OpenCard({ t: ticket, expanded, isEditor, isPrivileged, onEdit, onToggle }: {
  t: Ticket; expanded: boolean; isEditor: boolean; isPrivileged: boolean
  onEdit: (t: Ticket) => void; onToggle: (id: number) => void
}) {
  const { t, lang } = useLang()
  return (
    <div data-tilt className={`card cv-auto p-4 transition-colors hover:border-accent/30 ${ticket.priority === 'Urgent' ? 'border-red-500/25' : ''}`}>
      <button type="button" className="w-full text-start flex items-start gap-3"
        onClick={() => (isEditor ? onEdit(ticket) : onToggle(ticket.id))} aria-expanded={isEditor ? undefined : expanded}>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
            <span className="badge-open"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />{t('status.Open')}</span>
            <DeptBadge d={ticket.assigned_to} />
            <PriorityBadge p={ticket.priority} />
          </div>
          <p className="text-primary font-medium text-sm"><span dir="auto">{ticket.title}</span></p>
          {isPrivileged && ticket.creator && (
            <p className="text-muted text-xs mt-0.5">{t('ticket.by')} <span dir="auto">{ticket.creator.name}</span>
              {ticket.creator.role && <> · {roleLabel(ticket.creator.role, lang)}</>}</p>
          )}
        </div>
        <span className="text-muted text-xs hidden sm:block shrink-0 pt-0.5">{timeAgo(ticket.created_at)}</span>
        {!isEditor && <ChevronDown className={`w-4 h-4 text-muted shrink-0 mt-0.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />}
      </button>
      <AnimatePresence initial={false}>
        {expanded && !isEditor && (
          <motion.div key="details" className="overflow-hidden" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: dur(0.3), ease: EASE }}>
            <div className="mt-3 pt-3 border-t border-border">
              <p className="text-muted text-[11px] font-semibold uppercase tracking-wide mb-1">{t('ticket.description')}</p>
              <p className="text-primary text-sm whitespace-pre-line"><span dir="auto">{ticket.description}</span></p>
              <ContactInfo t={ticket} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
})

export default function Tickets() {
  const { user, isAdmin, isPrivileged, isEditor, userDept } = useAuth()
  const { t, lang } = useLang()
  const locationState = useLocation().state as { view?: string } | null
  const { data: tickets = [], isLoading } = useTickets()
  const { data: myPending = [] } = useApprovalsMy()
  const { data: myHistory = [] } = useApprovalsHistory()
  const approval = useApproval()
  const loading = useSkeleton(isLoading)

  const [showNew, setShowNew] = useState(false)
  const [editing, setEditing] = useState<Ticket | null>(null)
  const [expanded, setExpanded] = useState<number | null>(null)
  const [closedShown, setClosedShown] = useState(CLOSED_PAGE)
  const [activeDept, setActiveDept] = useState<DeptTab>((!isAdmin && userDept) ? userDept as DeptTab : 'All')
  const [view, setView] = useState<'tickets' | 'analysis' | 'approvals'>(
    locationState?.view === 'analysis' ? 'analysis' : locationState?.view === 'approvals' ? 'approvals' : 'tickets')
  const [analysisFocus, setAnalysisFocus] = useState<number | null>(null)
  const [analysisSort, setAnalysisSort] = useState<'count' | 'name'>('count')
  const [approvalTab, setApprovalTab] = useState<'overview' | 'pending' | 'history'>(isEditor ? 'overview' : 'pending')
  const [denyTicket, setDenyTicket] = useState<Ticket | null>(null)
  const [denyReason, setDenyReason] = useState('')

  const toggle = useMemo(() => (id: number) => setExpanded(e => (e === id ? null : id)), [])

  // One pass over the list for every derived set and count
  const derived = useMemo(() => {
    const deptCount: Record<string, number> = {}
    const closedByDept: Record<string, number> = {}
    const closed: Ticket[] = []
    for (const tk of tickets) {
      deptCount[tk.assigned_to] = (deptCount[tk.assigned_to] ?? 0) + 1
      if (tk.status === 'Closed') { closed.push(tk); closedByDept[tk.assigned_to] = (closedByDept[tk.assigned_to] ?? 0) + 1 }
    }
    const inDept = !isPrivileged || activeDept === 'All' ? tickets : tickets.filter(tk => tk.assigned_to === activeDept)
    return {
      deptCount, closedByDept, closed,
      openFiltered: inDept.filter(tk => tk.status === 'Open'),
      closedFiltered: inDept.filter(tk => tk.status === 'Closed'),
      deptTotal: inDept.length,
      approvalTickets: tickets.filter(tk => tk.approval_required),
    }
  }, [tickets, activeDept, isPrivileged])

  const closerStats = useMemo(() => {
    const map = new Map<number, { user: NonNullable<Ticket['closer']>; count: number; depts: Record<string, number> }>()
    for (const tk of derived.closed) {
      if (!tk.closer) continue
      const entry = map.get(tk.closer.id) ?? { user: tk.closer, count: 0, depts: {} }
      entry.count++
      entry.depts[tk.assigned_to] = (entry.depts[tk.assigned_to] ?? 0) + 1
      map.set(tk.closer.id, entry)
    }
    const arr = Array.from(map.values())
    return analysisSort === 'count' ? arr.sort((a, b) => b.count - a.count) : arr.sort((a, b) => a.user.name.localeCompare(b.user.name))
  }, [derived.closed, analysisSort])

  const focused = useMemo(
    () => (analysisFocus === null ? derived.closed : derived.closed.filter(tk => tk.closer?.id === analysisFocus)),
    [derived.closed, analysisFocus],
  )

  const confirmDeny = (e: React.FormEvent) => {
    e.preventDefault()
    if (!denyTicket || !denyReason.trim()) return
    approval.mutate({ id: denyTicket.id, action: 'reject', reason: denyReason.trim() })
    setDenyTicket(null); setDenyReason('')
  }

  const viewTabs = (
    <Tabs className="mb-5" value={view} onChange={setView} items={[
      { key: 'tickets', label: t('tickets.tab'), icon: <TicketCheck className="w-3.5 h-3.5" /> },
      ...(isEditor ? [{ key: 'analysis' as const, label: t('tickets.analysis'), icon: <BarChart3 className="w-3.5 h-3.5" /> }] : []),
      { key: 'approvals', label: t('tickets.approvals'), icon: <ShieldCheck className="w-3.5 h-3.5" />, badge: myPending.length },
    ]} />
  )

  // ── Tickets view ───────────────────────────────────────────────────────────
  const ticketsView = (
    <>
      {isPrivileged && (
        <Tabs className="mb-5" value={activeDept} onChange={setActiveDept} items={(['All', ...DEPTS] as DeptTab[]).map(d => ({
          key: d,
          label: d === 'All' ? t('common.all') : deptLabel(d, lang),
          icon: d !== 'All' ? <DeptIcon d={d} /> : undefined,
          count: d === 'All' ? tickets.length : derived.deptCount[d] ?? 0,
        }))} />
      )}

      <div className="flex items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-4 text-sm tabular">
          <span className="flex items-center gap-2 text-primary font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-400" /><CountLabel template={t('tickets.openCount')} value={derived.openFiltered.length} />
          </span>
          <span className="flex items-center gap-2 text-muted">
            <span className="w-2 h-2 rounded-full bg-muted" /><CountLabel template={t('tickets.closedCount')} value={derived.closedFiltered.length} />
          </span>
        </div>
        <button onClick={() => setShowNew(true)} className="btn-primary">
          <Plus className="w-4 h-4" /> {t('tickets.report')}
        </button>
      </div>

      {loading ? (
        <TicketsSkeleton />
      ) : derived.deptTotal === 0 ? (
        <EmptyState icon={<TicketCheck className="w-6 h-6" />} title={t('tickets.empty')} text={t('tickets.emptyHint')}
          action={<button onClick={() => setShowNew(true)} className="btn-primary"><Plus className="w-4 h-4" />{t('tickets.report')}</button>} />
      ) : (
        <div className="space-y-8">
          {derived.openFiltered.length > 0 && (
            <section>
              <h3 className="flex items-center gap-2 mb-3 text-sm font-semibold text-primary">
                <Clock className="w-4 h-4 text-emerald-400" />{t('status.Open')}
              </h3>
              {/* Filtering by department: cards that stay glide into place, others shrink away, new ones rise in */}
              <div className="space-y-2">
                <AnimatePresence mode="popLayout">
                  {derived.openFiltered.map((tk, i) => (
                    <motion.div key={tk.id} layout="position" variants={itemVariants} custom={i} initial="hidden" animate="show" exit="exit"
                      transition={layoutTransition}>
                      <OpenCard t={tk} expanded={expanded === tk.id} isEditor={isEditor} isPrivileged={isPrivileged}
                        onEdit={setEditing} onToggle={toggle} />
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </section>
          )}

          {derived.closedFiltered.length > 0 && (
            <section>
              <h3 className="flex items-center gap-2 mb-3 text-sm font-semibold text-muted">
                <CheckCircle2 className="w-4 h-4" />{t('status.Closed')}
                <span className="text-xs bg-surface-2 border border-border rounded-full px-2 py-0.5 tabular"><Count value={derived.closedFiltered.length} /></span>
              </h3>
              <div className="card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm whitespace-nowrap">
                    <thead>
                      <tr className="border-b border-border bg-surface-2">
                        <th className="th">{t('ticket.title')}</th>
                        <th className="th">{t('tickets.dept')}</th>
                        <th className="th">{t('ticket.priority')}</th>
                        {isPrivileged && <th className="th">{t('tickets.submittedBy')}</th>}
                        <th className="th">{t('tickets.closedBy')}</th>
                        <th className="th">{t('tickets.closedWhen')}</th>
                        <th className="th w-8"><span className="sr-only">{t('common.details')}</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      <AnimatePresence>
                      {derived.closedFiltered.slice(0, closedShown).map((tk, i) => (
                        <Fragment key={tk.id}>
                          <motion.tr layout="position" variants={rowVariants} custom={i} initial="hidden" animate="show" exit="exit"
                            transition={layoutTransition}
                            className="border-b border-border/40 hover:bg-surface-2/40 transition-colors cursor-pointer"
                            onClick={() => toggle(tk.id)} aria-expanded={expanded === tk.id}>
                            <td className="td"><p className="text-primary font-medium max-w-[28ch] truncate"><span dir="auto">{tk.title}</span></p></td>
                            <td className="td"><DeptBadge d={tk.assigned_to} /></td>
                            <td className="td"><PriorityBadge p={tk.priority} /></td>
                            {isPrivileged && (
                              <td className="td"><span className="flex items-center gap-1.5 text-muted text-xs"><User className="w-3 h-3" /><span dir="auto">{tk.creator?.name ?? '—'}</span></span></td>
                            )}
                            <td className="td">
                              {tk.closer ? (
                                <span className="flex items-center gap-1.5"><Avatar name={tk.closer.name} size="sm" /><span className="text-primary text-xs" dir="auto">{tk.closer.name}</span></span>
                              ) : <span className="text-muted text-xs">—</span>}
                            </td>
                            <td className="td text-muted text-xs">{timeAgo(tk.updated_at)}</td>
                            <td className="td text-muted"><ChevronDown className={`w-3.5 h-3.5 transition-transform ${expanded === tk.id ? 'rotate-180' : ''}`} /></td>
                          </motion.tr>
                          {expanded === tk.id && (
                            <motion.tr key="details" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                              transition={{ duration: dur(0.25), ease: EASE }} className="bg-surface-2/30 border-b border-border/40">
                              <td colSpan={isPrivileged ? 7 : 6} className="px-4 py-4 whitespace-normal">
                                <div className="space-y-3 max-w-3xl">
                                  <div>
                                    <p className="text-muted text-[11px] font-semibold uppercase tracking-wide mb-1">{t('ticket.description')}</p>
                                    <p className="text-primary text-sm whitespace-pre-line"><span dir="auto">{tk.description}</span></p>
                                    <ContactInfo t={tk} />
                                  </div>
                                  {tk.resolution_notes && (
                                    <div className="bg-emerald-500/8 border border-emerald-500/20 rounded-xl p-3">
                                      <p className="text-emerald-300 text-[11px] font-semibold uppercase tracking-wide mb-1">{t('ticket.resolution')}</p>
                                      <p className="text-primary text-sm whitespace-pre-line"><span dir="auto">{tk.resolution_notes}</span></p>
                                    </div>
                                  )}
                                  {isEditor && (
                                    <button onClick={e => { e.stopPropagation(); setEditing(tk) }} className="btn-secondary btn-sm">
                                      {t('tickets.editThis')}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </motion.tr>
                          )}
                        </Fragment>
                      ))}
                      </AnimatePresence>
                    </tbody>
                  </table>
                </div>
                {derived.closedFiltered.length > closedShown && (
                  <button onClick={() => setClosedShown(n => n + CLOSED_PAGE)}
                    className="w-full py-3 text-sm text-muted hover:text-primary hover:bg-surface-2/50 border-t border-border transition-colors tabular">
                    {t('common.showMore', { shown: closedShown, total: derived.closedFiltered.length })}
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  )

  // ── Analysis view ──────────────────────────────────────────────────────────
  const analysisView = loading ? <AnalysisSkeleton /> : analysisFocus !== null ? (
    <>
      <button onClick={() => setAnalysisFocus(null)} className="btn-ghost -ms-3 mb-4">
        <ChevronLeft className="w-4 h-4 rtl:-scale-x-100" />{t('tickets.backToOverview')}
      </button>
      <p className="text-primary font-semibold mb-3">
        {t('tickets.closedByName', { name: closerStats.find(s => s.user.id === analysisFocus)?.user.name ?? '—' })}
        <span className="text-muted font-normal text-sm ms-2 tabular">({t('tickets.nTickets', { n: focused.length })})</span>
      </p>
      <div className="card overflow-hidden"><div className="overflow-x-auto">
        <table className="w-full text-sm whitespace-nowrap">
          <thead><tr className="border-b border-border bg-surface-2">
            <th className="th">{t('ticket.title')}</th><th className="th">{t('tickets.dept')}</th><th className="th">{t('ticket.priority')}</th>
            <th className="th">{t('tickets.submittedBy')}</th><th className="th">{t('tickets.closedWhen')}</th>
          </tr></thead>
          <tbody>
            {focused.map((tk, i) => (
              <motion.tr key={tk.id} variants={rowVariants} custom={i} initial="hidden" animate="show" className="border-b border-border/40 hover:bg-surface-2/40">
                <td className="td text-primary font-medium"><span dir="auto">{tk.title}</span></td>
                <td className="td"><DeptBadge d={tk.assigned_to} /></td>
                <td className="td"><PriorityBadge p={tk.priority} /></td>
                <td className="td text-muted text-xs"><span dir="auto">{tk.creator?.name ?? '—'}</span></td>
                <td className="td text-muted text-xs">{timeAgo(tk.updated_at)}</td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div></div>
    </>
  ) : (
    <>
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <p className="text-primary font-semibold">
          {t('tickets.closedOverview')}
          <span className="text-muted font-normal text-sm ms-2 tabular">({t('tickets.nTotal', { n: derived.closed.length })})</span>
        </p>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-muted">{t('tickets.sortBy')}</span>
          <div className="flex gap-1 p-1 rounded-xl bg-surface-2 border border-border">
            {(['count', 'name'] as const).map(s => (
              <button key={s} onClick={() => setAnalysisSort(s)}
                className={`seg relative h-7 px-3 text-xs rounded-lg border-0 bg-transparent ${analysisSort === s ? '!text-white' : ''}`}>
                {analysisSort === s && (
                  <motion.span layoutId="analysis-sort" className="absolute inset-0 -z-10 rounded-lg bg-accent"
                    transition={{ type: 'spring', stiffness: 500, damping: 38 }} />
                )}
                <span className="relative">{t(s === 'count' ? 'tickets.sortCount' : 'tickets.sortName')}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        {DEPTS.map((d, i) => (
          <motion.div key={d} data-tilt variants={itemVariants} custom={i} initial="hidden" animate="show" className="card p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-surface-2 border border-border flex items-center justify-center text-muted"><DeptIcon d={d} /></div>
            <div>
              <p className="text-muted text-xs">{deptLabel(d, lang)}</p>
              <p className="text-primary font-bold text-xl tabular"><Count value={derived.closedByDept[d] ?? 0} /></p>
            </div>
          </motion.div>
        ))}
      </div>
      {closerStats.length === 0 ? (
        <div className="card"><EmptyState icon={<BarChart3 className="w-6 h-6" />} title={t('tickets.noClosed')} /></div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {closerStats.map(({ user: u, count, depts }, i) => (
            // Changing the sort makes the cards glide to their new order
            <motion.div key={u.id} layout="position" variants={itemVariants} custom={i} initial="hidden" animate="show"
              transition={layoutTransition} className="flex">
            <button data-tilt onClick={() => setAnalysisFocus(u.id)}
              className="card p-4 text-start flex-1 hover:border-accent/30 hover:bg-surface-2/50 transition-colors">
              <div className="flex items-center gap-2.5 mb-3">
                <Avatar name={u.name} />
                <div className="min-w-0">
                  <p className="text-primary text-sm font-medium truncate"><span dir="auto">{u.name}</span></p>
                  <p className="text-muted text-xs">{u.role ? roleLabel(u.role, lang) : t('tickets.staff')}</p>
                </div>
              </div>
              <p className="text-accent text-2xl font-bold tabular"><Count value={count} /></p>
              <p className="text-muted text-xs mt-0.5">{t('tickets.ticketsClosed')}</p>
              <div className="flex flex-wrap gap-1 mt-2">
                {Object.entries(depts).map(([dept, n]) => (
                  <span key={dept} className="badge bg-surface-2 text-muted border-border tabular">{deptLabel(dept, lang)}: {n}</span>
                ))}
              </div>
            </button>
            </motion.div>
          ))}
        </div>
      )}
    </>
  )

  // ── Approvals view ─────────────────────────────────────────────────────────
  const tableHead = (keys: TKey[]) => (
    <thead><tr className="border-b border-border bg-surface-2">{keys.map(k => <th key={k} className="th">{t(k)}</th>)}</tr></thead>
  )
  const approvalsView = (
    <>
      <Tabs className="mb-5" value={approvalTab} onChange={setApprovalTab} items={[
        ...(isEditor ? [{ key: 'overview' as const, label: t('approvals.overview'), count: derived.approvalTickets.length }] : []),
        { key: 'pending', label: t('approval.pending'), badge: myPending.length },
        { key: 'history', label: t('approvals.history'), count: myHistory.length },
      ]} />

      <AnimatePresence mode="wait" initial={false}>
      <motion.div key={approvalTab} variants={viewVariants} initial="enter" animate="center" exit="leave">
      {approvalTab === 'overview' && isEditor && (derived.approvalTickets.length === 0 ? (
        <div className="card"><EmptyState icon={<ShieldCheck className="w-6 h-6" />} title={t('approvals.noneYet')} /></div>
      ) : (
        <div className="card overflow-hidden"><div className="overflow-x-auto">
          <table className="w-full text-sm whitespace-nowrap">
            {tableHead(['approvals.ticket', 'tickets.submittedBy', 'approvals.approver', 'approvals.status', 'approvals.resolvedBy'])}
            <tbody>
              {derived.approvalTickets.map((tk, i) => (
                <motion.tr key={tk.id} variants={rowVariants} custom={i} initial="hidden" animate="show" className="border-b border-border/40 hover:bg-surface-2/40 cursor-pointer" onClick={() => setEditing(tk)}>
                  <td className="td"><p className="text-primary font-medium"><span dir="auto">{tk.title}</span></p><p className="text-muted text-xs">{deptLabel(tk.assigned_to, lang)}</p></td>
                  <td className="td text-muted text-xs"><span dir="auto">{tk.creator?.name ?? '—'}</span></td>
                  <td className="td text-muted text-xs"><span dir="auto">{tk.approver?.name ?? '—'}</span></td>
                  <td className="td"><ApprovalBadge status={tk.approval_status} /></td>
                  <td className="td text-muted text-xs"><span dir="auto">{tk.approval_resolver?.name ?? '—'}</span></td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div></div>
      ))}

      {approvalTab === 'pending' && (myPending.length === 0 ? (
        <div className="card"><EmptyState icon={<ShieldCheck className="w-6 h-6" />} title={t('approvals.nonePending')} /></div>
      ) : (
        <div className="space-y-3">
          <AnimatePresence mode="popLayout">
          {myPending.map((tk, i) => (
            <motion.div key={tk.id} layout="position" variants={itemVariants} custom={i} initial="hidden" animate="show"
              exit={{ opacity: 0, x: 40 * (document.documentElement.dir === 'rtl' ? -1 : 1), transition: { duration: dur(0.25) } }}
              transition={layoutTransition} className="card p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap mb-1.5"><DeptBadge d={tk.assigned_to} /><PriorityBadge p={tk.priority} /></div>
                  <p className="text-primary font-medium text-sm"><span dir="auto">{tk.title}</span></p>
                  <p className="text-muted text-xs mt-1 line-clamp-2"><span dir="auto">{tk.description}</span></p>
                  {tk.creator && <p className="text-muted text-xs mt-1">{t('approvals.requestedBy')} <span className="text-primary" dir="auto">{tk.creator.name}</span></p>}
                </div>
                <span className="text-muted text-xs shrink-0">{timeAgo(tk.created_at)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => approval.mutate({ id: tk.id, action: 'approve' })} className="btn-success btn-sm h-9">
                  <ThumbsUp className="w-3.5 h-3.5" />{t('approvals.approve')}
                </button>
                <button onClick={() => { setDenyTicket(tk); setDenyReason('') }} className="btn-danger btn-sm h-9">
                  <ThumbsDown className="w-3.5 h-3.5" />{t('approvals.deny')}
                </button>
              </div>
            </motion.div>
          ))}
          </AnimatePresence>
        </div>
      ))}

      {approvalTab === 'history' && (myHistory.length === 0 ? (
        <div className="card"><EmptyState icon={<ShieldCheck className="w-6 h-6" />} title={t('approvals.noneResolved')} /></div>
      ) : (
        <div className="card overflow-hidden"><div className="overflow-x-auto">
          <table className="w-full text-sm whitespace-nowrap">
            {tableHead(['approvals.ticket', 'tickets.submittedBy', 'approvals.status', 'approvals.reason', 'approvals.resolved'])}
            <tbody>
              {myHistory.map((tk, i) => (
                <motion.tr key={tk.id} variants={rowVariants} custom={i} initial="hidden" animate="show" className="border-b border-border/40 hover:bg-surface-2/40">
                  <td className="td"><p className="text-primary font-medium"><span dir="auto">{tk.title}</span></p><p className="text-muted text-xs">{deptLabel(tk.assigned_to, lang)}</p></td>
                  <td className="td text-muted text-xs"><span dir="auto">{tk.creator?.name ?? '—'}</span></td>
                  <td className="td"><ApprovalBadge status={tk.approval_status} /></td>
                  <td className="td text-muted text-xs max-w-[200px] truncate"><span dir="auto">{tk.resolution_notes ?? '—'}</span></td>
                  <td className="td text-muted text-xs">{timeAgo(tk.approval_resolved_at ?? tk.updated_at)}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div></div>
      ))}
      </motion.div>
      </AnimatePresence>
    </>
  )

  return (
    <Layout
      title={isAdmin ? t('tickets.titleAll') : isPrivileged ? t('tickets.titleRole', { role: roleLabel(user?.role, lang) }) : t('tickets.titleMine')}
      subtitle={isAdmin ? t('tickets.subtitleAll') : isPrivileged ? t('tickets.subtitleRole') : t('tickets.subtitleMine')}
    >
      {viewTabs}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={view} variants={viewVariants} initial="enter" animate="center" exit="leave">
          {view === 'analysis' && isEditor ? analysisView : view === 'approvals' ? approvalsView : ticketsView}
        </motion.div>
      </AnimatePresence>

      {denyTicket && (
        <Modal size="md" title={t('approvals.denyTitle')} subtitle={<span dir="auto">{denyTicket.title}</span>}
          icon={<ShieldX className="w-5 h-5" />} onClose={() => setDenyTicket(null)} onSubmit={confirmDeny}
          footer={<FormActions onCancel={() => setDenyTicket(null)} submitLabel={t('approvals.confirmDeny')} variant="danger" disabled={!denyReason.trim()} />}>
          <Field label={t('approvals.reason')} required>
            <textarea value={denyReason} onChange={e => setDenyReason(e.target.value)} rows={4}
              placeholder={t('approvals.reasonPlaceholder')} className="input" dir="auto" />
          </Field>
        </Modal>
      )}

      <Suspense fallback={null}>
        {showNew && <NewTicketModal onClose={() => setShowNew(false)} />}
        {editing && <EditTicketModal ticket={editing} onClose={() => setEditing(null)} />}
      </Suspense>
    </Layout>
  )
}
