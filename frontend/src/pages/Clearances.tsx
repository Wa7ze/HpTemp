import Layout from '../components/Layout'
import { RotateCcw, UserX, Loader2 } from 'lucide-react'
import { useLang } from '../i18n'
import { timeAgo } from '../lib/format'
import { useClearances, useRestoreDevice } from '../lib/queries'
import { AnimatePresence, motion } from 'framer-motion'
import { ClearancesSkeleton } from '../components/ui/Skeleton'
import { useSkeleton, rowVariants, layoutTransition } from '../lib/motion'
import { EmptyState } from '../components/ui/misc'

export default function Clearances() {
  const { t } = useLang()
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useClearances()
  const restore = useRestoreDevice()
  const loading = useSkeleton(isLoading)
  const devices = data?.pages.flatMap(p => p.items) ?? []
  const total = data?.pages[data.pages.length - 1]?.total ?? 0

  return (
    <Layout title={t('clearances.title')} subtitle={t('clearances.subtitle')}>
      {loading ? (
        <ClearancesSkeleton />
      ) : devices.length === 0 ? (
        <div className="card"><EmptyState icon={<UserX className="w-6 h-6" />} title={t('clearances.empty')} text={t('clearances.emptyHint')} /></div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm whitespace-nowrap">
              <thead>
                <tr className="border-b border-border bg-surface-2">
                  <th className="th">{t('clearances.employee')}</th>
                  <th className="th">{t('device.location')}</th>
                  <th className="th">{t('inventory.brandModel')}</th>
                  <th className="th">{t('device.computerName')}</th>
                  <th className="th">{t('clearances.cleared')}</th>
                  <th className="th">{t('clearances.notes')}</th>
                  <th className="th"><span className="sr-only">{t('common.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                <AnimatePresence initial={true}>
                {devices.map((d, i) => (
                  <motion.tr key={d.id} layout="position" variants={rowVariants} custom={i} initial="hidden" animate="show" exit="exit"
                    transition={layoutTransition} className="border-b border-border/40 hover:bg-surface-2/40 transition-colors">
                    <td className="td">
                      <p className="text-primary font-medium"><span dir="auto">{d.assigned_user?.name ?? '—'}</span></p>
                      <p className="text-muted text-xs"><span dir="ltr">{d.assigned_user?.email ?? ''}</span></p>
                    </td>
                    <td className="td text-muted"><span dir="auto">{d.location ?? '—'}</span></td>
                    <td className="td">
                      <p className="text-primary"><span dir="auto">{d.brand ?? '—'}</span></p>
                      <p className="text-muted text-xs"><span dir="auto">{d.model ?? ''}</span></p>
                    </td>
                    <td className="td font-mono text-xs text-primary"><span dir="ltr">{d.device_name ?? '—'}</span></td>
                    <td className="td text-muted text-xs">{timeAgo(d.cleared_at)}</td>
                    <td className="td text-muted text-xs max-w-48 truncate" dir="auto">
                      {d.clearance_notes ?? <span className="text-muted-2 italic">{t('clearances.noNotes')}</span>}
                    </td>
                    <td className="td">
                      <button onClick={() => restore.mutate(d.id)} disabled={restore.isPending && restore.variables === d.id}
                        className="btn-sm btn bg-accent/10 text-accent border border-accent/20 hover:bg-accent/20">
                        <RotateCcw className="w-3 h-3" />{t('clearances.restore')}
                      </button>
                    </td>
                  </motion.tr>
                ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-border">
            <p className="text-muted text-xs tabular">{t('clearances.count', { shown: devices.length, total })}</p>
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
