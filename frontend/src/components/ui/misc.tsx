// Small shared building blocks: underline tabs, empty states, count badges.
import { useId } from 'react'
import { motion } from 'framer-motion'
export interface TabItem<K extends string> { key: K; label: React.ReactNode; icon?: React.ReactNode; count?: number; badge?: number }

export function Tabs<K extends string>({ items, value, onChange, className = '' }: {
  items: TabItem<K>[]; value: K; onChange: (k: K) => void; className?: string
}) {
  const group = useId()
  return (
    <div role="tablist" className={`shrink-0 flex items-center gap-1 border-b border-border overflow-x-auto scrollbar-none ${className}`}>
      {items.map(it => (
        <button key={it.key} role="tab" aria-selected={value === it.key} onClick={() => onChange(it.key)} className="tab relative">
          {/* The underline slides from the old tab to the new one */}
          {value === it.key && (
            <motion.span layoutId={`tab-line-${group}`} className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent"
              transition={{ type: 'spring', stiffness: 520, damping: 38 }} />
          )}
          {it.icon}{it.label}
          {it.count != null && <span className="text-xs opacity-60 tabular">{it.count}</span>}
          {!!it.badge && <CountBadge n={it.badge} />}
        </button>
      ))}
    </div>
  )
}

export const CountBadge = ({ n }: { n: number }) => (
  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-accent text-white text-[10px] font-bold flex items-center justify-center shrink-0 tabular">
    {n > 9 ? '9+' : n}
  </span>
)

export function EmptyState({ icon, title, text, action }: {
  icon: React.ReactNode; title: React.ReactNode; text?: React.ReactNode; action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-6 gap-2">
      <div className="w-12 h-12 rounded-2xl bg-surface-2 border border-border flex items-center justify-center text-muted mb-2">{icon}</div>
      <p className="text-primary font-medium">{title}</p>
      {text && <p className="text-muted text-sm max-w-sm">{text}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export const Avatar = ({ name, size = 'md' }: { name?: string | null; size?: 'sm' | 'md' | 'lg' }) => {
  const s = size === 'sm' ? 'w-6 h-6 text-[10px]' : size === 'lg' ? 'w-14 h-14 text-xl' : 'w-9 h-9 text-sm'
  return (
    <span className={`${s} rounded-full bg-accent-gradient flex items-center justify-center shrink-0 text-white font-bold`} aria-hidden>
      {name?.trim().charAt(0).toUpperCase() || '?'}
    </span>
  )
}
