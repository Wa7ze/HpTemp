// Inventory "Data issues" report: problems found in the data or left by imports.
// Every item offers the fitting actions (edit, split, merge, assign, dismiss);
// a resolved item disappears immediately.
import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Scissors, Merge, UserPlus, Pencil, EyeOff, FileText, AlertTriangle } from 'lucide-react'
import { useLang, type TKey } from '../../i18n'
import { useDataIssues, useResolveIssue, type DataIssue, type IssueDevice } from '../../lib/inventoryQueries'
import { useStructureIndex } from '../../lib/structure'
import { Select } from '../ui/form'
import { EmptyState } from '../ui/misc'
import { Skeleton } from '../ui/Skeleton'
import PersonPicker from './PersonPicker'

const ORDER = ['duplicate_serial', 'same_device_twice', 'piped_entry', 'bad_os', 'serial_kept_with_holder',
  'leaver_holds_device', 'inventory_differs', 'previous_device_replaced', 'unmatched_person', 'unmatched_manager',
  'unknown_company', 'missing_department', 'no_department', 'unassigned_company', 'unusual_employee_no']
const DEVICE_KINDS = new Set(['duplicate_serial', 'same_device_twice', 'piped_entry', 'bad_os', 'serial_kept_with_holder',
  'leaver_holds_device', 'inventory_differs', 'previous_device_replaced'])

const devText = (d: IssueDevice | null | undefined) =>
  d ? [d.brand, d.model, d.serial_number && `SN ${d.serial_number}`, d.device_name].filter(Boolean).join(' · ') || `#${d.id}` : ''

function DeviceEditor({ device, onSave, onCancel }: { device: IssueDevice; onSave: (v: Record<string, string>) => void; onCancel: () => void }) {
  const { t } = useLang()
  const [v, setV] = useState<Record<string, string>>({
    brand: device.brand ?? '', model: device.model ?? '', serial_number: device.serial_number ?? '',
    device_name: device.device_name ?? '', lp_os: device.lp_os ?? '', pc_os: device.pc_os ?? '',
  })
  const fields: [string, TKey][] = [['brand', 'device.brand'], ['model', 'device.model'], ['serial_number', 'device.serial'],
    ['device_name', 'device.computerName'], ['lp_os', 'inventory.lpOs'], ['pc_os', 'inventory.pcOs']]
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-3">
      {fields.map(([k, label]) => (
        <label key={k} className="text-xs text-muted space-y-1">
          <span>{t(label)}</span>
          <input value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} className="input h-9 text-sm" dir="auto" />
        </label>
      ))}
      <div className="col-span-full flex gap-2 justify-end">
        <button className="btn-secondary btn-sm" onClick={onCancel}>{t('common.cancel')}</button>
        <button className="btn-primary btn-sm" onClick={() => {
          const changed = Object.fromEntries(Object.entries(v).filter(([k, x]) => (x || null) !== ((device as any)[k] || null)).map(([k, x]) => [k, x || null]))
          onSave(changed as Record<string, string>)
        }}>{t('common.save')}</button>
      </div>
    </div>
  )
}

function IssueCard({ issue }: { issue: DataIssue }) {
  const { t, td, lang } = useLang()
  const sx = useStructureIndex()
  const resolve = useResolveIssue()
  const [mode, setMode] = useState<'' | 'edit' | 'assign' | 'dismiss' | 'dept' | 'company'>('')
  const [reason, setReason] = useState('')
  const act = (action: string, data?: Record<string, unknown>) => resolve.mutate({ id: issue.id, action, data })
  const d = issue.details
  const dev = issue.device
  const userSite = issue.user?.location_id != null ? sx.location.get(issue.user.location_id)?.site_id : undefined
  const deptOptions = sx.data.departments.filter(x => userSite == null || x.site_id === userSite)
  const candidates = new Set((issue.user?.department_candidates ?? []).map(c => c.toLowerCase()))

  const describe = (): React.ReactNode => {
    switch (issue.kind) {
      case 'duplicate_serial':
      case 'same_device_twice':
        return t('issues.desc.serial', { serial: d.serial ?? '' })
      case 'piped_entry':
        return Object.entries(d.fields ?? {}).map(([k, v]) => `${k}: ${v}`).join(' · ')
      case 'bad_os':
        return t('issues.desc.badOs', { value: String(d.value ?? ''), field: d.field === 'lp_os' ? t('inventory.lpOs') : t('inventory.pcOs') })
      case 'serial_kept_with_holder':
      case 'leaver_holds_device':
        return t('issues.desc.kept', { serial: d.serial ?? '', holder: d.holder ?? t('common.unknown') })
      case 'inventory_differs':
        return t('issues.desc.differs', { serial: d.db_serial ?? '—', json: (d.json_serials ?? []).filter(Boolean).join(', ') || '—' })
      case 'no_department':
        return d.candidates?.length ? t('issues.desc.candidates', { list: d.candidates.join(' / ') }) : null
      default:
        return d.value ? <span dir="auto">“{String(d.value)}”</span> : null
    }
  }

  return (
    <motion.li layout exit={{ opacity: 0, height: 0, marginTop: 0 }} transition={{ duration: 0.25 }}
      className="card p-4 overflow-hidden">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0 space-y-1">
          <p className="text-sm text-primary font-medium">{td(`issues.kind.${issue.kind}`, issue.kind)}</p>
          {describe() && <p className="text-xs text-muted" dir="auto">{describe()}</p>}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {issue.user && <span>{t('issues.user')}: <span className="text-primary" dir="auto">{issue.user.name ?? `#${issue.user.id}`}</span></span>}
            {dev && <span>{t('issues.device')}: <span className="text-primary" dir="auto">{devText(dev)}</span></span>}
            {issue.source_file?.filename && <span className="inline-flex items-center gap-1"><FileText className="w-3 h-3" /><span dir="auto">{issue.source_file.filename}</span></span>}
          </div>
          {issue.holders.length > 0 && (
            <ul className="mt-2 space-y-1">
              {issue.holders.map(h => (
                <li key={h.device_id} className="flex items-center gap-2 text-xs bg-surface-2/60 border border-border rounded-lg px-2.5 py-1.5">
                  <span className="flex-1 min-w-0 truncate"><span className="text-primary" dir="auto">{h.user_name ?? t('device.unassigned')}</span>
                    <span className="text-muted"> · {devText(h.device)}</span></span>
                  {(issue.kind === 'same_device_twice' || issue.kind === 'duplicate_serial') && (
                    <button className="btn-secondary btn-sm" onClick={() => act('merge', { keep_device_id: h.device_id })}>
                      <Merge className="w-3 h-3" />{t('issues.keepThis')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {mode === 'edit' && dev && <DeviceEditor device={dev} onCancel={() => setMode('')}
            onSave={v => act('edit', { device_id: dev.id, device: v })} />}
          {mode === 'assign' && (
            <div className="mt-3 max-w-sm"><PersonPicker autoFocus placeholder={t('issues.assignTo')}
              onPick={p => act('assign', { device_id: dev?.id, user_id: p.id })} /></div>
          )}
          {mode === 'dept' && (
            <div className="mt-3 max-w-sm">
              <Select defaultValue="" onChange={e => e.target.value && act('assign', { user_id: issue.user?.id, department_id: Number(e.target.value) })}>
                <option value="">{t('issues.pickDepartment')}</option>
                {deptOptions.map(x => (
                  <option key={x.id} value={x.id}>{candidates.has(x.name.toLowerCase()) ? '★ ' : ''}{lang === 'ar' && x.name_ar ? x.name_ar : x.name} · {sx.site.get(x.site_id)?.code}</option>
                ))}
              </Select>
            </div>
          )}
          {mode === 'company' && (
            <div className="mt-3 max-w-sm">
              <Select defaultValue="" onChange={e => e.target.value && act('assign', { user_id: issue.user?.id, company_id: Number(e.target.value) })}>
                <option value="">{t('issues.pickCompany')}</option>
                {sx.data.companies.filter(c => c.code !== 'UNASSIGNED').map(c => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
              </Select>
            </div>
          )}
          {mode === 'dismiss' && (
            <div className="mt-3 flex gap-2 max-w-md">
              <input value={reason} onChange={e => setReason(e.target.value)} placeholder={t('issues.reason')} className="input h-9 text-sm flex-1" dir="auto" autoFocus />
              <button className="btn-secondary btn-sm" onClick={() => act('dismiss', { reason })}>{t('issues.dismiss')}</button>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-1 justify-end shrink-0 max-w-[50%]">
          {issue.kind === 'piped_entry' && (
            <button className="btn-secondary btn-sm" onClick={() => act('split', { device_id: dev?.id })}><Scissors className="w-3 h-3" />{t('issues.split')}</button>
          )}
          {dev && DEVICE_KINDS.has(issue.kind) && (
            <button className="btn-secondary btn-sm" onClick={() => setMode(mode === 'edit' ? '' : 'edit')}><Pencil className="w-3 h-3" />{t('common.edit')}</button>
          )}
          {dev && ['duplicate_serial', 'serial_kept_with_holder', 'leaver_holds_device', 'inventory_differs', 'previous_device_replaced'].includes(issue.kind) && (
            <button className="btn-secondary btn-sm" onClick={() => setMode(mode === 'assign' ? '' : 'assign')}><UserPlus className="w-3 h-3" />{t('issues.assign')}</button>
          )}
          {issue.user && ['no_department', 'missing_department'].includes(issue.kind) && (
            <button className="btn-secondary btn-sm" onClick={() => setMode(mode === 'dept' ? '' : 'dept')}><UserPlus className="w-3 h-3" />{t('issues.assign')}</button>
          )}
          {issue.user && ['unassigned_company', 'unknown_company'].includes(issue.kind) && (
            <button className="btn-secondary btn-sm" onClick={() => setMode(mode === 'company' ? '' : 'company')}><UserPlus className="w-3 h-3" />{t('issues.assign')}</button>
          )}
          <button className="btn-ghost btn-sm text-muted" onClick={() => setMode(mode === 'dismiss' ? '' : 'dismiss')}><EyeOff className="w-3 h-3" />{t('issues.dismiss')}</button>
        </div>
      </div>
    </motion.li>
  )
}

export default function DataIssues() {
  const { t, td } = useLang()
  const { data = [], isLoading } = useDataIssues()
  const [kind, setKind] = useState('')
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of data) m.set(i.kind, (m.get(i.kind) ?? 0) + 1)
    return m
  }, [data])
  const kinds = [...counts.keys()].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
  const shown = kind ? data.filter(i => i.kind === kind) : data

  if (isLoading) return <div className="space-y-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div>
  if (!data.length) return <EmptyState icon={<CheckCircle2 className="w-6 h-6" />} title={t('issues.emptyTitle')} text={t('issues.emptyText')} />

  return (
    <div className="space-y-4 max-w-5xl">
      <div>
        <h2 className="font-semibold text-primary">{t('issues.title')}</h2>
        <p className="text-muted text-sm mt-1">{t('issues.subtitle')}</p>
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('issues.title')}>
        <button role="radio" aria-checked={!kind} onClick={() => setKind('')}
          className={`badge h-7 px-3 cursor-pointer ${!kind ? 'bg-accent/15 text-accent border-accent/30' : 'bg-surface-2 text-muted border-border hover:text-primary'}`}>
          {t('common.all')} <span className="tabular ms-1">{data.length}</span>
        </button>
        {kinds.map(k => (
          <button key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(kind === k ? '' : k)}
            className={`badge h-7 px-3 cursor-pointer ${kind === k ? 'bg-accent/15 text-accent border-accent/30' : 'bg-surface-2 text-muted border-border hover:text-primary'}`}>
            {td(`issues.kind.${k}`, k)} <span className="tabular ms-1">{counts.get(k)}</span>
          </button>
        ))}
      </div>
      <ul className="space-y-2">
        <AnimatePresence initial={false}>
          {shown.map(i => <IssueCard key={i.id} issue={i} />)}
        </AnimatePresence>
      </ul>
    </div>
  )
}
