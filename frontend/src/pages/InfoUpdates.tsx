import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Layout from '../components/Layout'
import { History, ChevronDown, RotateCcw, Star, Loader2, ArrowRight } from 'lucide-react'
import api, { errorMessage } from '../lib/api'
import { useLang } from '../i18n'
import { fieldLabel } from '../lib/labels'
import { fmtDate } from '../lib/format'
import { qk, useInfoLogs } from '../lib/queries'
import { toast } from '../lib/toast'
import { AnimatePresence, motion } from 'framer-motion'
import { InfoUpdatesSkeleton } from '../components/ui/Skeleton'
import { useSkeleton, itemVariants, layoutTransition, EASE, fromStart, dur } from '../lib/motion'
import { EmptyState, Avatar } from '../components/ui/misc'
import type { InfoLog } from '../lib/types'

export default function InfoUpdates() {
  const { t, lang } = useLang()
  const qc = useQueryClient()
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfoLogs()
  const [expanded, setExpanded] = useState<number | null>(null)
  const loading = useSkeleton(isLoading)

  const revert = useMutation({
    mutationFn: (log: InfoLog) => api.post(`/users/info-logs/${log.id}/revert`),
    onSuccess: () => toast.success(t('info.reverted')),
    onError: e => toast.error(errorMessage(e, 'err.revertFailed')),
    onSettled: () => { qc.invalidateQueries({ queryKey: qk.infoLogs }); qc.invalidateQueries({ queryKey: qk.users }) },
  })

  const logs = useMemo(() => data?.pages.flatMap(p => p.items) ?? [], [data])
  const total = data?.pages[data.pages.length - 1]?.total ?? 0
  const grouped = useMemo(() => {
    const m = new Map<number, InfoLog[]>()
    for (const log of logs) m.set(log.user_id, [...(m.get(log.user_id) ?? []), log])
    return [...m.values()]
  }, [logs])

  return (
    <Layout title={t('info.title')} subtitle={t('info.subtitle')}>
      {loading ? (
        <InfoUpdatesSkeleton />
      ) : logs.length === 0 ? (
        <div className="card"><EmptyState icon={<History className="w-6 h-6" />} title={t('info.empty')} /></div>
      ) : (
        <div className="space-y-3">
          {grouped.map((userLogs, i) => {
            const user = userLogs[0].user
            const uid = userLogs[0].user_id
            const isExpanded = expanded === uid
            return (
              <motion.div key={uid} layout="position" variants={itemVariants} custom={i} initial="hidden" animate="show"
                transition={layoutTransition} className="card overflow-hidden">
                <button onClick={() => setExpanded(isExpanded ? null : uid)} aria-expanded={isExpanded}
                  className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-surface-2/60 transition-colors text-start">
                  <Avatar name={user?.name} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-primary text-sm font-medium"><span dir="auto">{user?.name ?? '—'}</span></p>
                      {userLogs.some(l => l.is_first_login) && (
                        <span className="badge bg-amber-500/15 text-amber-300 border-amber-500/25"><Star className="w-2.5 h-2.5" />{t('info.firstLogin')}</span>
                      )}
                    </div>
                    <p className="text-muted text-xs truncate rtl:text-right" dir="ltr">{user?.email ?? ''}</p>
                  </div>
                  <span className="badge bg-surface-2 text-muted border-border tabular">{t('info.updates', { n: userLogs.length })}</span>
                  <ChevronDown className={`w-4 h-4 text-muted shrink-0 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                </button>

                <AnimatePresence initial={false}>
                {isExpanded && (
                  <motion.div key="body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: dur(0.32), ease: EASE }} className="border-t border-border divide-y divide-border/40 overflow-hidden">
                    {userLogs.map((log, k) => (
                      <motion.div key={log.id} className="px-4 py-3 flex items-start gap-3"
                        initial={{ opacity: 0, x: fromStart(12) }} animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: dur(0.3), ease: EASE, delay: dur(0.08 + Math.min(k, 10) * 0.04) }}>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-semibold text-primary">{fieldLabel(log.field_name, lang)}</span>
                            {log.is_first_login && (
                              <span className="badge bg-amber-500/15 text-amber-300 border-amber-500/25"><Star className="w-2.5 h-2.5" />{t('info.firstLogin')}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs flex-wrap">
                            <span className="text-muted line-through" dir="auto">{log.old_value ?? '—'}</span>
                            <ArrowRight className="w-3 h-3 text-muted rtl:-scale-x-100" />
                            <span className="text-emerald-300 font-medium" dir="auto">{log.new_value ?? '—'}</span>
                          </div>
                          <p className="mt-1 text-[11px] text-muted">
                            {fmtDate(log.created_at)}
                            {log.changed_by && log.changed_by.id !== log.user_id && <> · {t('ticket.by')} <span dir="auto">{log.changed_by.name}</span></>}
                          </p>
                        </div>
                        <button onClick={() => revert.mutate(log)} disabled={revert.isPending}
                          className="btn-secondary btn-sm shrink-0" title={t('info.revertHint')}>
                          {revert.isPending && revert.variables?.id === log.id
                            ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                          {t('info.revert')}
                        </button>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
                </AnimatePresence>
              </motion.div>
            )
          })}
          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-muted text-xs tabular">{t('info.count', { shown: logs.length, total })}</p>
            {hasNextPage && (
              <button onClick={() => fetchNextPage()} disabled={isFetchingNextPage} className="btn-secondary btn-sm">
                {isFetchingNextPage && <Loader2 className="w-3 h-3 animate-spin" />}{t('common.loadMore')}
              </button>
            )}
          </div>
        </div>
      )}
    </Layout>
  )
}
