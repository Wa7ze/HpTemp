// Skeleton placeholders shaped like the content they stand in for, so the page
// keeps its layout while data loads (no spinner, no layout jump).
export const Skeleton = ({ className = '' }: { className?: string }) => <div className={`skeleton ${className}`} aria-hidden />

export function TableSkeleton({ rows = 8, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="card overflow-hidden" aria-busy="true">
      <div className="flex gap-6 px-4 py-3 border-b border-border bg-surface-2">
        {Array.from({ length: cols }, (_, i) => <Skeleton key={i} className="h-3 w-16" />)}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-6 px-4 py-3.5 border-b border-border/40">
          {Array.from({ length: cols }, (_, c) => (
            <Skeleton key={c} className={`h-3.5 ${c === 0 ? 'w-36' : c % 3 === 0 ? 'w-12' : 'w-24'}`} />
          ))}
        </div>
      ))}
    </div>
  )
}

export function CardListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-2" aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card p-4 flex items-start gap-3">
          <div className="flex-1 space-y-2.5">
            <div className="flex gap-2"><Skeleton className="h-5 w-14 rounded-full" /><Skeleton className="h-5 w-20 rounded-full" /></div>
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-3 w-16" />
        </div>
      ))}
    </div>
  )
}

export function UserGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2" aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card p-4 flex items-center gap-3">
          <Skeleton className="w-9 h-9 rounded-full" />
          <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-1/2" /><Skeleton className="h-3 w-2/3" /></div>
        </div>
      ))}
    </div>
  )
}

/** Whole-app shell shown while a page's code chunk downloads for the first time. */
export function ShellSkeleton() {
  return (
    <div className="flex h-screen overflow-hidden" aria-busy="true">
      <div className="hidden md:flex w-56 shrink-0 flex-col gap-2 border-e border-border p-3 bg-surface/80">
        <Skeleton className="h-9 w-32 mb-4" />
        {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-9" />)}
      </div>
      <div className="flex-1 p-4 md:p-7 space-y-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-72" />
        <div className="pt-4"><CardListSkeleton count={4} /></div>
      </div>
    </div>
  )
}
