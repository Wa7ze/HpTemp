// Inventory import: Excel sheets and Word handover forms (.docx).
// Upload one or many files -> review a preview per file (who, what changes,
// conflicts) -> adjust -> confirm. Nothing is written before confirm, and an
// existing value only changes where the admin chose "use form value".
import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  FileText, FileSpreadsheet, CheckCircle2, AlertTriangle, XCircle, Loader2, UserCheck, UserPlus, HelpCircle,
  Trash2, Download, History, Copy, SkipForward, ArrowLeftRight, Clock,
} from 'lucide-react'
import { useLang, type TKey } from '../../i18n'
import { errorMessage } from '../../lib/api'
import { toast } from '../../lib/toast'
import { fmtDate } from '../../lib/format'
import { useStructureIndex } from '../../lib/structure'
import {
  importApi, usePendingBatches, useImportHistory,
  type Batch, type ImportFile, type RecordPlan, type RecordDecision, type Decisions, type FieldRow, type DevicePlan,
  type ConfirmResult, type ImportSummary,
} from '../../lib/inventoryQueries'
import { FileDrop } from '../ui/Files'
import { Select, Callout } from '../ui/form'
import { Tabs, EmptyState } from '../ui/misc'
import PersonPicker from './PersonPicker'

const STATUS_STYLE: Record<string, string> = {
  ready: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
  conflicts: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
  needs_review: 'bg-red-500/10 text-red-300 border-red-500/25',
  failed: 'bg-red-500/10 text-red-300 border-red-500/25',
  skipped: 'bg-surface-2 text-muted border-border',
  imported: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
  changed: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
  blocked: 'bg-red-500/10 text-red-300 border-red-500/25',
}

function fileStatus(f: ImportFile): string {
  return f.status === 'preview' ? f.plan?.status ?? 'ready' : f.status
}

function StatusChip({ status }: { status: string }) {
  const { td } = useLang()
  return <span className={`badge ${STATUS_STYLE[status] ?? 'bg-surface-2 text-muted border-border'}`}>{td(`import.status.${status}`, status)}</span>
}

function Summary({ s }: { s: ImportSummary }) {
  const { t } = useLang()
  return <span className="text-xs text-muted tabular">{t('import.resultSummary', {
    created: s.users_created, updated: s.users_updated, dnew: s.devices_created, dupd: s.devices_updated, issues: s.issues,
  })}{s.deactivated ? ` · ${t('import.deactivatedCount', { n: s.deactivated })}` : ''}</span>
}

// ── One extracted record (a Word form, or one person from an Excel sheet) ────
function KeepUse({ row, onChoose }: { row: FieldRow; onChoose: (c: 'keep' | 'use') => void }) {
  const { t } = useLang()
  if (row.action === 'same') return <span className="text-xs text-muted">{t('import.same')}</span>
  if (row.action === 'set') return <span className="badge bg-sky-500/10 text-sky-300 border-sky-500/25">{t('import.willSet')}</span>
  const btn = (c: 'keep' | 'use', label: TKey) => (
    <button type="button" onClick={() => onChoose(c)} aria-pressed={row.choice === c}
      className={`px-2 h-7 rounded-md text-xs font-medium transition-colors ${row.choice === c ? (c === 'use' ? 'bg-accent text-white' : 'bg-surface-3 text-primary') : 'text-muted hover:text-primary'}`}>
      {t(label)}
    </button>
  )
  return (
    <span className={`inline-flex items-center gap-0.5 p-0.5 rounded-lg border ${row.action === 'conflict' ? 'border-amber-500/40 bg-amber-500/5' : 'border-border bg-surface-2'}`}>
      {btn('keep', row.action === 'conflict' ? 'import.keepDb' : 'import.leaveEmpty')}
      {btn('use', row.action === 'conflict' ? 'import.useForm' : 'import.fill')}
    </span>
  )
}

function RecordReview({ plan, extracted, decision, onChange, kind }: {
  plan: RecordPlan; extracted: Record<string, any>; decision: RecordDecision; kind: 'docx' | 'xlsx'
  onChange: (d: RecordDecision) => void
}) {
  const { t, td, lang } = useLang()
  const sx = useStructureIndex()
  const e = plan.employee
  const set = (patch: Partial<RecordDecision>) => onChange({ ...decision, ...patch })
  const setId = (k: string, v: number | null) => set({ set_ids: { ...(decision.set_ids ?? {}), [k]: v as number } })
  const setEdit = (k: string, v: string) => set({ edits: { ...(decision.edits ?? {}), [k]: v } })
  const choose = (k: string, c: 'keep' | 'use') => set({ choices: { ...(decision.choices ?? {}), [k]: c } })
  const dev = (idx: string, patch: Record<string, unknown>) => {
    const cur = decision.devices?.[idx] ?? {}
    set({ devices: { ...(decision.devices ?? {}), [idx]: { ...cur, ...patch } } })
  }
  const siteOfLoc = sx.location.get(plan.location_id ?? -1)?.site_id
  const deptOptions = sx.data.departments.filter(d => siteOfLoc == null || d.site_id === siteOfLoc)
  const copyLabels = () => { navigator.clipboard?.writeText(plan.unknown_labels.join('\n')); toast.success(t('import.copied')) }

  if (plan.skipped) {
    return (
      <div className="card p-4 flex items-center gap-3">
        <SkipForward className="w-4 h-4 text-muted" />
        <p className="text-sm text-muted flex-1">{t('import.recordSkipped')}</p>
        <button className="btn-secondary btn-sm" onClick={() => set({ skip: false })}>{t('import.include')}</button>
      </div>
    )
  }

  const statusIcon = e.status === 'matched' ? <UserCheck className="w-4 h-4 text-emerald-400" />
    : e.status === 'new' ? <UserPlus className="w-4 h-4 text-sky-400" /> : <HelpCircle className="w-4 h-4 text-amber-400" />

  return (
    <div className="space-y-4">
      {plan.blocking.length > 0 && (
        <Callout tone="danger" icon={<XCircle className="w-4 h-4" />}>
          <ul className="space-y-0.5">{plan.blocking.map(b => <li key={b}>{td(`import.block.${b}`, b)}</li>)}</ul>
        </Callout>
      )}
      {plan.same_person_as && (
        <Callout tone="accent" icon={<ArrowLeftRight className="w-4 h-4" />}>
          {t('import.samePerson', { file: plan.same_person_as.filename, date: plan.same_person_as.date ?? '—' })}
        </Callout>
      )}

      {/* Employee */}
      <section className="card p-4 space-y-3">
        <div className="flex items-start gap-3">
          {statusIcon}
          <div className="flex-1 min-w-0">
            <p className="text-sm text-primary font-medium">
              <span dir="auto">{e.status === 'matched' ? e.user_name : e.name ?? t('common.unknown')}</span>
              {e.employee_no && <span className="text-muted font-mono text-xs ms-2" dir="ltr">{e.employee_no}</span>}
            </p>
            <p className="text-xs text-muted">
              {e.status === 'matched' ? t('import.matchedBy', { by: td(`import.by.${e.by}`, e.by ?? '') })
                : e.status === 'new' ? t('import.newEmployee') : t('import.needsReview')}
              {e.inactive && <> · <span className="text-amber-300">{t('import.inactiveUser')}</span></>}
            </p>
          </div>
          <div className="flex gap-1 shrink-0">
            {decision.employee && decision.employee.mode !== 'auto' && (
              <button className="btn-ghost btn-sm text-muted" onClick={() => set({ employee: { mode: 'auto' } })}>{t('import.automatic')}</button>
            )}
            {e.status !== 'new' && (
              <button className="btn-secondary btn-sm" onClick={() => set({ employee: { mode: 'new' } })}>{t('import.createNew')}</button>
            )}
          </div>
        </div>
        {e.suggestions.length > 0 && e.status !== 'matched' && (
          <div className="space-y-1">
            <p className="text-xs text-muted">{t('import.didYouMean')}</p>
            {e.suggestions.map(s => (
              <button key={s.id} onClick={() => set({ employee: { mode: 'match', user_id: s.id } })}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-surface-2/60 hover:border-accent/40 text-start text-sm">
                <span className="flex-1 truncate text-primary" dir="auto">{s.name}</span>
                <span className="text-xs text-muted">{s.reason}</span>
                <span className="text-xs text-muted tabular">{Math.round(s.score * 100)}%</span>
              </button>
            ))}
          </div>
        )}
        <div className="max-w-sm"><PersonPicker placeholder={t('import.pickEmployee')} onPick={p => set({ employee: { mode: 'match', user_id: p.id } })} /></div>
        {(e.is_new || decision.set_ids?.location_id != null) && (
          <label className="block max-w-sm text-xs text-muted space-y-1">
            <span>{t('inventory.location')}{e.is_new && <span className="text-red-400"> *</span>}</span>
            <Select value={plan.location_id ?? ''} onChange={ev => setId('location_id', ev.target.value ? Number(ev.target.value) : null)}>
              <option value="">{t('import.pickLocation')}</option>
              {sx.data.sites.map(s => (
                <optgroup key={s.id} label={s.name}>
                  {sx.data.locations.filter(l => l.site_id === s.id).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </optgroup>
              ))}
            </Select>
          </label>
        )}
      </section>

      {/* Fields (shown once we know who the employee is) */}
      {plan.fields.length > 0 && e.status !== 'review' && (
        <section className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border">
              <th className="th">{t('import.colField')}</th><th className="th">{t('import.colForm')}</th>
              <th className="th">{t('import.colDb')}</th><th className="th">{t('import.colResult')}</th>
            </tr></thead>
            <tbody>
              {plan.fields.map(r => (
                <tr key={r.key} className={`border-b border-border/40 ${r.action === 'conflict' ? 'bg-amber-500/5' : ''}`}>
                  <td className="td text-xs text-muted">{td(`import.field.${r.key}`, r.label)}</td>
                  <td className="td text-xs">
                    {r.key === 'department_id' ? (
                      <Select value={r.form ?? ''} onChange={ev => setId('department_id', ev.target.value ? Number(ev.target.value) : null)} className="h-8 text-xs">
                        {deptOptions.map(d => <option key={d.id} value={d.id}>{lang === 'ar' && d.name_ar ? d.name_ar : d.name} · {sx.site.get(d.site_id)?.code}</option>)}
                      </Select>
                    ) : r.key === 'company_id' ? (
                      <Select value={r.form ?? ''} onChange={ev => setId('company_id', ev.target.value ? Number(ev.target.value) : null)} className="h-8 text-xs">
                        {sx.data.companies.map(c => <option key={c.id} value={c.id}>{c.code}</option>)}
                      </Select>
                    ) : ['name', 'employee_no', 'title'].includes(r.key) ? (
                      <input defaultValue={r.form ?? ''} onBlur={ev => ev.target.value !== (r.form ?? '') && setEdit(r.key, ev.target.value)}
                        className="input h-8 text-xs" dir="auto" />
                    ) : <span className="text-primary" dir="auto">{r.form_display ?? String(r.form)}</span>}
                    {r.superseded_by && <p className="text-[11px] text-amber-300 mt-1">{t('import.superseded', { file: r.superseded_by })}</p>}
                  </td>
                  <td className="td text-xs text-muted"><span dir="auto">{r.db_display ?? (r.db == null || r.db === '' ? '—' : String(r.db))}</span></td>
                  <td className="td"><KeepUse row={r} onChoose={c => choose(r.key, c)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {plan.company_source && <p className="px-4 py-2 text-[11px] text-muted border-t border-border">{t('import.companyFrom', { source: plan.company_source })}</p>}
        </section>
      )}

      {/* Manager not matched */}
      {plan.manager.raw && plan.manager.status !== 'matched' && (
        <section className="card p-4 space-y-2">
          <p className="text-sm text-primary">{t('import.managerUnmatched', { name: plan.manager.raw })}</p>
          <div className="flex flex-wrap gap-1">
            {plan.manager.suggestions.map(s => (
              <button key={s.id} className="btn-secondary btn-sm" onClick={() => setId('manager_id', s.id)}><span dir="auto">{s.name}</span></button>
            ))}
          </div>
          <div className="max-w-sm"><PersonPicker placeholder={t('import.pickManager')} onPick={p => setId('manager_id', p.id)} /></div>
          <p className="text-[11px] text-muted">{t('import.managerIssueHint')}</p>
        </section>
      )}

      {/* Devices */}
      {plan.devices.length > 0 && (
        <section className="card overflow-hidden">
          <p className="px-4 pt-3 text-[11px] uppercase tracking-wider text-muted font-semibold">{t('import.devices')}</p>
          <ul className="divide-y divide-border/40">
            {plan.devices.map((d: DevicePlan) => {
              const idx = String(d.idx)
              const edits = decision.devices?.[idx]?.edits ?? {}
              return (
                <li key={idx} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge bg-surface-2 text-primary border-border">{d.type ? td(`import.dtype.${d.type}`, d.type) : t('import.legacyRow')}</span>
                    {kind === 'docx' && !d.legacy ? (
                      <>
                        <input defaultValue={edits.brand ?? d.brand ?? ''} placeholder={t('device.brand')} className="input h-8 w-28 text-xs" dir="auto"
                          onBlur={ev => ev.target.value !== (d.brand ?? '') && dev(idx, { edits: { ...edits, brand: ev.target.value } })} />
                        <input defaultValue={edits.model ?? d.model ?? ''} placeholder={t('device.model')} className="input h-8 w-28 text-xs" dir="auto"
                          onBlur={ev => ev.target.value !== (d.model ?? '') && dev(idx, { edits: { ...edits, model: ev.target.value } })} />
                        <input defaultValue={edits.serial ?? d.serial ?? ''} placeholder={t('device.serial')} className="input h-8 w-32 text-xs font-mono" dir="ltr"
                          onBlur={ev => ev.target.value !== (d.serial ?? '') && dev(idx, { edits: { ...edits, serial: ev.target.value } })} />
                      </>
                    ) : <span className="text-xs text-muted" dir="auto">{[d.brand, d.model, d.serial && `SN ${d.serial}`].filter(Boolean).join(' · ')}</span>}
                    {d.status && <span className="text-[11px] text-muted">({td(`import.dstatus.${d.status}`, d.status)})</span>}
                    <span className="ms-auto">
                      <Select value={d.action} onChange={ev => dev(idx, { choice: ev.target.value })} className={`h-8 text-xs ${['move', 'keep'].includes(d.action) ? 'border-amber-500/40' : ''}`}>
                        {d.choices.map(c => <option key={c} value={c}>{td(`import.action.${c}`, c)}</option>)}
                      </Select>
                    </span>
                  </div>
                  {d.holder_id != null && d.holder_id !== plan.employee.user_id && (
                    <p className="text-xs text-amber-300">{t('import.heldBy', { name: d.holder_name ?? t('device.unassigned') })}</p>
                  )}
                  {d.replaces && d.replaces.length > 0 && <p className="text-xs text-muted">{t('import.replacesHint')}</p>}
                  {d.changes.filter(c => c.action !== 'same' && c.action !== 'set').length > 0 && (
                    <ul className="flex flex-wrap gap-2">
                      {d.changes.filter(c => c.action !== 'same' && c.action !== 'set').map(c => (
                        <li key={c.key} className="flex items-center gap-2 text-xs bg-surface-2/60 border border-border rounded-lg ps-2.5 pe-1 py-1">
                          <span className="text-muted">{c.key}:</span>
                          <span dir="auto" className="text-muted line-through decoration-muted/40">{c.db == null || c.db === '' ? '—' : String(c.db)}</span>
                          <span dir="auto" className="text-primary">{String(c.form)}</span>
                          <KeepUse row={c} onChoose={ch => dev(idx, { choices: { ...(decision.devices?.[idx]?.choices ?? {}), [c.key]: ch } })} />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {(plan.notes || plan.warnings.length > 0 || plan.unknown_labels.length > 0) && (
        <section className="card p-4 space-y-2 text-xs">
          {plan.notes && <p className="text-muted">{t('import.notesAdded')}: <span className="text-primary" dir="auto">{plan.notes}</span></p>}
          {plan.warnings.map(w => <p key={w} className="text-amber-300" dir="auto">{w}</p>)}
          {plan.unknown_labels.length > 0 && (
            <div className="flex items-start gap-2">
              <p className="text-muted flex-1">{t('import.unknownLabels')}: <span className="text-primary" dir="auto">{plan.unknown_labels.join(' · ')}</span></p>
              <button className="icon-btn w-7 h-7" onClick={copyLabels} title={t('import.copyLabels')} aria-label={t('import.copyLabels')}><Copy className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </section>
      )}

      {kind === 'docx' && extracted.form && (
        <details className="card p-4 text-xs">
          <summary className="cursor-pointer text-muted select-none">{t('import.formInfo')}</summary>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 mt-3">
            {Object.entries(extracted.form as Record<string, string | null>).filter(([, v]) => v).map(([k, v]) => (
              <div key={k}><dt className="text-muted">{td(`import.form.${k}`, k)}</dt><dd className="text-primary" dir="auto">{td(`import.ftype.${v}`, String(v))}</dd></div>
            ))}
          </dl>
        </details>
      )}

      <button className="btn-ghost btn-sm text-muted" onClick={() => set({ skip: true })}><SkipForward className="w-3 h-3" />{t('import.skipRecord')}</button>
    </div>
  )
}

// ── One uploaded file ────────────────────────────────────────────────────────
function FileReview({ file, onDecide }: { file: ImportFile; onDecide: (d: Decisions) => void }) {
  const { t } = useLang()
  const [rec, setRec] = useState(0)
  const [filter, setFilter] = useState<'all' | 'attention'>('attention')
  const dec = file.decisions ?? {}
  const plans = file.plan?.records ?? []
  const setRecord = (i: number, d: RecordDecision) => onDecide({ ...dec, records: { ...(dec.records ?? {}), [String(i)]: d } })

  if (file.status === 'failed' || file.error) {
    return <Callout tone="danger" icon={<XCircle className="w-4 h-4" />}><span dir="auto">{file.error}</span></Callout>
  }
  if (file.status !== 'preview') {
    return (
      <div className="card p-4 space-y-2">
        <StatusChip status={file.status} />
        {file.summary && <div><Summary s={file.summary} /></div>}
      </div>
    )
  }
  const plan = file.plan
  const already = plan?.already_imported
  const attention = (p: RecordPlan) => !p.skipped && (p.blocking.length > 0 || p.employee.status !== 'matched'
    || p.fields.some(f => f.action === 'conflict') || p.devices.some(d => ['move', 'keep'].includes(d.action)))
  const list = plans.map((p, i) => ({ p, i })).filter(({ p }) => filter === 'all' || attention(p))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip status={fileStatus(file)} />
        <span className="text-sm text-primary font-medium truncate" dir="auto">{file.filename}</span>
        <span className="ms-auto" />
        {dec.skip
          ? <button className="btn-secondary btn-sm" onClick={() => onDecide({ ...dec, skip: false })}>{t('import.include')}</button>
          : <button className="btn-ghost btn-sm text-muted" onClick={() => onDecide({ ...dec, skip: true })}><SkipForward className="w-3 h-3" />{t('import.skipFile')}</button>}
      </div>
      {already && (
        <Callout tone="warn" icon={<Clock className="w-4 h-4" />}>
          {t('import.alreadyImported', { date: fmtDate(already.at), by: already.by ?? '—' })}
          {plan?.skipped_default && <button className="underline ms-2" onClick={() => onDecide({ ...dec, skip: false })}>{t('import.importAnyway')}</button>}
        </Callout>
      )}
      {file.kind === 'xlsx' ? (
        <>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted">{t('import.rows', { n: plans.length })}</span>
            <Select value={filter} onChange={e => setFilter(e.target.value as 'all' | 'attention')} className="h-8 text-xs w-auto ms-auto">
              <option value="attention">{t('import.showAttention')}</option>
              <option value="all">{t('import.showAll')}</option>
            </Select>
          </div>
          <div className="grid lg:grid-cols-[240px_1fr] gap-3">
            <ul className="card p-1 max-h-[420px] overflow-auto">
              {list.length === 0 && <li className="px-3 py-2 text-xs text-muted">{t('import.nothingToReview')}</li>}
              {list.map(({ p, i }) => (
                <li key={i}>
                  <button onClick={() => setRec(i)} className={`w-full text-start px-3 py-2 rounded-lg text-xs flex items-center gap-2 ${rec === i ? 'bg-accent/12 text-accent' : 'text-muted hover:text-primary hover:bg-surface-2'}`}>
                    <span className="flex-1 truncate" dir="auto">{file.extracted[i]?.row_label}</span>
                    {p.blocking.length > 0 ? <XCircle className="w-3 h-3 text-red-400" /> : attention(p) ? <AlertTriangle className="w-3 h-3 text-amber-400" /> : null}
                  </button>
                </li>
              ))}
            </ul>
            {plans[rec] && <RecordReview kind="xlsx" plan={plans[rec]} extracted={file.extracted[rec] ?? {}} decision={dec.records?.[String(rec)] ?? {}} onChange={d => setRecord(rec, d)} />}
          </div>
          {(plan?.missing?.length ?? 0) > 0 && (
            <section className="card p-4 space-y-2">
              <p className="text-sm text-primary font-medium">{t('import.missingTitle', { n: plan!.missing!.length })}</p>
              <p className="text-xs text-muted">{t('import.missingHint')}</p>
              <ul className="grid sm:grid-cols-2 gap-1">
                {plan!.missing!.map(m => {
                  const on = (dec.deactivate ?? []).includes(m.id)
                  return (
                    <li key={m.id}>
                      <label className="flex items-center gap-2 text-xs px-2 py-1.5 rounded-lg hover:bg-surface-2 cursor-pointer">
                        <input type="checkbox" checked={on} onChange={() => onDecide({ ...dec, deactivate: on ? (dec.deactivate ?? []).filter(x => x !== m.id) : [...(dec.deactivate ?? []), m.id] })} />
                        <span className="flex-1 truncate text-primary" dir="auto">{m.name}</span>
                        <span className="text-muted" dir="auto">{m.location ?? m.site}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
          {plan?.columns_found && plan.columns_found.length > 0 && (
            <details className="text-xs"><summary className="text-muted cursor-pointer">{t('import.columns', { n: plan.columns_found.length })}</summary>
              <ul className="mt-1 ps-2" dir="ltr">{plan.columns_found.map(c => <li key={c} className="text-accent/80 font-mono">{c}</li>)}</ul>
            </details>
          )}
        </>
      ) : plans[0] && (
        <RecordReview kind="docx" plan={plans[0]} extracted={file.extracted[0] ?? {}} decision={dec.records?.['0'] ?? {}} onChange={d => setRecord(0, d)} />
      )}
    </div>
  )
}

// ── A batch (one upload) ─────────────────────────────────────────────────────
function BatchReview({ batch, setBatch, onClose, onImported }: {
  batch: Batch; setBatch: (b: Batch) => void; onClose: () => void; onImported: () => void
}) {
  const { t } = useLang()
  const qc = useQueryClient()
  const [sel, setSel] = useState(batch.files[0]?.id)
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<ConfirmResult[] | null>(null)
  const file = batch.files.find(f => f.id === sel) ?? batch.files[0]
  const pending = batch.files.filter(f => f.status === 'preview')
  const toApply = pending.filter(f => !['skipped'].includes(fileStatus(f)))
  const blocked = toApply.filter(f => fileStatus(f) === 'needs_review')

  const decide = async (fileId: number, d: Decisions) => {
    try { setBatch(await importApi.decide(batch.id, fileId, d)) } catch (e) { toast.error(errorMessage(e, 'import.failed')) }
  }
  const confirm = async () => {
    setBusy(true)
    try {
      const r = await importApi.confirm(batch.id)
      setBatch(r.batch); setResults(r.results)
      onImported()
      qc.invalidateQueries({ queryKey: ['import'] })
      const ok = r.results.filter(x => x.status === 'imported').length
      toast.success(t('import.confirmedToast', { n: ok }))
    } catch (e) { toast.error(errorMessage(e, 'import.failed')) } finally { setBusy(false) }
  }
  const discard = async () => {
    try { await importApi.discard(batch.id); qc.invalidateQueries({ queryKey: ['import'] }); onClose() }
    catch (e) { toast.error(errorMessage(e, 'import.failed')) }
  }

  return (
    <div className="space-y-4">
      {results && (
        <Callout tone="accent" icon={<CheckCircle2 className="w-4 h-4" />}>
          <ul className="space-y-1">
            {results.map(r => (
              <li key={r.file_id} className="flex flex-wrap items-center gap-2">
                <StatusChip status={r.status} /><span dir="auto">{r.filename}</span>
                {r.summary && <Summary s={r.summary} />}{r.message && <span className="text-xs text-muted" dir="auto">{r.message}</span>}
              </li>
            ))}
          </ul>
        </Callout>
      )}
      <div className="grid lg:grid-cols-[260px_1fr] gap-4 items-start">
        <aside className="card p-1.5 space-y-0.5 lg:sticky lg:top-0">
          {batch.files.map(f => (
            <button key={f.id} onClick={() => setSel(f.id)}
              className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-start ${f.id === file?.id ? 'bg-accent/12' : 'hover:bg-surface-2'}`}>
              {f.kind === 'xlsx' ? <FileSpreadsheet className="w-4 h-4 text-muted shrink-0" /> : <FileText className="w-4 h-4 text-muted shrink-0" />}
              <span className="flex-1 min-w-0">
                <span className="block text-xs text-primary truncate" dir="auto">{f.filename}</span>
                <StatusChip status={fileStatus(f)} />
              </span>
            </button>
          ))}
        </aside>
        <div className="min-w-0">{file && <FileReview key={file.id} file={file} onDecide={d => decide(file.id, d)} />}</div>
      </div>
      <div className="sticky bottom-0 -mx-1 px-1 py-3 bg-gradient-to-t from-bg via-bg/95 to-transparent flex flex-wrap items-center gap-2">
        {batch.status === 'preview' ? (
          <>
            <button className="btn-ghost text-muted" onClick={discard}><Trash2 className="w-4 h-4" />{t('import.discard')}</button>
            <button className="btn-secondary" onClick={onClose}>{t('import.later')}</button>
            <span className="ms-auto text-xs text-muted">{blocked.length > 0 && t('import.blockedCount', { n: blocked.length })}</span>
            <button className="btn-primary" disabled={busy || toApply.length === blocked.length} onClick={confirm}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {t('import.confirmN', { n: toApply.length - blocked.length })}
            </button>
          </>
        ) : <button className="btn-primary ms-auto" onClick={onClose}>{t('common.close')}</button>}
      </div>
    </div>
  )
}

function HistoryList() {
  const { t } = useLang()
  const { data = [], isLoading } = useImportHistory()
  if (isLoading) return <Loader2 className="w-5 h-5 animate-spin text-muted" />
  if (!data.length) return <EmptyState icon={<History className="w-6 h-6" />} title={t('import.noHistory')} />
  return (
    <ul className="card divide-y divide-border/50">
      {data.map(h => (
        <li key={h.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          {h.kind === 'xlsx' ? <FileSpreadsheet className="w-4 h-4 text-muted" /> : <FileText className="w-4 h-4 text-muted" />}
          <div className="flex-1 min-w-0">
            <p className="text-sm text-primary truncate" dir="auto">{h.filename}</p>
            <p className="text-xs text-muted">{fmtDate(h.imported_at)}{h.by && <> · <span dir="auto">{h.by}</span></>}</p>
            {h.summary && <Summary s={h.summary} />}
            {h.error && <p className="text-xs text-red-300" dir="auto">{h.error}</p>}
          </div>
          <StatusChip status={h.status} />
          <button className="icon-btn w-8 h-8" title={t('import.download')} aria-label={t('import.download')}
            onClick={() => importApi.download(h.id, h.filename).catch(e => toast.error(errorMessage(e, 'import.failed')))}>
            <Download className="w-4 h-4" />
          </button>
        </li>
      ))}
    </ul>
  )
}

export default function ImportCenter({ onImported }: { onImported: () => void }) {
  const { t } = useLang()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'new' | 'history'>('new')
  const [batch, setBatch] = useState<Batch | null>(null)
  const [uploading, setUploading] = useState(false)
  const { data: pending = [] } = usePendingBatches()

  const upload = async (files: File[]) => {
    setUploading(true)
    try {
      setBatch(await importApi.preview(files))
      qc.invalidateQueries({ queryKey: ['import', 'batches'] })
    } catch (e) { toast.error(errorMessage(e, 'import.failed')) } finally { setUploading(false) }
  }
  const resume = async (id: number) => {
    try { setBatch(await importApi.get(id)) } catch (e) { toast.error(errorMessage(e, 'import.failed')) }
  }
  const counts = useMemo(() => batch?.files.length ?? 0, [batch])

  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} items={[
        { key: 'new', label: t('import.tabNew'), icon: <FileText className="w-3.5 h-3.5" />, count: counts || undefined },
        { key: 'history', label: t('import.tabHistory'), icon: <History className="w-3.5 h-3.5" /> },
      ]} />
      {tab === 'history' ? <HistoryList /> : batch ? (
        <BatchReview batch={batch} setBatch={setBatch} onClose={() => setBatch(null)} onImported={onImported} />
      ) : (
        <div className="max-w-2xl space-y-4">
          <div>
            <h2 className="font-semibold text-primary">{t('import.title')}</h2>
            <p className="text-muted text-sm mt-1">{t('import.subtitleNew')}</p>
          </div>
          <FileDrop multiple accept=".docx,.xlsx,.xls,.doc" onFiles={upload} disabled={uploading} busy={uploading}
            title={uploading ? t('import.processing') : t('import.dropNew')} hint={t('import.dropHintNew')} />
          <p className="text-xs text-muted">{t('import.safeHint')}</p>
          {pending.length > 0 && (
            <section className="space-y-2">
              <p className="text-[11px] uppercase tracking-wider text-muted font-semibold">{t('import.pending')}</p>
              <ul className="card divide-y divide-border/50">
                {pending.map(b => (
                  <li key={b.id} className="flex items-center gap-3 px-4 py-3">
                    <Clock className="w-4 h-4 text-muted" />
                    <div className="flex-1 min-w-0 text-sm">
                      <p className="text-primary">{t('import.pendingItem', { n: b.files, pending: b.pending })}</p>
                      <p className="text-xs text-muted">{fmtDate(b.created_at)}{b.created_by && <> · <span dir="auto">{b.created_by}</span></>}</p>
                    </div>
                    <button className="btn-secondary btn-sm" onClick={() => resume(b.id)}>{t('import.resume')}</button>
                    <button className="icon-btn w-8 h-8 hover:text-red-400" title={t('import.discard')} aria-label={t('import.discard')}
                      onClick={() => importApi.discard(b.id).then(() => qc.invalidateQueries({ queryKey: ['import', 'batches'] }))}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
