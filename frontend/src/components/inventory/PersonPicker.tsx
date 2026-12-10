// Search box that picks an existing user (names are encrypted server-side,
// so the search runs on the server)
import { useState } from 'react'
import { Search, UserRound } from 'lucide-react'
import { useLang } from '../../i18n'
import { useDebouncedValue } from '../../lib/useDebouncedValue'
import { usePeopleSearch, type PersonHit } from '../../lib/inventoryQueries'

export default function PersonPicker({ onPick, placeholder, autoFocus }: {
  onPick: (p: PersonHit) => void; placeholder?: string; autoFocus?: boolean
}) {
  const { t } = useLang()
  const [q, setQ] = useState('')
  const dq = useDebouncedValue(q, 200)
  const { data = [], isFetching } = usePeopleSearch(dq)
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <Search className="w-3.5 h-3.5 text-muted absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input value={q} onChange={e => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)} autoFocus={autoFocus} dir="auto"
        placeholder={placeholder ?? t('people.search')} className="input h-9 ps-8 text-sm" aria-label={placeholder ?? t('people.search')} />
      {open && dq.trim() && (
        <ul className="absolute z-50 mt-1 w-full max-h-60 overflow-auto card p-1 shadow-xl" role="listbox">
          {data.length === 0 && <li className="px-3 py-2 text-xs text-muted">{isFetching ? t('common.loading') : t('people.none')}</li>}
          {data.map(p => (
            <li key={p.id}>
              <button type="button" role="option" aria-selected={false}
                onMouseDown={e => e.preventDefault()}
                onClick={() => { onPick(p); setQ(''); setOpen(false) }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-start text-sm hover:bg-surface-2">
                <UserRound className="w-3.5 h-3.5 text-muted shrink-0" />
                <span className="flex-1 truncate text-primary" dir="auto">{p.name}</span>
                {p.employee_no && <span className="text-xs text-muted font-mono" dir="ltr">{p.employee_no}</span>}
                {!p.is_active && <span className="badge bg-surface-2 text-muted border-border">{t('people.inactive')}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
