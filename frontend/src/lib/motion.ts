// Shared motion helpers: the skeleton gate, list-item variants and a counting number hook.
// The login-page preview switches to "preview motion": everything runs about twice as fast,
// moves half as far, skeletons flash for 0.2 s and numbers don't count up.
import { useEffect, useRef, useState } from 'react'
import { animate, useMotionValue, useTransform, type Variants } from 'framer-motion'

export const EASE = [0.22, 1, 0.36, 1] as const

let preview = false
/** Called by the preview while it is open. Production pages never run at the same time. */
export const setPreviewMotion = (on: boolean) => { preview = on }
export const isPreviewMotion = () => preview

/** Duration in seconds, halved in the preview. */
export const dur = (s: number) => (preview ? s * 0.5 : s)
/** Distance in px, halved in the preview. */
const far = (px: number) => (preview ? px * 0.5 : px)
/** Stagger delay for the i-th item: shorter and capped sooner in the preview. */
const stagger = (i: number, step: number, cap: number) => Math.min(i, preview ? 6 : cap) * dur(step)

export const SKELETON_MIN_MS = 500
export const PREVIEW_SKELETON_MS = 200

/** True while data is loading AND for a minimum time after the page mounts,
 *  so every visit (even with cached data) shows the page's own skeleton. */
export function useSkeleton(loading: boolean, ms?: number) {
  const [wait] = useState(() => ms ?? (preview ? PREVIEW_SKELETON_MS : SKELETON_MIN_MS))
  const [elapsed, setElapsed] = useState(false)
  useEffect(() => { const id = setTimeout(() => setElapsed(true), wait); return () => clearTimeout(id) }, [wait])
  return loading || !elapsed
}

/** List items: rise in with a short stagger, glide to new positions, shrink out. */
export const itemVariants: Variants = {
  hidden: () => ({ opacity: 0, y: far(14), scale: preview ? 1 : 0.98 }),
  show: (i: number = 0) => ({
    opacity: 1, y: 0, scale: 1,
    transition: { duration: dur(0.38), ease: EASE, delay: stagger(i, 0.035, 14) },
  }),
  exit: () => ({ opacity: 0, scale: preview ? 1 : 0.96, transition: { duration: dur(0.18), ease: 'easeIn' } }),
}

/** An x offset on the reading-start side (left in English, right in Arabic). */
export const fromStart = (px: number) => (document.documentElement.dir === 'rtl' ? far(px) : -far(px))

/** Table rows slide in from the reading start instead of rising. */
export const rowVariants: Variants = {
  hidden: () => ({ opacity: 0, x: fromStart(18) }),
  show: (i: number = 0) => ({
    opacity: 1, x: 0,
    transition: { duration: dur(0.34), ease: EASE, delay: stagger(i, 0.025, 16) },
  }),
  exit: () => ({ opacity: 0, transition: { duration: dur(0.15) } }),
}

/** Pass as `transition`: layout moves (read lazily, so the preview speed applies). */
export const layoutTransition = {
  get layout() { return { duration: dur(0.42), ease: EASE } },
}

/** Content switched by tabs: slides out one way, the next view slides in. */
export const viewVariants: Variants = {
  enter: () => ({ opacity: 0, y: far(10) }),
  center: () => ({ opacity: 1, y: 0, transition: { duration: dur(0.3), ease: EASE } }),
  leave: () => ({ opacity: 0, y: -far(8), transition: { duration: dur(0.16), ease: 'easeIn' } }),
}

/** A number that counts to its new value instead of jumping (shown directly in the preview). */
export function useCountUp(value: number, duration = 0.7) {
  const mv = useMotionValue(preview ? value : 0)
  const rounded = useTransform(mv, v => Math.round(v))
  const first = useRef(true)
  useEffect(() => {
    if (preview) { mv.set(value); return }
    const controls = animate(mv, value, { duration: first.current ? duration : duration * 0.6, ease: EASE })
    first.current = false
    return () => controls.stop()
  }, [value, duration, mv])
  return rounded
}
