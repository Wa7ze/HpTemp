import { CheckCircle2, AlertCircle, X } from 'lucide-react'
import { useToasts, dismissToast } from '../../lib/toast'
import { useLang } from '../../i18n'

export default function Toaster() {
  const toasts = useToasts()
  const { t } = useLang()
  return (
    <div className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-4 z-[80] flex flex-col gap-2 sm:w-96 pointer-events-none" aria-live="polite">
      {toasts.map(x => (
        <div key={x.id} role={x.kind === 'error' ? 'alert' : 'status'}
          className={`pointer-events-auto card flex items-start gap-3 px-4 py-3 animate-pop-in
            ${x.kind === 'error' ? 'border-red-500/30' : 'border-emerald-500/25'}`}>
          {x.kind === 'error'
            ? <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            : <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
          <p className="flex-1 text-sm text-primary">{x.message}</p>
          <button onClick={() => dismissToast(x.id)} className="text-muted hover:text-primary -m-1 p-1" aria-label={t('common.close')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  )
}
