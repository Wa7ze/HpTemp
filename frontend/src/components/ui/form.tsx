import { cloneElement, isValidElement, useId, useState, forwardRef } from 'react'
import { ChevronDown, Eye, EyeOff, Loader2, AlertCircle } from 'lucide-react'
import { useLang } from '../../i18n'

// ── Field: label + control + hint/error, identical spacing everywhere ────────
interface FieldProps {
  label: React.ReactNode
  children: React.ReactElement
  hint?: React.ReactNode
  error?: string
  required?: boolean
  optional?: boolean
  full?: boolean        // span both columns of a FormGrid
  className?: string
}

export function Field({ label, children, hint, error, required, optional, full, className = '' }: FieldProps) {
  const { t } = useLang()
  const autoId = useId()
  const id = (isValidElement(children) && (children.props as any).id) || autoId
  const msgId = `${id}-msg`
  const control = isValidElement(children)
    ? cloneElement(children as React.ReactElement<any>, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': error || hint ? msgId : undefined,
      })
    : children
  return (
    <div className={`${full ? 'sm:col-span-2' : ''} min-w-0 ${className}`}>
      <label htmlFor={id} className="label">
        <span>{label}</span>
        {required && <span className="text-red-400" aria-hidden>*</span>}
        {optional && <span className="label-opt">({t('form.optional')})</span>}
      </label>
      {control}
      {error ? <p id={msgId} className="field-error">{error}</p>
        : hint ? <p id={msgId} className="field-hint">{hint}</p> : null}
    </div>
  )
}

/** Two balanced columns on ≥sm, one column on phones. */
export const FormGrid = ({ children, cols = 2 }: { children: React.ReactNode; cols?: 2 | 3 }) => (
  <div className={`grid grid-cols-1 gap-4 ${cols === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>{children}</div>
)

export const Section = ({ title, children, action }: { title: React.ReactNode; children: React.ReactNode; action?: React.ReactNode }) => (
  <section className="space-y-3">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-[13px] font-semibold text-stone-200">{title}</h3>
      {action}
    </div>
    {children}
  </section>
)

// ── Native select with a chevron that sits on the correct side in RTL ────────
export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className = '', children, ...props }, ref) => (
    <div className="relative">
      <select ref={ref} {...props} className={`input ${className}`}>{children}</select>
      <ChevronDown className="w-4 h-4 text-muted absolute end-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
    </div>
  ),
)

// ── Password with show/hide ──────────────────────────────────────────────────
export const PasswordInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className = '', ...props }, ref) => {
    const { t } = useLang()
    const [show, setShow] = useState(false)
    return (
      <div className="relative">
        <input ref={ref} {...props} type={show ? 'text' : 'password'} className={`input pe-10 ${className}`} dir="ltr" />
        <button type="button" onClick={() => setShow(v => !v)}
          className="absolute end-1 top-1/2 -translate-y-1/2 icon-btn w-8 h-8"
          aria-label={show ? t('form.hidePassword') : t('form.showPassword')}>
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    )
  },
)

// ── Segmented single choice (radio semantics) ────────────────────────────────
export interface SegOption<V extends string> { value: V; label: React.ReactNode; icon?: React.ReactNode; tone?: 'green' | 'red' }

export function Segmented<V extends string>({ value, onChange, options, cols, label }: {
  value: V; onChange: (v: V) => void; options: SegOption<V>[]; cols?: 2 | 3 | 4; label?: string
}) {
  const grid = cols === 4 ? 'grid-cols-2 sm:grid-cols-4' : cols === 3 ? 'grid-cols-3' : 'grid-cols-2'
  const move = (dir: number) => {
    const i = options.findIndex(o => o.value === value)
    onChange(options[(i + dir + options.length) % options.length].value)
  }
  return (
    <div role="radiogroup" aria-label={label} className={`grid ${grid} gap-2`}
      onKeyDown={e => {
        const rtl = document.documentElement.dir === 'rtl'
        if (e.key === 'ArrowRight') { e.preventDefault(); move(rtl ? -1 : 1) }
        if (e.key === 'ArrowLeft')  { e.preventDefault(); move(rtl ? 1 : -1) }
      }}>
      {options.map(o => {
        const checked = o.value === value
        return (
          <button key={o.value} type="button" role="radio" aria-checked={checked} tabIndex={checked ? 0 : -1}
            data-tone={o.tone} onClick={() => onChange(o.value)} className="seg min-w-0">
            {o.icon}<span className="truncate">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}

// ── Switch ───────────────────────────────────────────────────────────────────
export function Toggle({ checked, onChange, label, description, tone = 'accent' }: {
  checked: boolean; onChange: (v: boolean) => void; label: React.ReactNode; description?: React.ReactNode; tone?: 'accent' | 'red'
}) {
  const on = tone === 'red' ? 'bg-red-500/80' : 'bg-accent'
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className="w-full flex items-center gap-3 text-start rounded-xl px-3.5 py-3 border border-border bg-surface-2/50 hover:border-border-2 transition-colors">
      <span className="flex-1 min-w-0">
        <span className={`block text-sm font-medium ${checked && tone === 'red' ? 'text-red-300' : 'text-primary'}`}>{label}</span>
        {description && <span className="block text-xs text-muted mt-0.5">{description}</span>}
      </span>
      <span className={`relative w-10 h-6 rounded-full transition-colors duration-200 shrink-0 ${checked ? on : 'bg-surface-3 border border-border-2'}`}>
        <span className={`absolute top-1 start-1 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200
          ${checked ? 'translate-x-4 rtl:-translate-x-4' : ''}`} />
      </span>
    </button>
  )
}

// ── Footer actions: Cancel + primary, equal width, same order everywhere ─────
export function FormActions({ onCancel, cancelLabel, submitLabel, loading, loadingLabel, variant = 'primary', disabled, onSubmitClick }: {
  onCancel?: () => void
  cancelLabel?: string
  submitLabel: string
  loading?: boolean
  loadingLabel?: string
  variant?: 'primary' | 'danger' | 'success'
  disabled?: boolean
  onSubmitClick?: () => void   // for non-form modals
}) {
  const { t } = useLang()
  const cls = variant === 'danger' ? 'btn-danger' : variant === 'success' ? 'btn-success' : 'btn-primary'
  return (
    <div className={`grid gap-3 ${onCancel ? 'grid-cols-2' : 'grid-cols-1'}`}>
      {onCancel && (
        <button type="button" onClick={onCancel} className="btn-secondary w-full">{cancelLabel ?? t('common.cancel')}</button>
      )}
      <button type={onSubmitClick ? 'button' : 'submit'} onClick={onSubmitClick}
        disabled={loading || disabled} className={`${cls} w-full`} aria-busy={loading}>
        {loading && <Loader2 className="w-4 h-4 animate-spin" />}
        {loading ? (loadingLabel ?? submitLabel) : submitLabel}
      </button>
    </div>
  )
}

export const FormError = ({ message }: { message?: string }) =>
  message ? (
    <div role="alert" className="flex items-start gap-2.5 bg-red-500/10 border border-red-500/25 text-red-300 px-3.5 py-3 rounded-xl text-sm">
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
      <span>{message}</span>
    </div>
  ) : null

export const Callout = ({ tone = 'accent', icon, children }: { tone?: 'accent' | 'warn' | 'danger'; icon: React.ReactNode; children: React.ReactNode }) => {
  const c = tone === 'warn' ? 'bg-amber-500/8 border-amber-500/25 text-amber-200'
    : tone === 'danger' ? 'bg-red-500/8 border-red-500/25 text-red-200'
    : 'bg-accent/8 border-accent/20 text-orange-100'
  return (
    <div className={`flex items-start gap-3 border rounded-xl px-3.5 py-3 text-[13px] leading-relaxed ${c}`}>
      <span className="shrink-0 mt-0.5">{icon}</span>
      <div className="min-w-0">{children}</div>
    </div>
  )
}
