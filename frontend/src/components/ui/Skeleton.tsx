// Skeleton placeholders shaped like the content they stand in for.
// Every page has its own shape AND its own motion, so loading is recognisable per page:
//   Dashboard  → digits roll like an odometer, bars charge
//   Tickets    → cards drop in one after another
//   Analysis   → equaliser bars bounce
//   Inventory  → a scan beam sweeps down the table, rows light up as it passes
//   Clearances → rows slide in and sweep away (being "cleared")
//   Sessions   → avatars send out radar pings, status dots blink
//   Info logs  → lines type themselves out with a caret
import type { CSSProperties } from 'react'

export const Skeleton = ({ className = '' }: { className?: string }) => <div className={`skeleton ${className}`} aria-hidden />

/** A plain block used inside the page skeletons (motion comes from the parent). */
const B = ({ className = '', style }: { className?: string; style?: CSSProperties }) => <div className={`skel ${className}`} style={style} aria-hidden />
const d = (s: number): CSSProperties => ({ animationDelay: `${s}s` })

// ── Dashboard: odometer digits + charging bars ────────────────────────────────
function Odometer({ seed }: { seed: number }) {
  return (
    <div className="flex gap-1.5 h-[60px]">
      {[0, 1, 2].map(i => (
        <div key={i} className="w-9 h-full rounded-lg bg-surface-2 overflow-hidden">
          <div className="skel-roll flex flex-col gap-2 p-1.5" style={{ animationDuration: `${0.7 + ((seed + i) % 3) * 0.25}s` }}>
            {Array.from({ length: 8 }, (_, k) => <div key={k} className="h-[10px] rounded bg-surface-3" />)}
          </div>
        </div>
      ))}
    </div>
  )
}
export function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 sm:grid-rows-2 gap-4 sm:flex-1 sm:min-h-0" aria-busy="true">
      {[0, 1, 2, 3].map(i => (
        <div key={i} className={`card p-6 flex flex-col ${i === 0 ? 'border-accent/30 bg-accent/5' : ''}`}>
          <div className="flex items-start justify-between mb-3">
            <B className="h-3 w-24" />
            <div className="skel-spin w-10 h-10 rounded-xl" />
          </div>
          <Odometer seed={i} />
          <B className="h-3 w-32 mt-3" />
          <div className="mt-auto pt-6 space-y-4">
            {[0, 1].map(k => (
              <div key={k}>
                <div className="flex justify-between mb-1.5"><B className="h-2.5 w-16" /><B className="h-2.5 w-6" /></div>
                <div className="h-1.5 rounded-full bg-surface-3 overflow-hidden">
                  <div className="skel-charge h-full rounded-full bg-accent/60" style={d(i * 0.15 + k * 0.3)} />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Tickets: cards drop in one after another ─────────────────────────────────
export function TicketsSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-2" aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skel-drop card p-4 flex items-start gap-3" style={d(i * 0.11)}>
          <div className="flex-1 space-y-2.5">
            <div className="flex gap-2"><B className="h-5 w-14 rounded-full" /><B className="h-5 w-20 rounded-full" /><B className="h-5 w-16 rounded-full" /></div>
            <B className="h-4" style={{ width: `${45 + ((i * 17) % 35)}%` }} />
            <B className="h-3 w-1/4" />
          </div>
          <B className="h-3 w-16" />
        </div>
      ))}
    </div>
  )
}

// ── Ticket analysis: equaliser ───────────────────────────────────────────────
export function AnalysisSkeleton() {
  return (
    <div aria-busy="true">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        {[0, 1, 2].map(i => (
          <div key={i} className="card p-4 flex items-center gap-3">
            <B className="w-10 h-10 rounded-xl" />
            <div className="space-y-2"><B className="h-2.5 w-16" /><B className="h-5 w-10" /></div>
          </div>
        ))}
      </div>
      <div className="card p-6 h-56 flex items-end gap-3">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="skel-eq flex-1 h-full rounded-t-lg bg-accent/25 origin-bottom" style={{ ...d(i * 0.09), animationDuration: `${0.9 + (i % 4) * 0.18}s` }} />
        ))}
      </div>
    </div>
  )
}

// ── Inventory: scan beam (rendered as <tr>s inside the real table) ───────────
export function InventoryRowsSkeleton({ cols, rows = 12 }: { cols: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} className="skel-scan border-b border-border/40" style={d(r * (1.6 / rows))}>
          {Array.from({ length: cols }, (_, c) => (
            <td key={c} className="px-4 py-4">
              <B className={`h-3.5 ${c === 0 ? 'w-14 rounded-full' : c === 1 ? 'w-32' : c % 4 === 0 ? 'w-10' : 'w-20'}`} />
            </td>
          ))}
        </tr>
      ))}
    </>
  )
}
/** The glowing line that travels down the table while it loads. */
export const ScanBeam = () => <div className="skel-beam" aria-hidden />

// ── Clearances: rows slide in, then sweep away ───────────────────────────────
export function ClearancesSkeleton({ rows = 7 }: { rows?: number }) {
  return (
    <div className="card overflow-hidden" aria-busy="true">
      <div className="flex gap-6 px-4 py-3 border-b border-border bg-surface-2">
        {[28, 20, 24, 20, 16, 24].map((w, i) => <B key={i} className="h-3" style={{ width: w * 4 }} />)}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="skel-sweep flex items-center gap-6 px-4 py-3 border-b border-border/40" style={d(r * 0.09)}>
          <div className="flex items-center gap-2.5 w-44">
            <B className="w-8 h-8 rounded-full shrink-0" />
            <div className="flex-1 space-y-1.5"><B className="h-3 w-full" /><B className="h-2.5 w-2/3" /></div>
          </div>
          <B className="h-3 w-16" /><B className="h-3 w-24" /><B className="h-3 w-20" /><B className="h-3 w-14" />
          <B className="h-7 w-20 rounded-lg ms-auto" />
        </div>
      ))}
    </div>
  )
}

// ── Sessions: radar pings ────────────────────────────────────────────────────
export function SessionsSkeleton({ count = 9 }: { count?: number }) {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="flex items-center gap-2.5"><B className="w-7 h-7 rounded-lg" /><B className="h-3.5 w-32" /></div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="card p-4 flex items-center gap-3">
            <span className="skel-blink w-2 h-2 rounded-full bg-emerald-400/70 shrink-0" style={d((i * 0.37) % 1.2)} />
            <span className="skel-ping relative w-9 h-9 rounded-full bg-surface-3 shrink-0" style={d((i * 0.23) % 1.4)} />
            <div className="flex-1 space-y-2"><B className="h-3.5 w-1/2" /><B className="h-3 w-2/3" /></div>
            <B className="h-3 w-12" />
          </div>
        ))}
      </div>
    </div>
  )
}
/** A pinging status dot for the Sessions summary tiles while loading. */
export const PingDot = ({ delay = 0 }: { delay?: number }) =>
  <span className="skel-ping relative w-2.5 h-2.5 rounded-full bg-surface-3 shrink-0" style={d(delay)} />

// ── Info updates: lines type themselves out ──────────────────────────────────
export function InfoUpdatesSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card px-4 py-3.5 flex items-center gap-3">
          <B className="w-9 h-9 rounded-full shrink-0" />
          <div className="flex-1 min-w-0 space-y-2">
            <div className="skel-type h-3.5" style={{ ...d(i * 0.18), ['--w' as string]: `${40 + ((i * 23) % 30)}%` }} />
            <div className="skel-type h-3" style={{ ...d(i * 0.18 + 0.35), ['--w' as string]: `${25 + ((i * 13) % 25)}%` }} />
          </div>
          <B className="h-5 w-20 rounded-full" />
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
        <div className="pt-4 space-y-2">
          {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-20 rounded-2xl" />)}
        </div>
      </div>
    </div>
  )
}
