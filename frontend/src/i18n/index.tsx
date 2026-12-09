import { useCallback, useSyncExternalStore } from 'react'
import { en, type TKey } from './en'

export type Lang = 'en' | 'ar'
// English ships in the main bundle; Arabic is a separate chunk fetched only when used
const DICTS: Partial<Record<Lang, Record<TKey, string>>> = { en }

async function loadDict(lang: Lang) {
  if (!DICTS[lang] && lang === 'ar') DICTS.ar = (await import('./ar')).ar
}
const STORAGE_KEY = 'lang'

// ── Module-level store: readable outside React (error mapping, date formatting)
let current: Lang = (localStorage.getItem(STORAGE_KEY) as Lang) === 'ar' ? 'ar' : 'en'
const listeners = new Set<() => void>()

function applyToDocument(lang: Lang) {
  const html = document.documentElement
  html.lang = lang
  html.dir = lang === 'ar' ? 'rtl' : 'ltr'
}
applyToDocument(current)

export const getLang = () => current

/** Resolves once the saved language's dictionary is loaded (called before first render). */
export const i18nReady = loadDict(current)

export async function setLang(lang: Lang) {
  if (lang === current) return
  await loadDict(lang)
  current = lang
  localStorage.setItem(STORAGE_KEY, lang)
  applyToDocument(lang)
  listeners.forEach(l => l())
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

type Vars = Record<string, string | number>

function interpolate(s: string, vars?: Vars) {
  if (!vars) return s
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`))
}

/** Translate a known key (type-checked). */
export function translate(key: TKey, vars?: Vars, lang: Lang = current): string {
  return interpolate(DICTS[lang]?.[key] ?? en[key] ?? key, vars)
}

/** Translate a key built at runtime (e.g. `role.${role}`); falls back to `fallback` when unknown. */
export function translateDynamic(key: string, fallback: string, lang: Lang = current): string {
  return (DICTS[lang] as Record<string, string> | undefined)?.[key] ?? (en as Record<string, string>)[key] ?? fallback
}

export function useLang() {
  const lang = useSyncExternalStore(subscribe, getLang, getLang)
  const t = useCallback((key: TKey, vars?: Vars) => translate(key, vars, lang), [lang])
  const td = useCallback((key: string, fallback: string) => translateDynamic(key, fallback, lang), [lang])
  return { lang, t, td, dir: lang === 'ar' ? 'rtl' as const : 'ltr' as const, setLang }
}

export type { TKey }
