// Filtering animation for long, virtualised tables (Inventory):
//   1. rows that no longer match fade out in place (gaps stay for a moment)
//   2. the matching rows then slide up into their new slots, one after another;
//      rows that were off-screen rise in from the table's bottom edge
//   New rows that appear (filter loosened) fade in where they belong.
// Done with the Web Animations API on the real <tr> elements, so it works with
// virtualisation (only on-screen rows exist) and costs nothing while idle.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { dur } from './motion'

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
const FADE_OUT_S = 0.15
const SLIDE_S = 0.45
const STAGGER_S = 0.03
const MAX_STAGGER = 12

type Snapshot = { tops: Map<number, number>; oldIds: Set<number> }

const rowsIn = (root: HTMLElement) => root.querySelectorAll<HTMLTableRowElement>('tr[data-id]')

export function useListTransition<T extends { id: number }>(list: T[], {
  filterKey, paused, scrollRef, scale = 1,
}: {
  /** Changes whenever the user changes a filter/sort (data refreshes don't animate) */
  filterKey: string
  /** True while the skeleton shows; the first reveal after it rises in gently */
  paused: boolean
  scrollRef: RefObject<HTMLElement>
  /** CSS zoom of the table, so offsets are converted to its local pixels */
  scale?: number
}) {
  const [shown, setShown] = useState(list)
  const [leaving, setLeaving] = useState<Set<number> | null>(null)
  const prevKey = useRef(filterKey)
  const snapshot = useRef<Snapshot | null>(null)
  const reveal = useRef(paused)

  useEffect(() => {
    if (list === shown && !leaving) return
    const keyChanged = filterKey !== prevKey.current
    prevKey.current = filterKey
    if (paused || !keyChanged) { setLeaving(null); setShown(list); return }

    const next = new Set(list.map(d => d.id))
    const out = new Set(shown.filter(d => !next.has(d.id)).map(d => d.id))
    const take = () => {
      const root = scrollRef.current
      const tops = new Map<number, number>()
      if (root) rowsIn(root).forEach(r => tops.set(Number(r.dataset.id), r.getBoundingClientRect().top))
      snapshot.current = { tops, oldIds: new Set(shown.map(d => d.id)) }
      setLeaving(null)
      setShown(list)
    }
    if (out.size === 0) { take(); return }
    setLeaving(out)                                   // phase 1: fade the non-matching rows
    const id = setTimeout(take, dur(FADE_OUT_S) * 1000)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, filterKey, paused])

  // Phase 2 (and the first reveal): runs after the new rows are in the DOM, before paint
  useLayoutEffect(() => {
    const root = scrollRef.current
    if (!root) return
    if (reveal.current && !paused) {
      reveal.current = false
      rowsIn(root).forEach((el, i) => el.animate(
        [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
        { duration: dur(0.35) * 1000, easing: EASE, delay: Math.min(i, MAX_STAGGER) * dur(STAGGER_S) * 1000, fill: 'backwards' }))
      return
    }
    const snap = snapshot.current
    if (!snap) return
    snapshot.current = null
    const box = root.getBoundingClientRect()
    const head = root.querySelector('thead')?.getBoundingClientRect().bottom ?? box.top
    let order = 0
    rowsIn(root).forEach(el => {
      const id = Number(el.dataset.id)
      const top = el.getBoundingClientRect().top
      const delay = Math.min(order, MAX_STAGGER) * dur(STAGGER_S) * 1000
      if (!snap.oldIds.has(id)) {                      // newly matching row: fade in place
        order++
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur(0.3) * 1000, easing: 'ease-out', delay, fill: 'backwards' })
        return
      }
      const old = snap.tops.get(id)
      // Off-screen before (or further than the visible bottom): rise from the bottom edge
      const fromBelow = old === undefined || old > box.bottom
      const start = fromBelow ? box.bottom : Math.max(old, head - el.offsetHeight)
      const dy = (start - top) / scale
      if (Math.abs(dy) < 1) return
      order++
      el.animate(
        [{ transform: `translateY(${dy}px)`, opacity: fromBelow ? 0 : 1 }, { transform: 'none', opacity: 1 }],
        { duration: dur(SLIDE_S) * 1000, easing: EASE, delay, fill: 'backwards' })
    })
  }, [shown, paused, scrollRef, scale])

  return { shown, leaving }
}
