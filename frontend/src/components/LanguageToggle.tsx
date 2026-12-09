import { Languages } from 'lucide-react'
import { useLang } from '../i18n'

/** EN | ع switch. Changes every interface string and flips the layout direction. */
export default function LanguageToggle({ compact }: { compact?: boolean }) {
  const { lang, setLang, t } = useLang()
  return (
    <div role="radiogroup" aria-label={t('lang.label')}
      className={`flex items-center gap-1 p-1 rounded-xl bg-surface-2/80 border border-border ${compact ? '' : 'w-full'}`}>
      {!compact && <Languages className="w-4 h-4 text-muted mx-1.5 shrink-0" aria-hidden />}
      {(['en', 'ar'] as const).map(l => (
        <button key={l} type="button" role="radio" aria-checked={lang === l} onClick={() => setLang(l)}
          lang={l}
          className={`flex-1 h-7 px-3 rounded-lg text-xs font-semibold transition-colors ${
            lang === l ? 'bg-accent/15 text-accent' : 'text-muted hover:text-primary'
          }`}>
          {l === 'en' ? 'EN' : 'عربي'}
        </button>
      ))}
    </div>
  )
}
