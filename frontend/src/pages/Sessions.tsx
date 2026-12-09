import { memo, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Layout from '../components/Layout'
import { Activity, Clock, UserMinus, RefreshCw } from 'lucide-react'
import api from '../lib/api'
import { useLang, type TKey } from '../i18n'
import { roleBadge, roleLabel } from '../lib/labels'
import { fmtDate } from '../lib/format'
import { qk } from '../lib/queries'
import { LayoutGroup, motion } from 'framer-motion'
import { SessionsSkeleton, PingDot } from '../components/ui/Skeleton'
import Count from '../components/ui/Count'
import { useSkeleton, itemVariants, layoutTransition } from '../lib/motion'
import { Avatar } from '../components/ui/misc'
import type { AppUser } from '../lib/types'

const ACTIVE_CUTOFF_MS = 2 * 3_600_000   // 2 hours → active
const AUTO_REFRESH_MS  = 8 * 3_600_000   // 8 hours → auto-refresh
type Status = 'active' | 'inactive' | 'never'

function hm(diff: number) {
  return { h: Math.floor(diff / 3_600_000), m: Math.floor((diff % 3_600_000) / 60_000) }
}

/** "Updated 5 min ago" — owns the one-minute timer so only this text re-renders. */
function UpdatedAgo({ since }: { since: number }) {
  const { t } = useLang()
  const [, tick] = useState(0)
  useEffect(() => { const id = setInterval(() => tick(x => x + 1), 60_000); return () => clearInterval(id) }, [])
  const diff = Date.now() - since
  if (diff < 60_000) return <>{t('sessions.updatedJustNow')}</>
  const { h, m } = hm(diff)
  return <>{t('sessions.updatedAgo', { d: h > 0 ? t('time.hm', { h, m }) : t('time.m', { m }) })}</>
}

// Deduplicate by email — keep the record with the most recent last_login
function dedupe(data: AppUser[]) {
  const seen = new Map<string, AppUser>()
  for (const u of data) {
    const key = u.email.toLowerCase()
    const existing = seen.get(key)
    if (!existing || (u.last_login && (!existing.last_login || u.last_login > existing.last_login))) seen.set(key, u)
  }
  return Array.from(seen.values())
}

const UserCard = memo(function UserCard({ user, status, refAt, i }: { user: AppUser; status: Status; refAt: number; i: number }) {
  const { t, lang } = useLang()
  const dot = status === 'active' ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.55)]' : status === 'inactive' ? 'bg-stone-500' : 'bg-red-500/60'
  let duration = ''
  if (user.last_login && status === 'inactive') {
    const { h, m } = hm(Math.max(0, refAt - new Date(user.last_login).getTime()))
    duration = h > 0 ? t('time.hm', { h, m }) : t('time.m', { m })
  }
  return (
    // layoutId: when a refresh moves someone between sections, their card glides there
    <motion.div layoutId={`session-${user.id}`} variants={itemVariants} custom={i} initial="hidden" animate="show" transition={layoutTransition} className="flex">
    <div data-tilt className="card cv-auto p-4 flex items-center gap-3 flex-1 min-w-0">
      <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} />
      <Avatar name={user.name} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap mb-0.5">
          <p className="text-primary text-sm font-medium"><span dir="auto">{user.name}</span></p>
          <span className={`badge ${roleBadge(user.role)}`}>{roleLabel(user.role, lang)}</span>
        </div>
        <p className="text-muted text-xs truncate rtl:text-right" dir="ltr">{user.email}</p>
      </div>
      <div className="text-end shrink-0 tabular">
        {user.last_login ? status === 'active' ? (
          <>
            <p className="text-xs font-medium text-emerald-300 mb-0.5">{t('sessions.online')}</p>
            <p className="text-xs text-muted">{fmtDate(user.last_login, 'h:mm aa')}</p>
          </>
        ) : (
          <>
            <p className="text-xs text-primary">{t('sessions.since', { time: fmtDate(user.last_login, 'h:mm aa') })}</p>
            <p className="text-[11px] text-muted">{duration}</p>
          </>
        ) : <span className="text-xs text-red-400/80">{t('sessions.never')}</span>}
      </div>
    </div>
    </motion.div>
  )
})

function Section({ title, list, status, iconBg, icon, refAt }: {
  title: TKey; list: AppUser[]; status: Status; iconBg: string; icon: React.ReactNode; refAt: number
}) {
  const { t } = useLang()
  return (
    <section>
      <div className="flex items-center gap-2.5 mb-3">
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${iconBg}`}>{icon}</div>
        <h2 className="text-sm font-semibold text-primary">{t(title)}</h2>
        <span className="text-xs text-muted bg-surface-2 border border-border rounded-full px-2.5 py-0.5 tabular"><Count value={list.length} /></span>
      </div>
      {list.length === 0 ? (
        <div className="card p-5 text-center text-muted text-sm">{t('common.none')}</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
          {list.map((u, i) => <UserCard key={u.id} user={u} status={status} refAt={refAt} i={i} />)}
        </div>
      )}
    </section>
  )
}

export default function Sessions() {
  const { t } = useLang()
  const { data, isLoading, isFetching, refetch, dataUpdatedAt } = useQuery({
    queryKey: qk.users,
    queryFn: () => api.get<AppUser[]>('/users').then(r => r.data),
    refetchInterval: AUTO_REFRESH_MS,
    staleTime: 60_000,
  })
  const loading = useSkeleton(isLoading)

  // Active = logged in within the last 2 h at the time of the last refresh
  const { active, inactive, never } = useMemo(() => {
    const users = dedupe(data ?? [])
    const cutoff = dataUpdatedAt - ACTIVE_CUTOFF_MS
    const at = (u: AppUser) => (u.last_login ? new Date(u.last_login).getTime() : 0)
    return {
      active:   users.filter(u => u.last_login && at(u) > cutoff),
      inactive: users.filter(u => u.last_login && at(u) <= cutoff),
      never:    users.filter(u => !u.last_login),
    }
  }, [data, dataUpdatedAt])

  const summary: [TKey, number, string][] = [
    ['sessions.activeShort', active.length, 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.55)]'],
    ['sessions.inactive', inactive.length, 'bg-stone-500'],
    ['sessions.neverShort', never.length, 'bg-red-500/60'],
  ]

  return (
    <Layout title={t('sessions.title')} subtitle={t('sessions.subtitle')}>
      <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
        <p className="flex items-center gap-1.5 text-muted text-xs">
          <RefreshCw className="w-3 h-3" />
          {dataUpdatedAt ? <UpdatedAgo since={dataUpdatedAt} /> : '—'}
          <span className="opacity-50">· {t('sessions.autoRefresh')}</span>
        </p>
        <button onClick={() => refetch()} disabled={isFetching} className="btn-secondary btn-sm">
          <RefreshCw className={`w-3 h-3 ${isFetching ? 'animate-spin' : ''}`} />{t('sessions.refresh')}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3 sm:gap-4 mb-7">
        {summary.map(([label, n, dot], i) => (
          <div key={label} data-tilt className="card p-4 flex items-center gap-3">
            {loading ? <PingDot delay={i * 0.3} /> : <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dot}`} />}
            <div className="min-w-0">
              <p className="text-muted text-xs truncate">{t(label)}</p>
              <p className="text-primary font-bold text-2xl leading-none mt-1 tabular">{loading ? '—' : <Count value={n} />}</p>
            </div>
          </div>
        ))}
      </div>

      {loading ? <SessionsSkeleton /> : (
        <LayoutGroup>
        <div className="space-y-8">
          <Section title="sessions.activeTitle" list={active} status="active" refAt={dataUpdatedAt}
            iconBg="bg-emerald-500/15 text-emerald-400" icon={<Activity className="w-3.5 h-3.5" />} />
          <Section title="sessions.inactiveTitle" list={inactive} status="inactive" refAt={dataUpdatedAt}
            iconBg="bg-surface-2 text-muted" icon={<Clock className="w-3.5 h-3.5" />} />
          <Section title="sessions.neverTitle" list={never} status="never" refAt={dataUpdatedAt}
            iconBg="bg-red-500/10 text-red-400" icon={<UserMinus className="w-3.5 h-3.5" />} />
        </div>
        </LayoutGroup>
      )}
    </Layout>
  )
}
