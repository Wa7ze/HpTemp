import { useState, useEffect, useMemo, useRef, memo, forwardRef, lazy, Suspense } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useQueryClient } from '@tanstack/react-query'
import Layout from '../components/Layout'
import {
  Search, Plus, Pencil, Trash2, Laptop, Monitor, ServerCrash, X, Check,
  ZoomIn, ZoomOut, Upload, Table2, FileImage, KeyRound, SlidersHorizontal, ChevronLeft,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLang } from '../i18n'
import { roleBadge, roleLabel } from '../lib/labels'
import { qk, useDevices, useOptions, useSites, useSiteMutations } from '../lib/queries'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { Select } from '../components/ui/form'
import { Tabs, CountBadge } from '../components/ui/misc'
import { AnimatePresence, motion, type Variants } from 'framer-motion'
import { Skeleton, InventoryRowsSkeleton, ScanBeam } from '../components/ui/Skeleton'
import { CountLabel } from '../components/ui/Count'
import { useSkeleton, EASE, fromStart, viewVariants, dur, layoutTransition } from '../lib/motion'
import Modal from '../components/ui/Modal'
import { Attachments } from '../components/ui/Files'
import type { Device } from '../lib/types'

const EditDeviceModal  = lazy(() => import('../components/EditDeviceModal'))
const AddDeviceModal   = lazy(() => import('../components/AddDeviceModal'))
const ClearDeviceModal = lazy(() => import('../components/ClearDeviceModal'))
const SetPasswordModal = lazy(() => import('../components/SetPasswordModal'))
const UploadZone       = lazy(() => import('../components/UploadZone'))

type DType = '' | 'laptop' | 'pc' | 'both'
type SortBy = 'location' | 'name_asc' | 'name_desc' | 'date_new' | 'date_old'

// Default department sort order — applied whenever sortBy === 'location'
const LOCATION_ORDER = ['showroom', 'ho-1st', 'ho-2nd', 'ho-6th', 'ho-7th', 'admin', 'apl', 'h-vac', 'wh', 'ryd-sc']
function locationRank(loc: string | null): number {
  if (!loc) return LOCATION_ORDER.length + 1
  const idx = LOCATION_ORDER.indexOf(loc.toLowerCase())
  return idx === -1 ? LOCATION_ORDER.length : idx
}

const ROW_HEIGHT = 57
const FILTER_ANIM_MS = 900

// Rows only animate right after the filters/sort change (or the first reveal), never while scrolling
const deviceRowVariants: Variants = {
  hidden: () => ({ opacity: 0, x: fromStart(20) }),
  show: (i: number) => ({ opacity: 1, x: 0, transition: { duration: dur(0.34), ease: EASE, delay: Math.min(i, 18) * dur(0.022) } }),
  exit: (animating: boolean) => animating
    ? { opacity: 0, scale: 0.98, transition: { duration: dur(0.16) } }
    : { opacity: 1, transition: { duration: 0 } },
}

/** True for a moment after `key` changes (and right after mount), so lists animate only when filtered. */
function useChangeWindow(key: string, ms: number) {
  const prev = useRef<string | null>(null)
  const until = useRef(0)
  const [, rerender] = useState(0)
  if (key !== prev.current) { prev.current = key; until.current = performance.now() + ms }
  const active = performance.now() < until.current
  useEffect(() => {
    if (!active) return
    const id = setTimeout(() => rerender(n => n + 1), until.current - performance.now() + 20)
    return () => clearTimeout(id)
  })
  return active
}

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
  d: Device; index: number; showSiteCol: boolean; isAdmin: boolean; animating: boolean; order: number
  onEdit: (d: Device) => void; onClear: (d: Device) => void; onDocs: (d: Device) => void; onKey: (d: Device) => void
}>(function DeviceRow({ d, index, showSiteCol, isAdmin, animating, order, onEdit, onClear, onDocs, onKey }, ref) {
  const { t, lang } = useLang()
  const role = d.assigned_user?.role
  return (
    <motion.tr ref={ref} data-index={index} className="border-b border-border/40 hover:bg-surface-2/60 transition-colors group"
      layout={animating ? 'position' : false} transition={layoutTransition}
      variants={deviceRowVariants} custom={order} initial={animating ? 'hidden' : false} animate="show" exit="exit">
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
      {cell(d.location)}
      {cell(d.employee_num, true)}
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
            {isAdmin && d.assigned_user && (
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
    </motion.tr>
  )
}))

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
  const { isAdmin } = useAuth()
  const { t } = useLang()
  const qc = useQueryClient()
  const { data: devices = [], isLoading } = useDevices()
  const { data: options = { sites: [], locations: [], brands: [], os: [] } } = useOptions()
  const { data: siteObjects = [] } = useSites()
  const loading = useSkeleton(isLoading)

  const [page, setPage] = useState<'records' | 'import'>('records')
  const [zoom, setZoom] = useState(100)
  const [selectedSite, setSelectedSite] = useState('')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 200)
  const [filterLocation, setFilterLocation] = useState('')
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

  const selectSite = (site: string) => { setSelectedSite(site); setFilterLocation('') }

  const locationOptions = useMemo(() => {
    if (!selectedSite) return options.locations
    return [...new Set(devices.filter(d => d.site === selectedSite).map(d => d.location).filter(Boolean) as string[])].sort()
  }, [selectedSite, devices, options.locations])

  const filtered = useMemo(() => {
    const s = debouncedSearch.trim().toLowerCase()
    const os = filterOS.toLowerCase()
    const result = devices.filter(d => {
      if (selectedSite && d.site !== selectedSite) return false
      if (s && ![
        d.assigned_user?.name, d.device_name, d.brand, d.model, d.serial_number, d.location,
        d.lp_os, d.pc_os, d.ext_num, d.employee_num, d.ip_address,
      ].some(v => v?.toLowerCase().includes(s))) return false
      if (filterLocation && d.location !== filterLocation) return false
      if (filterBrand && d.brand !== filterBrand) return false
      if (os && d.lp_os?.toLowerCase() !== os && d.pc_os?.toLowerCase() !== os) return false
      if (filterType === 'laptop' && !d.has_laptop) return false
      if (filterType === 'pc' && !d.has_pc) return false
      if (filterType === 'both' && !(d.has_laptop && d.has_pc)) return false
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
  }, [devices, selectedSite, debouncedSearch, filterLocation, filterBrand, filterOS, filterType, sortBy])

  // Rows glide to their new places for a moment after any filter/sort change (and on first reveal)
  const animating = useChangeWindow(
    [loading, selectedSite, debouncedSearch, filterLocation, filterBrand, filterOS, filterType, sortBy].join('|'), FILTER_ANIM_MS)

  // Only the rows in (and just around) the viewport are in the DOM
  const scale = zoom / 100
  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => tableScrollRef.current,
    estimateSize: () => ROW_HEIGHT * scale,
    overscan: 10,
  })
  useEffect(() => { virtualizer.measure() }, [zoom, virtualizer])
  const vItems = virtualizer.getVirtualItems()
  // Spacer rows live inside the zoomed table, so convert scroll-space px back to CSS px
  const padTop = (vItems[0]?.start ?? 0) / scale
  const padBottom = (virtualizer.getTotalSize() - (vItems[vItems.length - 1]?.end ?? 0)) / scale

  const anyFilter = search || filterLocation || filterBrand || filterOS || filterType
  const activeFilterCount = [selectedSite, filterLocation, filterBrand, filterOS, filterType, sortBy !== 'location'].filter(Boolean).length
  const clearAll = () => { setSearch(''); setFilterLocation(''); setFilterBrand(''); setFilterOS(''); setFilterType(''); selectSite(''); setSortBy('location') }

  const showSiteCol = !selectedSite && siteObjects.length > 1
  const colCount = showSiteCol ? 17 : 16
  const th = 'sticky top-0 z-20 bg-surface-2 border-b border-border th'

  const typeLabels: Record<DType, string> = { '': t('common.all'), laptop: t('inventory.laptop'), pc: t('inventory.pc'), both: t('inventory.both') }

  return (
    <Layout title={t('inventory.title')} subtitle={t('inventory.subtitle')}>
      <div className="flex-1 min-h-0 flex flex-col">
        <Tabs className="shrink-0" value={page} onChange={setPage} items={[
          { key: 'records', label: t('inventory.records'), icon: <Table2 className="w-3.5 h-3.5" /> },
          { key: 'import', label: t('inventory.import'), icon: <Upload className="w-3.5 h-3.5" /> },
        ]} />

        {page === 'import' && (
          <motion.div key="import" variants={viewVariants} initial="enter" animate="center" className="flex-1 overflow-auto pt-6">
            <div className="max-w-xl space-y-4">
              <div>
                <h2 className="font-semibold text-primary">{t('import.title')}</h2>
                <p className="text-muted text-sm mt-1">{t('import.subtitle')}</p>
              </div>
              <Suspense fallback={<Skeleton className="h-48 rounded-2xl" />}>
                <UploadZone onSuccess={() => [qk.devices, qk.options, qk.sites, qk.stats, qk.users].forEach(k => qc.invalidateQueries({ queryKey: k }))} />
              </Suspense>
            </div>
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
                  {(siteObjects.length > 0 || isAdmin) && (
                    <SiteList selected={selectedSite} onSelect={selectSite} counts={siteCounts} total={devices.length} isAdmin={isAdmin} />
                  )}

                  <section className="space-y-2">
                    <p className="text-[11px] uppercase tracking-wider text-muted font-semibold">{t('inventory.filterBy')}</p>
                    <FilterSelect value={filterLocation} onChange={setFilterLocation} options={locationOptions} placeholder={t('inventory.department')} />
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
                <motion.div ref={tableScrollRef} layoutScroll className="relative overflow-auto flex-1 min-h-0">
                  {loading && <ScanBeam />}
                  <table className="w-full text-sm whitespace-nowrap" style={{ zoom: scale }}>
                    <thead>
                      <tr>
                        <th className={`${th} px-3`}>{t('inventory.type')}</th>
                        <th className={`${th} sticky start-0 z-30`}>{t('inventory.name')}</th>
                        {showSiteCol && <th className={th}>{t('device.site')}</th>}
                        <th className={th}>{t('inventory.deptShort')}</th>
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
                      ) : filtered.length === 0 ? (
                        <tr><td colSpan={colCount} className="text-center py-16">
                          <ServerCrash className="w-8 h-8 text-muted mx-auto mb-2" />
                          <p className="text-muted text-sm">{anyFilter ? t('inventory.noMatch') : t('inventory.noDevices')}</p>
                        </td></tr>
                      ) : (
                        <>
                          {padTop > 0 && <tr aria-hidden><td colSpan={colCount} style={{ height: padTop, padding: 0 }} /></tr>}
                          <AnimatePresence initial={false} custom={animating}>
                            {vItems.map(vi => (
                              <DeviceRow key={filtered[vi.index].id} ref={virtualizer.measureElement} index={vi.index}
                                d={filtered[vi.index]} showSiteCol={showSiteCol} isAdmin={isAdmin}
                                animating={animating && zoom === 100} order={vi.index - (vItems[0]?.index ?? 0)}
                                onEdit={setEditing} onClear={setClearing} onDocs={setViewingDocs} onKey={setKeyDevice} />
                            ))}
                          </AnimatePresence>
                          {padBottom > 0 && <tr aria-hidden><td colSpan={colCount} style={{ height: padBottom, padding: 0 }} /></tr>}
                        </>
                      )}
                    </tbody>
                  </table>
                </motion.div>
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
