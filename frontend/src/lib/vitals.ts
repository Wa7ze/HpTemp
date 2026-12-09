// Real-user monitoring: Core Web Vitals are beaconed to POST /api/metrics and
// land in the server log. Loaded after the page is idle so it never competes
// with first paint.
import { isDemoMode } from './api'

export function startVitals() {
  if (!import.meta.env.PROD) return
  const run = () => import('web-vitals').then(({ onLCP, onINP, onCLS, onFCP, onTTFB }) => {
    const send = ({ name, value, rating }: { name: string; value: number; rating: string }) => {
      if (isDemoMode()) return
      const conn = (navigator as any).connection?.effectiveType ?? ''
      const body = JSON.stringify({ name, value, rating, page: location.pathname.slice(0, 64), conn })
      const blob = new Blob([body], { type: 'application/json' })
      if (!navigator.sendBeacon?.('/api/metrics', blob)) {
        fetch('/api/metrics', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {})
      }
    }
    onLCP(send); onINP(send); onCLS(send); onFCP(send); onTTFB(send)
  })
  if ('requestIdleCallback' in window) (window as any).requestIdleCallback(run, { timeout: 4000 })
  else setTimeout(run, 2000)
}
