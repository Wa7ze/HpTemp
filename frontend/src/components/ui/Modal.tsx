import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'
import { useLang } from '../../i18n'

const SIZES = { sm: 'sm:max-w-sm', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl' } as const

interface ModalProps {
  title: React.ReactNode
  subtitle?: React.ReactNode
  icon?: React.ReactNode
  size?: keyof typeof SIZES
  onClose?: () => void          // omit to make the modal non-dismissable (forced flows)
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void  // renders the body + footer as a <form>
  footer?: React.ReactNode
  children: React.ReactNode
  z?: string
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * One modal for the whole app: centred card on desktop, bottom sheet on phones.
 * Header / scrolling body / pinned footer; Esc closes; keyboard focus is trapped
 * inside and restored to the opener on close. Not portalled, so it stays inside
 * the login-page preview frame.
 */
export default function Modal({ title, subtitle, icon, size = 'md', onClose, onSubmit, footer, children, z = 'z-50' }: ModalProps) {
  const { t } = useLang()
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const el = panel.current
    // Focus the first form control (or [autofocus]); otherwise the panel itself
    const first = el?.querySelector<HTMLElement>('[autofocus],[data-autofocus]')
      ?? el?.querySelector<HTMLElement>('input:not([disabled]):not([type="hidden"]),textarea,select')
    ;(first ?? el)?.focus({ preventScroll: true })

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) { e.stopPropagation(); onClose() }
      if (e.key !== 'Tab' || !el) return
      const nodes = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(n => n.offsetParent !== null)
      if (!nodes.length) return
      const firstNode = nodes[0], last = nodes[nodes.length - 1]
      if (e.shiftKey && document.activeElement === firstNode) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); firstNode.focus() }
    }
    el?.addEventListener('keydown', onKey)
    return () => { el?.removeEventListener('keydown', onKey); opener?.focus?.({ preventScroll: true }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const inner = (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 py-5 space-y-5">
        {children}
      </div>
      {footer && (
        <footer className="px-5 sm:px-6 py-4 border-t border-border/60 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {footer}
        </footer>
      )}
    </>
  )

  return (
    <div className={`fixed inset-0 ${z} flex items-end sm:items-center justify-center sm:p-4`}>
      <div className="absolute inset-0 bg-black/65 animate-fade-in" aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`card relative w-full ${SIZES[size]} max-h-[92dvh] sm:max-h-[88vh] flex flex-col
          rounded-b-none sm:rounded-2xl animate-sheet-up sm:animate-pop-in focus:outline-none`}
      >
        {/* Grab handle — phones only */}
        <div className="sm:hidden mx-auto mt-2 h-1 w-10 rounded-full bg-border-2" aria-hidden />

        <header className="flex items-start gap-3 px-5 sm:px-6 pt-4 sm:pt-5 pb-4 border-b border-border/60 shrink-0">
          {icon && (
            <div className="w-10 h-10 rounded-xl bg-accent/12 border border-accent/20 text-accent flex items-center justify-center shrink-0">
              {icon}
            </div>
          )}
          <div className="flex-1 min-w-0 pt-0.5">
            <h2 id={titleId} className="text-base font-semibold text-primary leading-snug">{title}</h2>
            {subtitle && <p className="text-muted text-xs mt-1 truncate">{subtitle}</p>}
          </div>
          {onClose && (
            <button type="button" onClick={onClose} className="icon-btn -me-1.5 -mt-1" aria-label={t('common.close')}>
              <X className="w-[18px] h-[18px]" />
            </button>
          )}
        </header>

        {onSubmit
          ? <form onSubmit={onSubmit} className="flex flex-col flex-1 min-h-0">{inner}</form>
          : <div className="flex flex-col flex-1 min-h-0">{inner}</div>}
      </div>
    </div>
  )
}
