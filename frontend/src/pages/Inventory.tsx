import { useState, useEffect, useMemo, useRef, memo, forwardRef, lazy, Suspense } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useQueryClient } from '@tanstack/react-query'
import Layout from '../components/Layout'
import {
  Search, Plus, Pencil, Trash2, Laptop, Monitor, ServerCrash, X, Check,
  ZoomIn, ZoomOut, Upload, Table2, FileImage, KeyRound, SlidersHorizontal, ChevronLeft, AlertTriangle, ChevronDown,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLang } from '../i18n'
import { roleBadge, roleLabel } from '../lib/labels'
import { qk, useDevices, useOptions, useSites, useSiteMutations } from '../lib/queries'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { Select } from '../components/ui/form'
import { Tabs, CountBadge } from '../components/ui/misc'
import { motion } from 'framer-motion'
import { Skeleton, InventoryRowsSkeleton, ScanBeam } from '../components/ui/Skeleton'
import { CountLabel } from '../components/ui/Count'
import { useSkeleton, viewVariants, dur } from '../lib/motion'
import { useListTransition } from '../lib/useListTransition'
import Modal from '../components/ui/Modal'
import { Attachments } from '../components/ui/Files'
import type { Device } from '../lib/types'
import { useStructureIndex, type StructureIndex } from '../lib/structure'
import { useDataIssueSummary } from '../lib/inventoryQueries'

const EditDeviceModal  = lazy(() => import('../components/EditDeviceModal'))
const AddDeviceModal   = lazy(() => import('../components/AddDeviceModal'))
const ClearDeviceModal = lazy(() => import('../components/ClearDeviceModal'))
const SetPasswordModal = lazy(() => import('../components/SetPasswordModal'))
const ImportCenter     = lazy(() => import('../components/inventory/ImportCenter'))
const DataIssues       = lazy(() => import('../components/inventory/DataIssues'))

type DType = '' | 'laptop' | 'pc' | 'both'
type SortBy = 'location' | 'name_asc' | 'name_desc' | 'date_new' | 'date_old'
type GroupBy = '' | 'site' | 'location' | 'company' | 'department'
type Pick = number | 'none' | ''
/** A table line: a device, or a group header when "Group by" is on (negative ids) */
type Line = { id: number; d?: Device; group?: { label: string; count: number } }
const NONE = 'none' as const

// Default department sort order — applied whenever sortBy === 'location'
const LOCATION_ORDER = ['showroom', 'ho-1st', 'ho-2nd', 'ho-6th', 'ho-7th', 'admin', 'apl', 'h-vac', 'wh', 'ryd-sc']
function locationRank(loc: string | null): number {
  if (!loc) return LOCATION_ORDER.length + 1
  const idx = LOCATION_ORDER.indexOf(loc.toLowerCase())
  return idx === -1 ? LOCATION_ORDER.length : idx
}

const ROW_HEIGHT = 57

function FilterSelect({ value, onChange, options, placeholder }: {
  value: string; onChange: (v: string) => void; options: string[]; placeholder: string
}) {
  return (
    <Select value={value} onChange={e => onChange(e.target.value)} aria-label={placeholder}
      className={value ? 'text-accent border-accent/30' : 'text-muted'}>
      <option value="">{placeholder}</option>
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </Select>
  )
}

const cell = (v: string | null | undefined, mono = false) =>
  <td className={`td text-xs ${mono ? 'font-mono text-muted' : 'text-muted'}`}><span dir={mono ? 'ltr' : 'auto'}>{v ?? '—'}</span></td>

// ── One table row; memoised so typing in search only re-renders changed rows ─
const DeviceRow = memo(forwardRef<HTMLTableRowElement, {
  d: Device; index: number; showSiteCol: boolean; canSetPassword: boolean; leaving: boolean; sx: StructureIndex
  onEdit: (d: Device) => void; onClear: (d: Device) => void; onDocs: (d: Device) => void; onKey: (d: Device) => void
}>(function DeviceRow({ d, index, showSiteCol, canSetPassword, leaving, sx, onEdit, onClear, onDocs, onKey }, ref) {
  const { t, lang } = useLang()
  const role = d.assigned_user?.role
  const locId = sx.deviceLocation(d)
  const company = sx.company.get(d.assigned_user?.company_id ?? -1)?.code
  const dept = sx.deptLabel(d.assigned_user?.department_id, lang)
  return (
    <tr ref={ref} data-index={index} data-id={d.id} className="border-b border-border/40 hover:bg-surface-2/60 transition-colors group"
      style={leaving ? { opacity: 0, transition: `opacity ${dur(0.15)}s ease` } : undefined}>
      <td className="px-3 py-3">
        {role ? <span className={`badge ${roleBadge(role)}`}>{roleLabel(role, lang)}</span> : <span className="text-muted-2">—</span>}
      </td>
      <td className="sticky start-0 z-10 bg-surface group-hover:bg-surface-2 px-4 py-3">
        <p className="text-primary font-medium"><span dir="auto">{d.assigned_user?.name ?? '—'}</span></p>
        <p className="text-muted text-xs"><span dir="ltr">{d.assigned_user?.email ?? ''}</span></p>
      </td>
      {showSiteCol && (
        <td className="td"><span className="badge bg-surface-2 text-muted border-border" dir="auto">{d.site ?? '—'}</span></td>
      )}
      {cell(locId != null ? sx.location.get(locId)?.name ?? d.location : d.location)}
      <td className="td text-xs">
        <p className="text-primary"><span dir="auto">{company ?? '—'}</span></p>
        <p className="text-muted"><span dir="auto">{dept ?? ''}</span></p>
      </td>
      {cell(d.assigned_user?.employee_no ?? d.employee_num, true)}
      {cell(d.ext_num, true)}
      {cell(d.ip_address, true)}
      <td className="td">
        <p className="text-primary"><span dir="auto">{d.brand ?? '—'}</span></p>
        <p className="text-muted text-xs"><span dir="auto">{d.model ?? ''}</span></p>
      </td>
      <td className="td font-mono text-xs text-primary"><span dir="ltr">{d.device_name ?? '—'}</span></td>
      {cell(d.serial_number, true)}
      <td className="px-3 py-3 text-center">{d.has_laptop ? <Laptop className="w-4 h-4 text-accent mx-auto" aria-label={t('common.yes')} /> : <span className="text-muted-2">—</span>}</td>
      {cell(d.lp_os)}
      <td className="px-3 py-3 text-center">{d.has_pc ? <Monitor className="w-4 h-4 text-accent mx-auto" aria-label={t('common.yes')} /> : <span className="text-muted-2">—</span>}</td>
      {cell(d.pc_os)}
      <td className="px-3 py-3 text-center text-muted text-xs">{d.screen_count > 0 ? d.screen_count : '—'}</td>
      <td className="td">
        <div className="flex items-center gap-1">
          {d.photo_count > 0 && (
            <button onClick={() => onDocs(d)} className="icon-btn w-8 h-8 text-accent/70 hover:text-accent" title={t('inventory.docsCount', { n: d.photo_count })}>
              <FileImage className="w-3.5 h-3.5" />
            </button>
          )}
          {/* Visible on hover, on keyboard focus, and always on touch screens */}
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">
            <button onClick={() => onEdit(d)} className="btn-secondary btn-sm"><Pencil className="w-3 h-3" />{t('common.edit')}</button>
            {canSetPassword && d.assigned_user && (
              <button onClick={() => onKey(d)} className="icon-btn w-8 h-8 hover:text-amber-300" title={t('password.setTitle')} aria-label={t('password.setTitle')}>
                <KeyRound className="w-3.5 h-3.5" />
              </button>
            )}
            <button onClick={() => onClear(d)} className="icon-btn w-8 h-8 hover:text-red-400 hover:bg-red-500/10" title={t('clear.title')} aria-label={t('clear.title')}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </td>
    </tr>
  )
}))

const GroupRow = memo(forwardRef<HTMLTableRowElement, { id: number; index: number; label: string; count: number; colCount: number }>(
  function GroupRow({ id, index, label, count, colCount }, ref) {
    return (
      <tr ref={ref} data-index={index} data-id={id} className="bg-surface-2/70 border-b border-border">
        <td colSpan={colCount} className="px-4 py-2 text-xs font-semibold text-primary">
          <span dir="auto">{label}</span> <span className="text-muted font-normal tabular ms-1">{count}</span>
        </td>
      </tr>
    )
  }))

// ── Location > Company > Department tree with counts ─────────────────────────
type Tree = Map<number, { n: number; companies: Map<number, { n: number; depts: Map<number, number> }> }>

function StructureTree({ tree, sx, loc, comp, dept, onPick }: {
  tree: Tree; sx: StructureIndex; loc: Pick; comp: Pick; dept: Pick
  onPick: (loc: Pick, comp: Pick, dept: Pick) => void
}) {
  const { t, lang } = useLang()
  const key = (v: number) => (v === 0 ? NONE : v) as Pick
  const row = (active: boolean, depth: number) =>
    `w-full flex items-center justify-between gap-2 h-8 rounded-lg text-[13px] transition-colors ${depth === 1 ? 'ps-5 pe-2' : depth === 2 ? 'ps-8 pe-2' : 'px-2'} ${active ? 'bg-accent/12 text-accent' : 'text-muted hover:text-primary hover:bg-surface-2'}`
  const locs = [...tree.entries()].sort((a, b) => (sx.location.get(a[0])?.name ?? '~').localeCompare(sx.location.get(b[0])?.name ?? '~'))
  if (!locs.length) return null
  return (
    <section>
      <p className="text-[11px] uppercase tracking-wider text-muted font-semibold mb-2">{t('inventory.structure')}</p>
      <div className="space-y-0.5" role="tree">
        {locs.map(([lid, l]) => {
          const lk = key(lid)
          const open = loc === lk
          return (
            <div key={lid} role="treeitem" aria-expanded={open}>
              <button className={row(open && comp === '', 0)} onClick={() => onPick(open && comp === '' ? '' : lk, '', '')}>
                <span className="flex items-center gap-1 truncate">
                  <ChevronDown className={`w-3 h-3 shrink-0 transition-transform ${open ? '' : '-rotate-90 rtl:rotate-90'}`} />
                  <span className="truncate" dir="auto">{lid === 0 ? t('inventory.noLocation') : sx.location.get(lid)?.name}</span>
                </span>
                <span className="text-xs opacity-70 tabular">{l.n}</span>
              </button>
              {open && [...l.companies.entries()].sort((a, b) => b[1].n - a[1].n).map(([cid, c]) => {
                const ck = key(cid)
                const copen = comp === ck
                return (
                  <div key={cid}>
                    <button className={row(copen && dept === '', 1)} onClick={() => onPick(lk, copen && dept === '' ? '' : ck, '')}>
                      <span className="truncate" dir="auto">{cid === 0 ? t('inventory.noCompany') : sx.company.get(cid)?.code}</span>
                      <span className="text-xs opacity-70 tabular">{c.n}</span>
                    </button>
                    {copen && [...c.depts.entries()].sort((a, b) => b[1] - a[1]).map(([did, n]) => {
                      const dk = key(did)
                      return (
                        <button key={did} className={row(dept === dk, 2)} onClick={() => onPick(lk, ck, dept === dk ? '' : dk)}>
                          <span className="truncate" dir="auto">{did === 0 ? t('inventory.noDepartment') : sx.deptLabel(did, lang)}</span>
                          <span className="text-xs opacity-70 tabular">{n}</span>
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </section>
  )
}

// ── Site list in the filter panel (admins can add / rename inline) ───────────
function SiteList({ selected, onSelect, counts, total, isAdmin }: {
  selected: string; onSelect: (s: string) => void; counts: Map<string, number>; total: number; isAdmin: boolean
}) {
  const { t } = useLang()
  const { data: sites = [] } = useSites()
  const { rename, add } = useSiteMutations()
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')

  const saveRename = () => {
    const name = editName.trim()
    const old = sites.find(s => s.id === editingId)
    if (!editingId || !name || !old) return
    if (selected === old.name) onSelect(name)
    rename.mutate({ id: editingId, name })
    setEditingId(null)
  }
  const saveAdd = () => {
    const name = newName.trim()
    if (!name) return
    add.mutate(name)
    setNewName(''); setAdding(false)
  }
  const item = (active: boolean) =>
    `btn-ghost relative w-full flex items-center justify-between gap-2 px-3 h-9 rounded-lg text-sm transition-colors ${active ? '!text-accent hover:!bg-transparent' : 'text-muted hover:text-primary hover:bg-surface-2'}`
  // The selected-site highlight slides between entries
  const pill = (active: boolean) => active && (
    <motion.span layoutId="site-pill" className="absolute inset-0 -z-10 rounded-lg bg-accent/12" transition={{ type: 'spring', stiffness: 480, damping: 38 }} />
  )
  const inline = (value: string, set: (v: string) => void, save: () => void, cancel: () => void, ph?: string) => (
    <div className="flex items-center gap-1 py-0.5">
      <input value={value} onChange={e => set(e.target.value)} placeholder={ph} autoFocus dir="auto"
        onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') cancel() }}
        className="input h-9 flex-1 min-w-0" />
      <button onClick={save} className="icon-btn w-8 h-8 text-accent" aria-label={t('common.save')}><Check className="w-4 h-4" /></button>
      <button onClick={cancel} className="icon-btn w-8 h-8" aria-label={t('common.cancel')}><X className="w-4 h-4" /></button>
    </div>
  )

  return (
    <section>
      <p className="text-[11px] uppercase tracking-wider text-muted font-semibold mb-2">{t('inventory.sites')}</p>
      <div className="space-y-0.5">
        <button onClick={() => onSelect('')} className={`${item(selected === '')} isolate`}>
          {pill(selected === '')}{t('common.all')} <span className="text-xs opacity-60 tabular">{total}</span>
        </button>
        {sites.map(site => editingId === site.id
          ? <div key={site.id}>{inline(editName, setEditName, saveRename, () => setEditingId(null))}</div>
          : (
            <div key={site.id} className="relative group/site">
              <button onClick={() => onSelect(site.name)} className={`${item(selected === site.name)} isolate`}>
                {pill(selected === site.name)}
                <span className="truncate" dir="auto">{site.name}</span>
                <span className={`text-xs opacity-60 tabular ${isAdmin ? 'me-6' : ''}`}>{counts.get(site.name) ?? 0}</span>
              </button>
              {isAdmin && (
                <button onClick={() => { setEditingId(site.id); setEditName(site.name) }}
                  className="absolute end-1.5 top-1/2 -translate-y-1/2 icon-btn w-6 h-6 opacity-0 group-hover/site:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"
                  aria-label={t('inventory.renameSite')} title={t('inventory.renameSite')}>
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        {isAdmin && (adding
          ? inline(newName, setNewName, saveAdd, () => setAdding(false), t('inventory.siteName'))
          : (
            <button onClick={() => { setAdding(true); setNewName('') }} className={`${item(false)} justify-start hover:text-accent`}>
              <Plus className="w-3.5 h-3.5" /> {t('inventory.addSite')}
            </button>
          ))}
      </div>
    </section>
  )
}

export default function Inventory() {
  const { can } = useAuth()
  const canManageSites = can('structure.manage')
  const { t, lang } = useLang()
  const sx = useStructureIndex()
  const { data: issueSummary } = useDataIssueSummary(can('inventory.data_issues'))
  const qc = useQueryClient()
  const { data: devices = [], isLoading } = useDevices()
  const { data: options = { sites: [], locations: [], brands: [], os: [] } } = useOptions()
  const { data: siteObjects = [] } = useSites()
  const loading = useSkeleton(isLoading)

  const [page, setPage] = useState<'records' | 'issues' | 'import'>('records')
  const [zoom, setZoom] = useState(100)
  const [selectedSite, setSelectedSite] = useState('')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 200)
  const [treeLoc, setTreeLoc] = useState<Pick>('')
  const [treeComp, setTreeComp] = useState<Pick>('')
  const [treeDept, setTreeDept] = useState<Pick>('')
  const [groupBy, setGroupBy] = useState<GroupBy>('')
  const [filterBrand, setFilterBrand] = useState('')
  const [filterOS, setFilterOS] = useState('')
  const [filterType, setFilterType] = useState<DType>('')
  const [sortBy, setSortBy] = useState<SortBy>('location')
  const [filtersOpen, setFiltersOpen] = useState(false)

  const [editing, setEditing] = useState<Device | null>(null)
  const [clearing, setClearing] = useState<Device | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [viewingDocs, setViewingDocs] = useState<Device | null>(null)
  const [keyDevice, setKeyDevice] = useState<Device | null>(null)

  const tableScrollRef = useRef<HTMLDivElement>(null)

  // Ctrl+Scroll over the table adjusts zoom without touching browser zoom
  useEffect(() => {
    const el = tableScrollRef.current
    if (!el) return
    const handler = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      setZoom(z => Math.min(150, Math.max(60, z + (e.deltaY < 0 ? 10 : -10))))
    }
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [page])

  const siteNames = useMemo(() => siteObjects.map(s => s.name), [siteObjects])
  const siteCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const d of devices) if (d.site) m.set(d.site, (m.get(d.site) ?? 0) + 1)
    return m
  }, [devices])

  const pickTree = (l: Pick, c: Pick, d: Pick) => { setTreeLoc(l); setTreeComp(c); setTreeDept(d) }
  const selectSite = (site: string) => { setSelectedSite(site); pickTree('', '', '') }

  // Structure ids per device (0 = not set), so filters, counts and grouping agree
  const org = useMemo(() => {
    const m = new Map<number, { loc: number; comp: number; dept: number }>()
    for (const d of devices) m.set(d.id, {
      loc: sx.deviceLocation(d) ?? 0, comp: d.assigned_user?.company_id ?? 0, dept: d.assigned_user?.department_id ?? 0,
    })
    return m
  }, [devices, sx])

  // Everything except the structure tree: the tree's counts are computed on this
  const base = useMemo(() => {
    const s = debouncedSearch.trim().toLowerCase()
    const os = filterOS.toLowerCase()
    return devices.filter(d => {
      if (selectedSite && d.site !== selectedSite) return false
      if (s) {
        const o = org.get(d.id)!
        const hay = [
          d.assigned_user?.name, d.device_name, d.brand, d.model, d.serial_number, d.location,
          d.lp_os, d.pc_os, d.ext_num, d.employee_num, d.ip_address, d.assigned_user?.employee_no,
          sx.company.get(o.comp)?.code, sx.company.get(o.comp)?.name, sx.department.get(o.dept)?.name,
          sx.department.get(o.dept)?.name_ar, sx.location.get(o.loc)?.name,
        ]
        if (!hay.some(v => v?.toLowerCase().includes(s))) return false
      }
      if (filterBrand && d.brand !== filterBrand) return false
      if (os && d.lp_os?.toLowerCase() !== os && d.pc_os?.toLowerCase() !== os) return false
      if (filterType === 'laptop' && !d.has_laptop) return false
      if (filterType === 'pc' && !d.has_pc) return false
      if (filterType === 'both' && !(d.has_laptop && d.has_pc)) return false
      return true
    })
  }, [devices, org, sx, selectedSite, debouncedSearch, filterBrand, filterOS, filterType])

  const tree = useMemo<Tree>(() => {
    const out: Tree = new Map()
    for (const d of base) {
      const o = org.get(d.id)!
      const l = out.get(o.loc) ?? { n: 0, companies: new Map() }
      l.n++
      const c = l.companies.get(o.comp) ?? { n: 0, depts: new Map() }
      c.n++
      c.depts.set(o.dept, (c.depts.get(o.dept) ?? 0) + 1)
      l.companies.set(o.comp, c)
      out.set(o.loc, l)
    }
    return out
  }, [base, org])

  const filtered = useMemo(() => {
    const id = (p: Pick) => (p === NONE ? 0 : p)
    const result = base.filter(d => {
      const o = org.get(d.id)!
      if (treeLoc !== '' && o.loc !== id(treeLoc)) return false
      if (treeComp !== '' && o.comp !== id(treeComp)) return false
      if (treeDept !== '' && o.dept !== id(treeDept)) return false
      return true
    })
    const name = (d: Device) => d.assigned_user?.name ?? ''
    switch (sortBy) {
      case 'location':  result.sort((a, b) => (locationRank(a.location) - locationRank(b.location)) || name(a).localeCompare(name(b))); break
      case 'name_asc':  result.sort((a, b) => name(a).localeCompare(name(b))); break
      case 'name_desc': result.sort((a, b) => name(b).localeCompare(name(a))); break
      case 'date_new':  result.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')); break
      case 'date_old':  result.sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? '')); break
    }
    return result
  }, [base, org, treeLoc, treeComp, treeDept, sortBy])

  // Optional grouping: header lines (negative ids) followed by their devices
  const lines = useMemo<Line[]>(() => {
    if (!groupBy) return filtered.map(d => ({ id: d.id, d }))
    const label = (d: Device): string => {
      const o = org.get(d.id)!
      switch (groupBy) {
        case 'site': return d.site ?? t('inventory.noSite')
        case 'location': return sx.locationLabel(o.loc) ?? d.location ?? t('inventory.noLocation')
        case 'company': return sx.company.get(o.comp)?.code ?? t('inventory.noCompany')
        default: return sx.deptLabel(o.dept, lang) ?? t('inventory.noDepartment')
      }
    }
    const groups = new Map<string, Device[]>()
    for (const d of filtered) {
      const k = label(d)
      groups.set(k, [...(groups.get(k) ?? []), d])
    }
    const out: Line[] = []
    ;[...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])).forEach(([k, ds]) => {
      let h = 0
      for (const ch of groupBy + k) h = (h * 31 + ch.charCodeAt(0)) | 0
      out.push({ id: -1 - Math.abs(h), group: { label: k, count: ds.length } })
      ds.forEach(d => out.push({ id: d.id, d }))
    })
    return out
  }, [filtered, groupBy, org, sx, lang, t])

  const scale = zoom / 100
  // Filter/sort change: non-matching rows fade out, then matching rows slide up into place
  const { shown, leaving } = useListTransition(lines, {
    filterKey: [selectedSite, debouncedSearch, treeLoc, treeComp, treeDept, filterBrand, filterOS, filterType, sortBy, groupBy].join('|'),
    paused: loading, scrollRef: tableScrollRef, scale,
  })

  // Only the rows in (and just around) the viewport are in the DOM
  const virtualizer = useVirtualizer({
    count: shown.length,
    getScrollElement: () => tableScrollRef.current,
    estimateSize: () => ROW_HEIGHT * scale,
    overscan: 10,
  })
  useEffect(() => { virtualizer.measure() }, [zoom, virtualizer])
  const vItems = virtualizer.getVirtualItems()
  // Spacer rows live inside the zoomed table, so convert scroll-space px back to CSS px
  const padTop = (vItems[0]?.start ?? 0) / scale
  const padBottom = (virtualizer.getTotalSize() - (vItems[vItems.length - 1]?.end ?? 0)) / scale

  const anyFilter = search || treeLoc !== '' || filterBrand || filterOS || filterType
  const activeFilterCount = [selectedSite, treeLoc !== '', filterBrand, filterOS, filterType, sortBy !== 'location', groupBy].filter(Boolean).length
  const clearAll = () => { setSearch(''); setFilterBrand(''); setFilterOS(''); setFilterType(''); selectSite(''); setSortBy('location'); setGroupBy('') }

  const showSiteCol = !selectedSite && siteObjects.length > 1
  const colCount = showSiteCol ? 18 : 17
  const issueCount = issueSummary?.total ?? 0
  const th = 'sticky top-0 z-20 bg-surface-2 border-b border-border th'

  const typeLabels: Record<DType, string> = { '': t('common.all'), laptop: t('inventory.laptop'), pc: t('inventory.pc'), both: t('inventory.both') }

  return (
    <Layout title={t('inventory.title')} subtitle={t('inventory.subtitle')}>
      <div className="flex-1 min-h-0 flex flex-col">
        <Tabs className="shrink-0" value={page} onChange={setPage} items={[
          { key: 'records', label: t('inventory.records'), icon: <Table2 className="w-3.5 h-3.5" /> },
          ...(can('inventory.data_issues') ? [{ key: 'issues' as const, label: t('issues.tab'), icon: <AlertTriangle className="w-3.5 h-3.5" />, badge: issueCount || undefined }] : []),
          ...(can('inventory.import') ? [{ key: 'import' as const, label: t('inventory.import'), icon: <Upload className="w-3.5 h-3.5" /> }] : []),
        ]} />

        {page === 'issues' && (
          <motion.div key="issues" variants={viewVariants} initial="enter" animate="center" className="flex-1 min-h-0 overflow-auto pt-5">
            <Suspense fallback={<Skeleton className="h-48 rounded-2xl" />}><DataIssues /></Suspense>
          </motion.div>
        )}

        {page === 'import' && (
          <motion.div key="import" variants={viewVariants} initial="enter" animate="center" className="flex-1 min-h-0 overflow-auto pt-5">
            <Suspense fallback={<Skeleton className="h-48 rounded-2xl" />}>
              <ImportCenter onImported={() => [qk.devices, qk.options, qk.sites, qk.stats, qk.users, ['structure'], ['data-issues']].forEach(k => qc.invalidateQueries({ queryKey: k }))} />
            </Suspense>
          </motion.div>
        )}

        {page === 'records' && (
          <motion.div key="records" variants={viewVariants} initial="enter" animate="center" className="flex flex-col flex-1 min-h-0 pt-4">
            {/* Toolbar */}
            <div className="flex items-center gap-2 mb-3 shrink-0">
              <button onClick={() => setFiltersOpen(o => !o)} aria-expanded={filtersOpen} aria-controls="inventory-filters"
                className={`btn shrink-0 border ${filtersOpen ? 'bg-accent/12 text-accent border-accent/30' : 'bg-surface-2 text-muted border-border hover:text-primary hover:border-border-2'}`}>
                {filtersOpen ? <ChevronLeft className="w-4 h-4 rtl:-scale-x-100" /> : <SlidersHorizontal className="w-4 h-4" />}
                <span className="hidden sm:inline">{t('inventory.filters')}</span>
                {activeFilterCount > 0 && <CountBadge n={activeFilterCount} />}
              </button>

              <div className="relative flex-1 min-w-0 sm:flex-none sm:w-72">
                <Search className="w-4 h-4 text-muted absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input value={search} onChange={e => setSearch(e.target.value)} type="search"
                  placeholder={t('inventory.searchPlaceholder')} aria-label={t('inventory.search')}
                  className="input ps-9" dir="auto" />
              </div>

              {selectedSite && (
                <button onClick={() => selectSite('')} className="hidden md:flex badge-category h-7 px-3 shrink-0" title={t('inventory.showAllSites')}>
                  <span dir="auto">{selectedSite}</span> <X className="w-3 h-3" />
                </button>
              )}

              <div className="ms-auto flex items-center gap-3 shrink-0">
                <span className="hidden sm:inline text-muted text-xs tabular"><CountLabel template={t('inventory.recordCount')} value={filtered.length} /></span>
                <button onClick={() => setShowAdd(true)} className="btn-primary px-3 sm:px-4">
                  <Plus className="w-4 h-4" /> <span className="hidden sm:inline">{t('common.add')}</span>
                </button>
              </div>
            </div>

            {/* Filter panel + table */}
            <div className="relative flex flex-1 min-h-[420px] gap-3">
              {filtersOpen && (
                <div className="absolute inset-0 z-[35] bg-black/40 rounded-2xl sm:hidden" onClick={() => setFiltersOpen(false)} />
              )}
              <aside id="inventory-filters" aria-hidden={!filtersOpen}
                className={`absolute inset-y-0 start-0 z-40 w-72 max-w-[85%] sm:static sm:z-auto sm:max-w-none shrink-0
                  transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] overflow-hidden
                  ${filtersOpen
                    ? 'translate-x-0 opacity-100 sm:w-64'
                    : '-translate-x-[110%] rtl:translate-x-[110%] opacity-0 pointer-events-none sm:translate-x-0 sm:rtl:translate-x-0 sm:w-0 sm:-me-3'}`}>
                <div className="card h-full w-72 max-w-full sm:w-64 overflow-y-auto p-4 space-y-6">
                  {(siteObjects.length > 0 || canManageSites) && (
                    <SiteList selected={selectedSite} onSelect={selectSite} counts={siteCounts} total={devices.length} isAdmin={canManageSites} />
                  )}

                  <StructureTree tree={tree} sx={sx} loc={treeLoc} comp={treeComp} dept={treeDept} onPick={pickTree} />

                  <section className="space-y-2">
                    <p className="text-[11px] uppercase tracking-wider text-muted font-semibold">{t('inventory.filterBy')}</p>
                    <FilterSelect value={filterBrand} onChange={setFilterBrand} options={options.brands} placeholder={t('device.brand')} />
                    <FilterSelect value={filterOS} onChange={setFilterOS} options={options.os} placeholder={t('inventory.os')} />
                  </section>

                  <section>
                    <p className="text-[11px] uppercase tracking-wider text-muted font-semibold mb-2">{t('inventory.deviceType')}</p>
                    <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label={t('inventory.deviceType')}>
                      {(['', 'laptop', 'pc', 'both'] as DType[]).map(v => (
                        <button key={v} onClick={() => setFilterType(v)} role="radio" aria-checked={filterType === v}
                          className={`relative isolate h-8 rounded-lg text-xs font-medium transition-colors bg-surface-2 ${filterType === v ? 'text-white' : 'text-muted hover:text-primary'}`}>
                          {filterType === v && (
                            <motion.span layoutId="type-pill" className="absolute inset-0 -z-10 rounded-lg bg-accent" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />
                          )}
                          {typeLabels[v]}
                        </button>
                      ))}
                    </div>
                  </section>

                  <section>
                    <p className="text-[11px] uppercase tracking-wider text-muted font-semibold mb-2">{t('inventory.sort')}</p>
                    <Select value={sortBy} onChange={e => setSortBy(e.target.value as SortBy)} className="text-muted" aria-label={t('inventory.sort')}>
                      <option value="location">{t('inventory.sortDept')}</option>
                      <option value="name_asc">{t('inventory.sortNameAsc')}</option>
                      <option value="name_desc">{t('inventory.sortNameDesc')}</option>
                      <option value="date_new">{t('inventory.sortNewest')}</option>
                      <option value="date_old">{t('inventory.sortOldest')}</option>
                    </Select>
                  </section>

                  <section>
                    <p className="text-[11px] uppercase tracking-wider text-muted font-semibold mb-2">{t('inventory.groupBy')}</p>
                    <Select value={groupBy} onChange={e => setGroupBy(e.target.value as GroupBy)} className={groupBy ? 'text-accent border-accent/30' : 'text-muted'} aria-label={t('inventory.groupBy')}>
                      <option value="">{t('inventory.groupNone')}</option>
                      <option value="site">{t('device.site')}</option>
                      <option value="location">{t('inventory.location')}</option>
                      <option value="company">{t('inventory.company')}</option>
                      <option value="department">{t('inventory.department')}</option>
                    </Select>
                  </section>

                  <section>
                    <p className="text-[11px] uppercase tracking-wider text-muted font-semibold mb-2">{t('inventory.zoom')}</p>
                    <div className="flex items-center justify-between bg-surface-2 border border-border rounded-xl p-1">
                      <button onClick={() => setZoom(z => Math.max(60, z - 10))} className="icon-btn w-8 h-8" aria-label={t('inventory.zoomOut')}><ZoomOut className="w-3.5 h-3.5" /></button>
                      <span className="text-xs text-muted tabular" dir="ltr">{zoom}%</span>
                      <button onClick={() => setZoom(z => Math.min(150, z + 10))} className="icon-btn w-8 h-8" aria-label={t('inventory.zoomIn')}><ZoomIn className="w-3.5 h-3.5" /></button>
                    </div>
                  </section>

                  {(anyFilter || selectedSite || sortBy !== 'location') && (
                    <button onClick={clearAll} className="btn-secondary btn-sm w-full"><X className="w-3 h-3" /> {t('inventory.clearAll')}</button>
                  )}
                </div>
              </aside>

              {/* Table */}
              <div className="card flex-1 min-w-0 flex flex-col overflow-hidden">
                <div ref={tableScrollRef} className="relative overflow-auto flex-1 min-h-0">
                  {loading && <ScanBeam />}
                  <table className="w-full text-sm whitespace-nowrap" style={{ zoom: scale }}>
                    <thead>
                      <tr>
                        <th className={`${th} px-3`}>{t('inventory.type')}</th>
                        <th className={`${th} sticky start-0 z-30`}>{t('inventory.name')}</th>
                        {showSiteCol && <th className={th}>{t('device.site')}</th>}
                        <th className={th}>{t('inventory.location')}</th>
                        <th className={th}>{t('inventory.companyDept')}</th>
                        <th className={th}>{t('field.employee_num')}</th>
                        <th className={th}>{t('field.ext_num')}</th>
                        <th className={th}>{t('field.ip_address')}</th>
                        <th className={th}>{t('inventory.brandModel')}</th>
                        <th className={th}>{t('device.computerName')}</th>
                        <th className={th}>{t('device.serial')}</th>
                        <th className={`${th} !text-center px-3`}>{t('inventory.lp')}</th>
                        <th className={th}>{t('inventory.lpOs')}</th>
                        <th className={`${th} !text-center px-3`}>{t('inventory.pc')}</th>
                        <th className={th}>{t('inventory.pcOs')}</th>
                        <th className={`${th} !text-center px-3`}>{t('device.screens')}</th>
                        <th className={th}><span className="sr-only">{t('common.actions')}</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <InventoryRowsSkeleton cols={colCount} />
                      ) : shown.length === 0 ? (
                        <tr><td colSpan={colCount} className="text-center py-16">
                          <ServerCrash className="w-8 h-8 text-muted mx-auto mb-2" />
                          <p className="text-muted text-sm">{anyFilter ? t('inventory.noMatch') : t('inventory.noDevices')}</p>
                        </td></tr>
                      ) : (
                        <>
                          {padTop > 0 && <tr aria-hidden><td colSpan={colCount} style={{ height: padTop, padding: 0 }} /></tr>}
                          {vItems.map(vi => {
                            const line = shown[vi.index]
                            return line.group ? (
                              <GroupRow key={line.id} ref={virtualizer.measureElement} index={vi.index} id={line.id}
                                label={line.group.label} count={line.group.count} colCount={colCount} />
                            ) : (
                              <DeviceRow key={line.id} ref={virtualizer.measureElement} index={vi.index}
                                d={line.d!} showSiteCol={showSiteCol} canSetPassword={can('users.set_password')} sx={sx}
                                leaving={!!leaving?.has(line.id)}
                                onEdit={setEditing} onClear={setClearing} onDocs={setViewingDocs} onKey={setKeyDevice} />
                            )
                          })}
                          {padBottom > 0 && <tr aria-hidden><td colSpan={colCount} style={{ height: padBottom, padding: 0 }} /></tr>}
                        </>
                      )}
                    </tbody>
                  </table>
                </div>
                <p className="text-muted text-xs px-4 py-2.5 border-t border-border tabular">
                  <CountLabel template={t('inventory.recordCount')} value={filtered.length} />
                  {selectedSite && <> · <span dir="auto">{selectedSite}</span></>}
                </p>
              </div>
            </div>
          </motion.div>
        )}

        <Suspense fallback={null}>
          {showAdd && <AddDeviceModal onClose={() => setShowAdd(false)} sites={siteNames} />}
          {editing && <EditDeviceModal device={editing} onClose={() => setEditing(null)} canDelete sites={siteNames} />}
          {clearing && <ClearDeviceModal deviceId={clearing.id} employeeName={clearing.assigned_user?.name ?? t('common.unknown')} onClose={() => setClearing(null)} />}
          {keyDevice?.assigned_user && (
            <SetPasswordModal userId={keyDevice.assigned_user.id} userName={keyDevice.assigned_user.name} onClose={() => setKeyDevice(null)} />
          )}
        </Suspense>
        {viewingDocs && (
          <Modal title={t('inventory.documents')} subtitle={<span dir="auto">{viewingDocs.assigned_user?.name ?? t('common.unknown')}</span>}
            icon={<FileImage className="w-5 h-5" />} onClose={() => setViewingDocs(null)}>
            <Attachments kind="device" ownerId={viewingDocs.id} canUpload={false} title={t('inventory.documents')} />
          </Modal>
        )}
      </div>
    </Layout>
  )
}
