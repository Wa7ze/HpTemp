import { format, formatDistanceToNow } from 'date-fns'
import { ar } from 'date-fns/locale/ar'
import { getLang } from '../i18n'

const locale = () => (getLang() === 'ar' ? ar : undefined)

// Digits stay Western in both languages (asset numbers, extensions and IPs read the same)
const westernDigits = (s: string) => s.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return '—'
  return westernDigits(formatDistanceToNow(new Date(iso), { addSuffix: true, locale: locale() }))
}

export function fmtDate(iso: string | null | undefined, pattern = 'MMM d, yyyy · h:mm aa'): string {
  if (!iso) return '—'
  return westernDigits(format(new Date(iso), pattern, { locale: locale() }))
}
