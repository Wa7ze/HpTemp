// Users & Access: find people, set their place in the company structure, and
// manage what they can do (groups + extra individual grants). Every change is
// audited and shown on the user's page.
import { useMemo, useState } from 'react'
import {
  Search, ShieldCheck, Users, Lock, Plus, Trash2, Pencil, Check, X, KeyRound, History, Laptop, Monitor, UserRound,
} from 'lucide-react'
import Layout from '../components/Layout'
import { useAuth } from '../contexts/AuthContext'
import { useLang } from '../i18n'
import api from '../lib/api'
import { fmtDate } from '../lib/format'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { useStructureIndex } from '../lib/structure'
import {
  useAccessUsers, useAccessUser, useAccessGroups, usePermissionCatalog, useAccessMutation,
  type AccessGroup, type AccessUserDetail,
} from '../lib/inventoryQueries'
import { Select, Toggle } from '../components/ui/form'
import { Tabs, EmptyState, Avatar } from '../components/ui/misc'
import { Skeleton } from '../components/ui/Skeleton'
import PersonPicker from '../components/inventory/PersonPicker'
import SetPasswordModal from '../components/SetPasswordModal'

type Filters = { site: string; location: string; company: string; department: string; group: string }
const NO_FILTERS: Filters = { site: '', location: '', company: '', department: '', group: '' }

function PermissionGrid({ value, onToggle, sources, locked }: {
  value: Set<string>; onToggle: (perm: string, on: boolean) => void
  sources?: Map<string, string[]>; locked?: (perm: string) => string | null
}) {
  const { t, td, lang } = useLang()
  const { data: catalog = [] } = usePermissionCatalog()
  return (
    <div className="grid md:grid-cols-2 gap-3">
      {catalog.map(m => (
        <div key={m.module} className="card p-3">
          <p className="text-[11px] uppercase tracking-wider text-muted font-semibold mb-2">{td(`access.module.${m.module}`, m.module)}</p>
          <ul className="space-y-1">
            {m.permissions.map(p => {
              const on = value.has(p.key)
              const lockMsg = locked?.(p.key) ?? null
              const src = sources?.get(p.key)?.filter(s => s !== 'extra') ?? []
              return (
                <li key={p.key} className="flex items-center gap-2">
                  <button type="button" role="switch" aria-checked={on} disabled={!!lockMsg} title={lockMsg ?? undefined}
                    onClick={() => onToggle(p.key, !on)}
                    className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${on ? 'bg-accent' : 'bg-surface-3'} ${lockMsg ? 'opacity-60 cursor-not-allowed' : ''}`}>
                    <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${on ? 'start-[18px]' : 'start-0.5'}`} />
                  </button>
                  <span className="flex-1 text-xs text-primary">{lang === 'ar' ? p.label_ar : p.label}</span>
                  {src.map(s => <span key={s} className="badge bg-surface-2 text-muted border-border">{t('access.fromGroup', { group: s })}</span>)}
                  {sources?.get(p.key)?.includes('extra') && <span className="badge bg-accent/12 text-accent border-accent/30">{t('access.extra')}</span>}
                  {lockMsg && <Lock className="w-3 h-3 text-muted" />}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}

function UserDetail({ id }: { id: number }) {
  const { t, lang } = useLang()
  const { user: me } = useAuth()
  const sx = useStructureIndex()
  const { data, isLoading } = useAccessUser(id)
  const { data: groups = [] } = useAccessGroups()
  const [pwd, setPwd] = useState(false)
  const patchUser = useAccessMutation((body: Record<string, unknown>) => api.patch(`/users/${id}`, body), t('access.saved'))
  const setGroups = useAccessMutation((ids: number[]) => api.put(`/access/users/${id}/groups`, { group_ids: ids }), t('access.saved'))
  const setExtra = useAccessMutation((perms: string[]) => api.put(`/access/users/${id}/permissions`, { permissions: perms }), t('access.saved'))

  if (isLoading || !data) return <div className="space-y-3"><Skeleton className="h-24 rounded-2xl" /><Skeleton className="h-64 rounded-2xl" /></div>
  const u = data.user
  const sources = new Map(data.effective.map(e => [e.permission, e.sources]))
  const effective = new Set(data.effective.map(e => e.permission))
  const extra = new Set(data.extra_permissions)
  const isSelf = me?.id === u.id
  const siteId = sx.location.get(u.location_id ?? -1)?.site_id
  const depts = sx.data.departments.filter(d => siteId == null || d.site_id === siteId)
  const cands = new Set(u.department_candidates.map(c => c.toLowerCase()))
  const fromGroup = (p: string) => (sources.get(p) ?? []).some(s => s !== 'extra')
  const lockFor = (p: string) => fromGroup(p) ? t('access.lockedByGroup')
    : isSelf && p === 'access.manage' ? t('access.cantRemoveOwn') : null

  const select = (field: string, value: number | null, options: { id: number; label: string }[], placeholder: string) => (
    <Select value={value ?? ''} onChange={e => patchUser.mutate(e.target.value ? { [field]: Number(e.target.value) } : { clear_fields: [field] })}>
      <option value="">{placeholder}</option>
      {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
    </Select>
  )

  return (
    <div className="space-y-4">
      <section className="card p-4 flex flex-wrap items-center gap-3">
        <Avatar name={u.name} size="lg" />
        <div className="flex-1 min-w-0">
          <p className="text-primary font-semibold" dir="auto">{u.name}</p>
          <p className="text-xs text-muted" dir="ltr">{u.email}</p>
          <div className="flex flex-wrap gap-1 mt-1">
            {!u.is_active && <span className="badge bg-red-500/10 text-red-300 border-red-500/25">{t('access.inactive')}</span>}
            {!u.can_login && u.is_active && <span className="badge bg-surface-2 text-muted border-border">{t('access.noLogin')}</span>}
            {u.is_shared_account && <span className="badge bg-surface-2 text-muted border-border">{t('access.shared')}</span>}
          </div>
        </div>
        <button className="btn-secondary btn-sm" onClick={() => setPwd(true)}><KeyRound className="w-3 h-3" />{u.can_login ? t('password.setTitle') : t('access.giveLogin')}</button>
      </section>

      <section className="card p-4 space-y-3">
        <p className="text-[11px] uppercase tracking-wider text-muted font-semibold">{t('access.profile')}</p>
        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1"><span className="text-muted">{t('inventory.location')}</span>
            {select('location_id', u.location_id, sx.data.locations.map(l => ({ id: l.id, label: `${sx.site.get(l.site_id)?.code ?? ''} · ${l.name}` })), '—')}
            {u.legacy_location && <span className="text-[11px] text-muted">{t('access.legacyLocation', { value: u.legacy_location })}</span>}
          </label>
          <label className="space-y-1"><span className="text-muted">{t('inventory.company')}</span>
            {select('company_id', u.company_id, sx.data.companies.map(c => ({ id: c.id, label: `${c.code} · ${c.name}` })), '—')}
          </label>
          <label className="space-y-1"><span className="text-muted">{t('inventory.department')}</span>
            {select('department_id', u.department_id, depts.map(d => ({
              id: d.id, label: `${cands.has(d.name.toLowerCase()) ? '★ ' : ''}${lang === 'ar' && d.name_ar ? d.name_ar : d.name} · ${sx.site.get(d.site_id)?.code ?? ''}`,
            })), '—')}
          </label>
          <div className="space-y-1"><span className="text-muted">{t('import.field.manager_id')}</span>
            <div className="flex items-center gap-2">
              <span className="text-primary flex-1 truncate" dir="auto">{u.manager_name ?? '—'}</span>
              {u.manager_id && <button className="icon-btn w-7 h-7" aria-label={t('common.remove')} onClick={() => patchUser.mutate({ clear_fields: ['manager_id'] })}><X className="w-3 h-3" /></button>}
            </div>
            <PersonPicker placeholder={t('import.pickManager')} onPick={p => patchUser.mutate({ manager_id: p.id })} />
          </div>
          <label className="space-y-1"><span className="text-muted">{t('import.field.employee_no')}</span>
            <input defaultValue={u.employee_no ?? ''} className="input h-9 font-mono" dir="ltr"
              onBlur={e => e.target.value !== (u.employee_no ?? '') && patchUser.mutate(e.target.value ? { employee_no: e.target.value } : { clear_fields: ['employee_no'] })} />
          </label>
          <label className="space-y-1"><span className="text-muted">{t('import.field.title')}</span>
            <input defaultValue={u.title ?? ''} className="input h-9" dir="auto"
              onBlur={e => e.target.value !== (u.title ?? '') && patchUser.mutate(e.target.value ? { title: e.target.value } : { clear_fields: ['title'] })} />
          </label>
        </div>
        {!isSelf && (
          <Toggle checked={u.is_active} onChange={on => patchUser.mutate({ is_active: on })} tone={u.is_active ? 'accent' : 'red'}
            label={u.is_active ? t('access.active') : t('access.inactive')} description={t('access.activeHint')} />
        )}
        {data.reports.length > 0 && (
          <p className="text-xs text-muted">{t('access.reports')}: <span className="text-primary" dir="auto">{data.reports.map(r => r.name).join(', ')}</span></p>
        )}
      </section>

      {data.devices.length > 0 && (
        <section className="card p-4">
          <p className="text-[11px] uppercase tracking-wider text-muted font-semibold mb-2">{t('access.devices')}</p>
          <ul className="space-y-1 text-xs">
            {data.devices.map(d => (
              <li key={d.id} className={`flex items-center gap-2 ${d.cleared ? 'opacity-50' : ''}`}>
                {d.has_laptop ? <Laptop className="w-3.5 h-3.5 text-accent" /> : <Monitor className="w-3.5 h-3.5 text-accent" />}
                <span className="text-primary" dir="auto">{[d.brand, d.model].filter(Boolean).join(' ') || '—'}</span>
                {d.serial_number && <span className="font-mono text-muted" dir="ltr">{d.serial_number}</span>}
                {d.device_name && <span className="font-mono text-muted" dir="ltr">{d.device_name}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card p-4 space-y-3">
        <p className="text-[11px] uppercase tracking-wider text-muted font-semibold">{t('access.groups')}</p>
        <div className="flex flex-wrap gap-1.5">
          {groups.map(g => {
            const on = data.group_ids.includes(g.id)
            // You can't leave the only group that gives you access management
            const otherManage = extra.has('access.manage')
              || groups.some(o => o.id !== g.id && data.group_ids.includes(o.id) && o.permissions.includes('access.manage'))
            const lock = isSelf && on && g.permissions.includes('access.manage') && !otherManage
            return (
              <button key={g.id} disabled={lock} title={lock ? t('access.cantRemoveOwn') : undefined}
                onClick={() => setGroups.mutate(on ? data.group_ids.filter(x => x !== g.id) : [...data.group_ids, g.id])}
                className={`badge h-8 px-3 cursor-pointer ${on ? 'bg-accent/15 text-accent border-accent/30' : 'bg-surface-2 text-muted border-border hover:text-primary'} ${lock ? 'cursor-not-allowed opacity-70' : ''}`}>
                {on ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />} {g.name}
              </button>
            )
          })}
        </div>
      </section>

      <section className="space-y-2">
        <p className="text-[11px] uppercase tracking-wider text-muted font-semibold">{t('access.permissions')}</p>
        <p className="text-xs text-muted">{t('access.permissionsHint')}</p>
        <PermissionGrid value={effective} sources={sources} locked={lockFor}
          onToggle={(p, on) => setExtra.mutate(on ? [...extra, p] : [...extra].filter(x => x !== p))} />
      </section>

      <section className="card p-4">
        <p className="text-[11px] uppercase tracking-wider text-muted font-semibold mb-2 flex items-center gap-1.5"><History className="w-3.5 h-3.5" />{t('access.history')}</p>
        {data.audit.length === 0 ? <p className="text-xs text-muted">{t('access.noHistory')}</p> : (
          <ol className="space-y-2">
            {data.audit.map(a => <AuditLine key={a.id} a={a} />)}
          </ol>
        )}
      </section>
      {pwd && <SetPasswordModal userId={u.id} userName={u.name} onClose={() => setPwd(false)} />}
    </div>
  )
}

function AuditLine({ a }: { a: AccessUserDetail['audit'][number] }) {
  const { t, td } = useLang()
  const show = (v: unknown) => Array.isArray(v) ? (v.length ? v.join(', ') : '—') : v && typeof v === 'object' ? Object.values(v).join(', ') : v == null ? '' : String(v)
  return (
    <li className="text-xs flex flex-wrap gap-x-2 border-s-2 border-border ps-3">
      <span className="text-primary font-medium">{td(`access.action.${a.action}`, a.action)}</span>
      {(a.before != null || a.after != null) && <span className="text-muted" dir="auto">{show(a.before)}{a.before != null && a.after != null ? ' → ' : ''}{show(a.after)}</span>}
      <span className="text-muted ms-auto">{fmtDate(a.created_at)}{a.actor && <> · {t('access.by', { name: a.actor })}</>}</span>
    </li>
  )
}

function GroupsTab() {
  const { t } = useLang()
  const { data: groups = [], isLoading } = useAccessGroups()
  const [sel, setSel] = useState<number | null>(null)
  const [renaming, setRenaming] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [newName, setNewName] = useState('')
  const create = useAccessMutation((n: string) => api.post('/access/groups', { name: n, permissions: [] }), t('access.saved'))
  const rename = useAccessMutation((v: { id: number; name: string }) => api.patch(`/access/groups/${v.id}`, { name: v.name }), t('access.saved'))
  const del = useAccessMutation((id: number) => api.delete(`/access/groups/${id}`), t('access.deleted'))
  const setPerms = useAccessMutation((v: { id: number; perms: string[] }) => api.put(`/access/groups/${v.id}/permissions`, { permissions: v.perms }), t('access.saved'))
  const g: AccessGroup | undefined = groups.find(x => x.id === sel) ?? groups[0]
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />
  // Administrators always has every permission; other lock-outs are refused by the server
  const lock = () => (g?.is_system ? t('access.systemGroup') : null)

  return (
    <div className="grid lg:grid-cols-[260px_1fr] gap-4 items-start">
      <aside className="card p-1.5 space-y-0.5">
        {groups.map(x => (
          <div key={x.id} className={`group/g flex items-center gap-1 rounded-lg ${x.id === g?.id ? 'bg-accent/12' : 'hover:bg-surface-2'}`}>
            {renaming === x.id ? (
              <div className="flex items-center gap-1 p-1 w-full">
                <input value={name} onChange={e => setName(e.target.value)} className="input h-8 text-sm flex-1" autoFocus dir="auto"
                  onKeyDown={e => { if (e.key === 'Enter') { rename.mutate({ id: x.id, name }); setRenaming(null) } if (e.key === 'Escape') setRenaming(null) }} />
                <button className="icon-btn w-7 h-7 text-accent" aria-label={t('common.save')} onClick={() => { rename.mutate({ id: x.id, name }); setRenaming(null) }}><Check className="w-3.5 h-3.5" /></button>
              </div>
            ) : (
              <>
                <button onClick={() => setSel(x.id)} className="flex-1 text-start px-2.5 py-2 min-w-0">
                  <span className="block text-sm text-primary truncate" dir="auto">{x.name}{x.is_system && <Lock className="inline w-3 h-3 ms-1 text-muted" />}</span>
                  <span className="block text-[11px] text-muted">{t('access.memberCount', { n: x.member_count })} · {t('access.permCount', { n: x.permissions.length })}</span>
                </button>
                {!x.is_system && (
                  <span className="flex opacity-0 group-hover/g:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100 pe-1">
                    <button className="icon-btn w-7 h-7" aria-label={t('common.edit')} onClick={() => { setRenaming(x.id); setName(x.name) }}><Pencil className="w-3 h-3" /></button>
                    <button className="icon-btn w-7 h-7 hover:text-red-400" aria-label={t('common.delete')}
                      onClick={() => { if (window.confirm(t('access.confirmDelete', { name: x.name }))) del.mutate(x.id) }}><Trash2 className="w-3 h-3" /></button>
                  </span>
                )}
              </>
            )}
          </div>
        ))}
        <div className="flex items-center gap-1 p-1">
          <input value={newName} onChange={e => setNewName(e.target.value)} placeholder={t('access.newGroup')} className="input h-8 text-sm flex-1" dir="auto"
            onKeyDown={e => { if (e.key === 'Enter' && newName.trim()) { create.mutate(newName.trim()); setNewName('') } }} />
          <button className="icon-btn w-7 h-7 text-accent" aria-label={t('common.add')} disabled={!newName.trim()}
            onClick={() => { create.mutate(newName.trim()); setNewName('') }}><Plus className="w-3.5 h-3.5" /></button>
        </div>
      </aside>
      {g && (
        <div className="space-y-2 min-w-0">
          <p className="text-sm text-primary font-medium" dir="auto">{g.name}</p>
          {g.description && <p className="text-xs text-muted" dir="auto">{g.description}</p>}
          <PermissionGrid value={new Set(g.permissions)} locked={lock}
            onToggle={(p, on) => setPerms.mutate({ id: g.id, perms: on ? [...g.permissions, p] : g.permissions.filter(x => x !== p) })} />
        </div>
      )}
    </div>
  )
}

export default function UsersAccess() {
  const { t, lang } = useLang()
  const sx = useStructureIndex()
  const { data: users = [], isLoading } = useAccessUsers()
  const { data: groups = [] } = useAccessGroups()
  const [tab, setTab] = useState<'users' | 'groups'>('users')
  const [search, setSearch] = useState('')
  const q = useDebouncedValue(search, 150).trim().toLowerCase()
  const [f, setF] = useState<Filters>(NO_FILTERS)
  const [sel, setSel] = useState<number | null>(null)

  const shown = useMemo(() => users.filter(u => {
    if (f.site && String(u.site_id) !== f.site) return false
    if (f.location && String(u.location_id) !== f.location) return false
    if (f.company && String(u.company_id) !== f.company) return false
    if (f.department && String(u.department_id) !== f.department) return false
    if (f.group && !u.group_ids.includes(Number(f.group))) return false
    if (q && ![u.name, u.employee_no, u.email, ...u.computers].some(v => v?.toLowerCase().includes(q))) return false
    return true
  }), [users, f, q])

  const filterSelect = (key: keyof Filters, label: string, options: { id: number; label: string }[]) => (
    <Select value={f[key]} onChange={e => setF({ ...f, [key]: e.target.value })} aria-label={label}
      className={`h-9 text-xs ${f[key] ? 'text-accent border-accent/30' : 'text-muted'}`}>
      <option value="">{label}</option>
      {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
    </Select>
  )
  const locs = sx.data.locations.filter(l => !f.site || String(l.site_id) === f.site)
  const depts = sx.data.departments.filter(d => !f.site || String(d.site_id) === f.site)

  return (
    <Layout title={t('access.title')} subtitle={t('access.subtitle')}>
      <Tabs className="shrink-0" value={tab} onChange={setTab} items={[
        { key: 'users', label: t('access.users'), icon: <Users className="w-3.5 h-3.5" />, count: users.length || undefined },
        { key: 'groups', label: t('access.groups'), icon: <ShieldCheck className="w-3.5 h-3.5" />, count: groups.length || undefined },
      ]} />
      <div className="pt-4 flex-1 min-h-0">
        {tab === 'groups' ? <GroupsTab /> : (
          <div className="grid lg:grid-cols-[340px_1fr] gap-4 items-start h-full">
            <aside className="space-y-2 lg:sticky lg:top-0">
              <div className="relative">
                <Search className="w-4 h-4 text-muted absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input value={search} onChange={e => setSearch(e.target.value)} type="search" placeholder={t('access.searchPlaceholder')}
                  aria-label={t('access.searchPlaceholder')} className="input ps-9" dir="auto" />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {filterSelect('site', t('device.site'), sx.data.sites.map(s => ({ id: s.id, label: s.name })))}
                {filterSelect('location', t('inventory.location'), locs.map(l => ({ id: l.id, label: l.name })))}
                {filterSelect('company', t('inventory.company'), sx.data.companies.map(c => ({ id: c.id, label: c.code })))}
                {filterSelect('department', t('inventory.department'), depts.map(d => ({ id: d.id, label: `${lang === 'ar' && d.name_ar ? d.name_ar : d.name} · ${sx.site.get(d.site_id)?.code ?? ''}` })))}
                {filterSelect('group', t('access.group'), groups.map(g => ({ id: g.id, label: g.name })))}
                {Object.values(f).some(Boolean) && <button className="btn-secondary btn-sm h-9" onClick={() => setF(NO_FILTERS)}><X className="w-3 h-3" />{t('inventory.clearAll')}</button>}
              </div>
              <p className="text-xs text-muted tabular">{t('access.userCount', { n: shown.length })}</p>
              <ul className="card p-1 max-h-[calc(100vh-330px)] min-h-[200px] overflow-auto">
                {isLoading && <li className="p-2 space-y-1">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-10 rounded-lg" />)}</li>}
                {shown.map(u => (
                  <li key={u.id}>
                    <button onClick={() => setSel(u.id)} className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-start ${sel === u.id ? 'bg-accent/12' : 'hover:bg-surface-2'} ${u.is_active ? '' : 'opacity-60'}`}>
                      <Avatar name={u.name} size="sm" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm text-primary truncate" dir="auto">{u.name}</span>
                        <span className="block text-[11px] text-muted truncate">
                          {[sx.location.get(u.location_id ?? -1)?.name, sx.company.get(u.company_id ?? -1)?.code, sx.deptLabel(u.department_id, lang)].filter(Boolean).join(' · ') || u.email}
                        </span>
                      </span>
                      {u.group_ids.length > 0 && <ShieldCheck className="w-3.5 h-3.5 text-accent/70 shrink-0" />}
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
            <div className="min-w-0">
              {sel ? <UserDetail key={sel} id={sel} /> : (
                <div className="card"><EmptyState icon={<UserRound className="w-6 h-6" />} title={t('access.pickUser')} text={t('access.pickUserHint')}
                  action={<div className="w-72 mx-auto"><PersonPicker placeholder={t('people.search')} onPick={p => setSel(p.id)} /></div>} /></div>
              )}
            </div>
          </div>
        )}
      </div>
    </Layout>
  )
}
