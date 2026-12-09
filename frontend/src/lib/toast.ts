import { useSyncExternalStore } from 'react'

export interface Toast { id: number; kind: 'success' | 'error'; message: string }

let toasts: Toast[] = []
let seq = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())

export function dismissToast(id: number) {
  toasts = toasts.filter(t => t.id !== id)
  emit()
}

function push(kind: Toast['kind'], message: string) {
  const id = ++seq
  toasts = [...toasts.slice(-3), { id, kind, message }]
  emit()
  setTimeout(() => dismissToast(id), kind === 'error' ? 6000 : 3500)
}

export const toast = {
  success: (m: string) => push('success', m),
  error:   (m: string) => push('error', m),
}

export function useToasts() {
  return useSyncExternalStore(
    cb => { listeners.add(cb); return () => { listeners.delete(cb) } },
    () => toasts,
  )
}
