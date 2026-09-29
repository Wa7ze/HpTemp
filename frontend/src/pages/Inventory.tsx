import { useState, useEffect, useMemo, useRef } from 'react'
import Layout from '../components/Layout'
import EditDeviceModal from '../components/EditDeviceModal'
import AddDeviceModal from '../components/AddDeviceModal'
import ClearDeviceModal from '../components/ClearDeviceModal'
import UploadZone from '../components/UploadZone'
import {
  Search, Plus, Pencil, Trash2, Laptop, Monitor, ServerCrash, X,
  ChevronDown, ZoomIn, ZoomOut, Upload, Table2, FileImage, KeyRound, Loader2, Eye, EyeOff,
  SlidersHorizontal, ChevronLeft,
} from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../contexts/AuthContext'

interface Device {
  id: number
  site: string | null
  location: string | null
  device_name: string | null
  brand: string | null
  model: string | null
  serial_number: string | null
  has_laptop: boolean
  has_pc: boolean
  lp_os: string | null
  pc_os: string | null
  screen_count: number
  ext_num: string | null
  employee_num: string | null
  ip_address: string | null
  cleared: boolean
  created_at: string | null
  photo_count: number
  assigned_user: { id: number; name: string; email: string; role?: string; location: string | null } | null
}

const ROLE_BADGE: Record<string, string> = {
  'Admin':      'bg-violet-500/15 text-violet-400 border border-violet-500/25',
  'IT Support': 'bg-blue-500/15 text-blue-400 border border-blue-500/25',
  'Network':    'bg-cyan-500/15 text-cyan-400 border border-cyan-500/25',
  'Odoo':       'bg-amber-500/15 text-amber-400 border border-amber-500/25',
  'ERP':        'bg-yellow-500/15 text-yellow-400 border border-yellow-500/25',
  'Employee':   'bg-surface-2 text-muted border border-border',
}
const roleBadge = (role?: string) => ROLE_BADGE[role ?? ''] ?? 'bg-surface-2 text-muted border border-border'

interface Options { sites: string[]; locations: string[]; brands: string[]; os: string[] }

type DType = '' | 'laptop' | 'pc' | 'both'
type SortBy = 'location' | 'name_asc' | 'name_desc' | 'date_new' | 'date_old'

// Default department sort order — applied whenever sortBy === 'location'
const LOCATION_ORDER = [
  'showroom', 'ho-1st', 'ho-2nd', 'ho-6th', 'ho-7th',
  'admin', 'apl', 'h-vac', 'wh', 'ryd-sc',
]

function locationRank(loc: string | null): number {
  if (!loc) return LOCATION_ORDER.length + 1
  const idx = LOCATION_ORDER.indexOf(loc.toLowerCase())
  return idx === -1 ? LOCATION_ORDER.length : idx
}

export default function Inventory() {
  const { isAdmin, user } = useAuth()
  const canEditInventory = isAdmin || user?.role === 'IT Support' || user?.role === 'Network'
  const [page, setPage] = useState<'records' | 'import'>('records')
  const [devices, setDevices] = useState<Device[]>([])
  const [options, setOptions] = useState<Options>({ sites: [], locations: [], brands: [], os: [] })
  const [loading, setLoading] = useState(true)
  const [zoom, setZoom] = useState(100)
  const [uploadKey, setUploadKey] = useState(0)

  const [selectedSite, setSelectedSite] = useState('')
  const [search, setSearch] = useState('')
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

  const [siteObjects, setSiteObjects] = useState<{ id: number; name: string }[]>([])
  const [editingSiteId, setEditingSiteId] = useState<number | null>(null)
  const [editingSiteName, setEditingSiteName] = useState('')
  const [addingSite, setAddingSite] = useState(false)
  const [newSiteName, setNewSiteName] = useState('')
  const [siteSaving, setSiteSaving] = useState(false)

  // Ctrl+Scroll over the table adjusts zoom without touching browser zoom
  useEffect(() => {
    const el = tableScrollRef.current
    if (!el) return
    const handler = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      e.stopPropagation()
      setZoom(z => Math.min(150, Math.max(60, z + (e.deltaY < 0 ? 10 : -10))))
    }
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [])

  const loadDevices = () => {
    setLoading(true)
    api.get<Device[]>('/devices').then(({ data }) => setDevices(data)).finally(() => setLoading(false))
  }
  const loadOptions = () =>
    api.get<Options>('/devices/options').then(({ data }) => setOptions(data))
  const loadSites = () =>
    api.get<{ id: number; name: string }[]>('/sites').then(({ data }) => setSiteObjects(data))

  useEffect(() => { loadDevices(); loadOptions(); loadSites() }, [])

  const siteTabs = useMemo(() => siteObjects.map(s => s.name), [siteObjects])

  const handleSiteChange = (site: string) => {
    setSelectedSite(site)
    setFilterLocation('')
  }

  const handleRenameSite = async () => {
    if (!editingSiteId || !editingSiteName.trim()) return
    setSiteSaving(true)
    const trimmed = editingSiteName.trim()
    try {
      await api.patch(`/sites/${editingSiteId}`, { name: trimmed })
      const oldSite = siteObjects.find(s => s.id === editingSiteId)
      if (oldSite && selectedSite === oldSite.name) setSelectedSite(trimmed)
      setEditingSiteId(null)
      await loadSites()
      loadDevices(); loadOptions()
    } catch { } finally { setSiteSaving(false) }
  }

  const handleAddSite = async () => {
    const name = newSiteName.trim()
    if (!name) return
    setSiteSaving(true)
    try {
      await api.post('/sites', { name })
      setNewSiteName(''); setAddingSite(false)
      await loadSites()
      loadOptions()
    } catch { } finally { setSiteSaving(false) }
  }

  const locationOptions = useMemo(() => {
    if (!selectedSite) return options.locations
    const inSite = devices.filter(d => d.site === selectedSite)
    return [...new Set(inSite.map(d => d.location).filter(Boolean) as string[])].sort()
  }, [selectedSite, devices, options.locations])

  const filtered = useMemo(() => {
    const s = search.toLowerCase()
    let result = devices.filter(d => {
      if (selectedSite && d.site !== selectedSite) return false
      if (s && ![
        d.assigned_user?.name, d.device_name, d.brand, d.model,
        d.serial_number, d.location, d.lp_os, d.pc_os,
        d.ext_num, d.employee_num, d.ip_address,
      ].some(v => v?.toLowerCase().includes(s))) return false
      if (filterLocation && d.location !== filterLocation) return false
      if (filterBrand && d.brand !== filterBrand) return false
      if (filterOS && d.lp_os?.toLowerCase() !== filterOS.toLowerCase() && d.pc_os?.toLowerCase() !== filterOS.toLowerCase()) return false
      if (filterType === 'laptop' && !d.has_laptop) return false
      if (filterType === 'pc' && !d.has_pc) return false
      if (filterType === 'both' && !(d.has_laptop && d.has_pc)) return false
      return true
    })

    switch (sortBy) {
      case 'location':
        result.sort((a, b) => {
          const diff = locationRank(a.location) - locationRank(b.location)
          if (diff !== 0) return diff
          // secondary: alphabetical by employee name within same dept
          return (a.assigned_user?.name ?? '').localeCompare(b.assigned_user?.name ?? '')
        })
        break
      case 'name_asc':  result.sort((a, b) => (a.assigned_user?.name ?? '').localeCompare(b.assigned_user?.name ?? '')); break
      case 'name_desc': result.sort((a, b) => (b.assigned_user?.name ?? '').localeCompare(a.assigned_user?.name ?? '')); break
      case 'date_new':  result.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')); break
      case 'date_old':  result.sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? '')); break
    }
    return result
  }, [devices, selectedSite, search, filterLocation, filterBrand, filterOS, filterType, sortBy])

  const anyFilter = search || filterLocation || filterBrand || filterOS || filterType
  const clearFilters = () => {
    setSearch(''); setFilterLocation(''); setFilterBrand(''); setFilterOS(''); setFilterType('')
  }
  // Shown as a badge on the Filters toggle so active filters stay visible while the panel is collapsed
  const activeFilterCount = [selectedSite, filterLocation, filterBrand, filterOS, filterType, sortBy !== 'location']
    .filter(Boolean).length

  const onSaved = () => { loadDevices(); loadOptions(); loadSites() }

  const Sel = ({ value, onChange, options: opts, placeholder }: {
    value: string; onChange: (v: string) => void; options: string[]; placeholder: string
  }) => (
    <div className="relative">
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className={`input text-sm pr-8 appearance-none cursor-pointer ${value ? 'text-accent border-accent/30' : 'text-muted'}`}
      >
        <option value="">{placeholder}</option>
        {opts.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
      <ChevronDown className="w-3.5 h-3.5 text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
    </div>
  )

  const thBase = 'sticky top-0 z-20 bg-surface-2 border-b border-border text-muted text-xs font-medium uppercase tracking-wide'
  const showSiteCol = !selectedSite && siteObjects.length > 1
  const colCount = showSiteCol ? 17 : 16
  const countFor = (site: string) => devices.filter(d => d.site === site).length

  return (
    <Layout title="Inventory" subtitle="All active device records">
      <div className="flex-1 min-h-0 flex flex-col">

      {/* Page tabs — Records / Import */}
      <div className="flex items-center gap-1 border-b border-border overflow-x-auto scrollbar-none shrink-0">
        <button
          onClick={() => setPage('records')}
          className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-all border-b-2 -mb-px ${
            page === 'records' ? 'text-accent border-accent' : 'text-muted border-transparent hover:text-primary hover:border-border'
          }`}
        >
          <Table2 className="w-3.5 h-3.5" /> Records
        </button>
        <button
          onClick={() => setPage('import')}
          className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-all border-b-2 -mb-px ${
            page === 'import' ? 'text-accent border-accent' : 'text-muted border-transparent hover:text-primary hover:border-border'
          }`}
        >
          <Upload className="w-3.5 h-3.5" /> Import
        </button>
      </div>

      {/* ── Import tab ────────────────────────────────────────────────────────── */}
      {page === 'import' && (
        <div className="flex-1 overflow-auto pt-5">
          <div className="max-w-xl">
            <h2 className="font-semibold text-primary mb-1">Import Inventory</h2>
            <p className="text-muted text-xs mb-3">
              Upload an Excel file with device and network sheets. Merges by employee name automatically.
            </p>
            <UploadZone key={uploadKey} onSuccess={() => { setUploadKey(k => k + 1); loadDevices(); loadOptions() }} />
          </div>
        </div>
      )}

      {/* ── Records tab ───────────────────────────────────────────────────────── */}
      {page === 'records' && (
        <div className="flex flex-col flex-1 min-h-0 pt-4">
          {/* Toolbar — Filters toggle, search, record count, Add */}
          <div className="flex items-center gap-2 mb-3 shrink-0">
            <button
              onClick={() => setFiltersOpen(o => !o)}
              aria-expanded={filtersOpen}
              aria-controls="inventory-filters"
              className={`relative flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium border transition-all shrink-0 ${
                filtersOpen
                  ? 'bg-accent/12 text-accent border-accent/30'
                  : 'bg-surface-2 text-muted border-border hover:text-primary hover:border-border-2'
              }`}
            >
              {filtersOpen ? <ChevronLeft className="w-4 h-4" /> : <SlidersHorizontal className="w-4 h-4" />}
              <span className="hidden sm:inline">Filters</span>
              {activeFilterCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-accent text-white text-[9px] font-bold flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <div className="relative flex-1 min-w-0 sm:flex-none sm:w-64">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search name, device, brand, IP…"
                className="input pl-9 text-sm w-full" />
            </div>

            {selectedSite && (
              <button onClick={() => handleSiteChange('')}
                className="hidden md:flex items-center gap-1 text-xs text-accent bg-accent/10 border border-accent/20 rounded-full px-2.5 py-1 shrink-0"
                title="Show all sites">
                {selectedSite} <X className="w-3 h-3" />
              </button>
            )}

            <div className="ml-auto flex items-center gap-2 shrink-0">
              <span className="hidden sm:inline text-muted text-xs">{filtered.length} record{filtered.length !== 1 ? 's' : ''}</span>
              <button onClick={() => setShowAdd(true)} className="btn-primary flex items-center gap-1.5 text-sm px-3 sm:px-4 py-2">
                <Plus className="w-4 h-4" /> <span className="hidden sm:inline">Add</span>
              </button>
            </div>
          </div>

          {/* Filter panel (slides out from the left) + table */}
          <div className="relative flex flex-1 min-h-[420px] gap-3">
            {/* Tap-away backdrop on phones, where the panel floats over the table */}
            {filtersOpen && (
              <div className="absolute inset-0 z-[35] bg-black/40 rounded-2xl sm:hidden" onClick={() => setFiltersOpen(false)} />
            )}
            <aside
              id="inventory-filters"
              aria-hidden={!filtersOpen}
              className={`absolute inset-y-0 left-0 z-40 w-72 max-w-[85%] sm:static sm:z-auto sm:max-w-none shrink-0
                transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] overflow-hidden
                ${filtersOpen
                  ? 'translate-x-0 opacity-100 sm:w-64'
                  : '-translate-x-[110%] opacity-0 pointer-events-none sm:translate-x-0 sm:w-0 sm:-mr-3'}`}
            >
              <div className="card h-full w-72 max-w-full sm:w-64 overflow-y-auto p-4 space-y-5">

                {/* Sites */}
                {(siteObjects.length > 0 || isAdmin) && (
                  <section>
                    <p className="text-[10px] uppercase tracking-wider text-muted font-semibold mb-2">Sites</p>
                    <div className="space-y-0.5">
                      <button
                        onClick={() => handleSiteChange('')}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                          selectedSite === '' ? 'bg-accent/12 text-accent' : 'text-muted hover:text-primary hover:bg-surface-2'
                        }`}
                      >
                        All <span className="text-xs opacity-60">{devices.length}</span>
                      </button>
                      {siteObjects.map(site =>
                        editingSiteId === site.id ? (
                          <div key={site.id} className="flex items-center gap-1 py-1">
                            <input
                              value={editingSiteName}
                              onChange={e => setEditingSiteName(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter') handleRenameSite(); if (e.key === 'Escape') setEditingSiteId(null) }}
                              className="input text-sm py-1 h-8 flex-1 min-w-0"
                              autoFocus
                            />
                            <button onClick={handleRenameSite} disabled={siteSaving}
                              className="text-xs px-2 py-1 text-accent hover:opacity-80 disabled:opacity-50">
                              {siteSaving ? '…' : 'Save'}
                            </button>
                            <button onClick={() => setEditingSiteId(null)} className="text-xs px-1 py-1 text-muted hover:text-primary">✕</button>
                          </div>
                        ) : (
                          <div key={site.id} className="relative group/site">
                            <button
                              onClick={() => handleSiteChange(site.name)}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                                selectedSite === site.name ? 'bg-accent/12 text-accent' : 'text-muted hover:text-primary hover:bg-surface-2'
                              }`}
                            >
                              <span className="truncate">{site.name}</span>
                              <span className={`text-xs opacity-60 ${isAdmin ? 'mr-5' : ''}`}>{countFor(site.name)}</span>
                            </button>
                            {isAdmin && (
                              <button
                                onClick={e => { e.stopPropagation(); setEditingSiteId(site.id); setEditingSiteName(site.name) }}
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-muted hover:text-accent sm:opacity-0 group-hover/site:opacity-100 transition-opacity"
                                title="Rename site"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )
                      )}
                      {isAdmin && (
                        addingSite ? (
                          <div className="flex items-center gap-1 py-1">
                            <input
                              value={newSiteName}
                              onChange={e => setNewSiteName(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter') handleAddSite(); if (e.key === 'Escape') setAddingSite(false) }}
                              placeholder="Site name…"
                              className="input text-sm py-1 h-8 flex-1 min-w-0"
                              autoFocus
                            />
                            <button onClick={handleAddSite} disabled={siteSaving}
                              className="text-xs px-2 py-1 text-accent hover:opacity-80 disabled:opacity-50">
                              {siteSaving ? '…' : 'Add'}
                            </button>
                            <button onClick={() => setAddingSite(false)} className="text-xs px-1 py-1 text-muted hover:text-primary">✕</button>
                          </div>
                        ) : (
                          <button onClick={() => { setAddingSite(true); setNewSiteName('') }}
                            className="w-full flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-muted hover:text-accent hover:bg-surface-2 transition-colors">
                            <Plus className="w-3.5 h-3.5" /> Add Site
                          </button>
                        )
                      )}
                    </div>
                  </section>
                )}

                {/* Categories */}
                <section className="space-y-2">
                  <p className="text-[10px] uppercase tracking-wider text-muted font-semibold">Filter by</p>
                  <Sel value={filterLocation} onChange={setFilterLocation} options={locationOptions} placeholder="Department" />
                  <Sel value={filterBrand}    onChange={setFilterBrand}    options={options.brands}   placeholder="Brand" />
                  <Sel value={filterOS}       onChange={setFilterOS}       options={options.os}       placeholder="OS" />
                </section>

                <section>
                  <p className="text-[10px] uppercase tracking-wider text-muted font-semibold mb-2">Device type</p>
                  <div className="grid grid-cols-4 gap-1">
                    {(['', 'laptop', 'pc', 'both'] as DType[]).map(t => (
                      <button key={t} onClick={() => setFilterType(t)}
                        className={`px-2 py-1.5 rounded-lg text-xs font-medium transition-all ${
                          filterType === t ? 'bg-accent text-white' : 'bg-surface-2 text-muted hover:text-primary'
                        }`}
                      >{t === '' ? 'All' : t === 'laptop' ? 'Laptop' : t === 'pc' ? 'PC' : 'Both'}</button>
                    ))}
                  </div>
                </section>

                <section>
                  <p className="text-[10px] uppercase tracking-wider text-muted font-semibold mb-2">Sort</p>
                  <div className="relative">
                    <select
                      value={sortBy}
                      onChange={e => setSortBy(e.target.value as SortBy)}
                      className="input text-sm pr-8 appearance-none cursor-pointer text-muted"
                    >
                      <option value="location">Department order (default)</option>
                      <option value="name_asc">Name A→Z</option>
                      <option value="name_desc">Name Z→A</option>
                      <option value="date_new">Newest first</option>
                      <option value="date_old">Oldest first</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </section>

                <section>
                  <p className="text-[10px] uppercase tracking-wider text-muted font-semibold mb-2">Table zoom</p>
                  <div className="flex items-center justify-between gap-0.5 bg-surface-2 border border-border rounded-lg px-1 py-1">
                    <button onClick={() => setZoom(z => Math.max(60, z - 10))}
                      className="w-7 h-7 flex items-center justify-center rounded text-muted hover:text-primary hover:bg-surface transition-colors" title="Zoom out">
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-xs text-muted tabular-nums">{zoom}%</span>
                    <button onClick={() => setZoom(z => Math.min(150, z + 10))}
                      className="w-7 h-7 flex items-center justify-center rounded text-muted hover:text-primary hover:bg-surface transition-colors" title="Zoom in">
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </section>

                {(anyFilter || selectedSite || sortBy !== 'location') && (
                  <button onClick={() => { clearFilters(); handleSiteChange(''); setSortBy('location') }}
                    className="w-full flex items-center justify-center gap-1.5 text-xs text-muted hover:text-primary px-3 py-2 rounded-lg border border-border hover:bg-surface-2">
                    <X className="w-3 h-3" /> Clear all
                  </button>
                )}
              </div>
            </aside>

          {/* Table */}
          <div className="card flex-1 min-w-0 flex flex-col overflow-hidden">
            <div ref={tableScrollRef} className="overflow-auto flex-1 min-h-0">
              <table className="w-full text-sm whitespace-nowrap" style={{ zoom: zoom / 100 }}>
                <thead>
                  <tr>
                    <th className={`${thBase} text-left px-3 py-3`}>Type</th>
                    <th className={`${thBase} sticky left-0 z-30 text-left px-4 py-3`}>Name</th>
                    {showSiteCol && <th className={`${thBase} text-left px-4 py-3`}>Site</th>}
                    <th className={`${thBase} text-left px-4 py-3`}>Dept.</th>
                    <th className={`${thBase} text-left px-4 py-3`}>Emp. No.</th>
                    <th className={`${thBase} text-left px-4 py-3`}>Ext.</th>
                    <th className={`${thBase} text-left px-4 py-3`}>IP Address</th>
                    <th className={`${thBase} text-left px-4 py-3`}>Brand / Model</th>
                    <th className={`${thBase} text-left px-4 py-3`}>Computer Name</th>
                    <th className={`${thBase} text-left px-4 py-3`}>Serial No.</th>
                    <th className={`${thBase} text-center px-3 py-3`}>LP</th>
                    <th className={`${thBase} text-left px-4 py-3`}>LP-OS</th>
                    <th className={`${thBase} text-center px-3 py-3`}>PC</th>
                    <th className={`${thBase} text-left px-4 py-3`}>PC-OS</th>
                    <th className={`${thBase} text-center px-3 py-3`}>Screens</th>
                    <th className={`${thBase} px-4 py-3`}></th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={colCount} className="text-center py-14">
                      <div className="flex flex-col items-center gap-2">
                        <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
                        <span className="text-muted text-xs">Loading…</span>
                      </div>
                    </td></tr>
                  ) : filtered.length === 0 ? (
                    <tr><td colSpan={colCount} className="text-center py-14">
                      <ServerCrash className="w-8 h-8 text-muted mx-auto mb-2" />
                      <p className="text-muted text-xs">
                        {anyFilter ? 'No records match your filters' : 'No devices yet — go to Import tab to upload an Excel file'}
                      </p>
                    </td></tr>
                  ) : filtered.map(d => (
                    <tr key={d.id} className="border-b border-border/40 hover:bg-surface-2/60 transition-colors group">
                      <td className="px-3 py-3">
                        {d.assigned_user?.role ? (
                          <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${roleBadge(d.assigned_user.role)}`}>
                            {d.assigned_user.role}
                          </span>
                        ) : <span className="text-muted-2">—</span>}
                      </td>
                      <td className="sticky left-0 z-10 bg-surface group-hover:bg-surface-2 px-4 py-3">
                        <p className="text-primary font-medium">{d.assigned_user?.name ?? '—'}</p>
                        <p className="text-muted text-xs">{d.assigned_user?.email ?? ''}</p>
                      </td>
                      {showSiteCol && (
                        <td className="px-4 py-3">
                          <span className="text-xs text-muted bg-surface-2 border border-border rounded-full px-2 py-0.5">{d.site ?? '—'}</span>
                        </td>
                      )}
                      <td className="px-4 py-3 text-muted text-xs">{d.location ?? '—'}</td>
                      <td className="px-4 py-3 text-muted text-xs font-mono">{d.employee_num ?? '—'}</td>
                      <td className="px-4 py-3 text-muted text-xs font-mono">{d.ext_num ?? '—'}</td>
                      <td className="px-4 py-3 text-muted text-xs font-mono">{d.ip_address ?? '—'}</td>
                      <td className="px-4 py-3">
                        <p className="text-primary">{d.brand ?? '—'}</p>
                        <p className="text-muted text-xs">{d.model ?? ''}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-primary">{d.device_name ?? '—'}</td>
                      <td className="px-4 py-3 font-mono text-xs text-muted">{d.serial_number ?? '—'}</td>
                      <td className="px-3 py-3 text-center">
                        {d.has_laptop ? <Laptop className="w-4 h-4 text-accent mx-auto" /> : <span className="text-muted-2">—</span>}
                      </td>
                      <td className="px-4 py-3 text-muted text-xs">{d.lp_os ?? '—'}</td>
                      <td className="px-3 py-3 text-center">
                        {d.has_pc ? <Monitor className="w-4 h-4 text-accent mx-auto" /> : <span className="text-muted-2">—</span>}
                      </td>
                      <td className="px-4 py-3 text-muted text-xs">{d.pc_os ?? '—'}</td>
                      <td className="px-3 py-3 text-center text-muted text-xs">
                        {d.screen_count > 0 ? d.screen_count : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          {d.photo_count > 0 && (
                            <button onClick={() => setViewingDocs(d)}
                              className="p-1.5 rounded-lg hover:bg-accent/15 hover:text-accent text-accent/60 transition-colors" title={`${d.photo_count} document${d.photo_count > 1 ? 's' : ''}`}>
                              <FileImage className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button onClick={() => setEditing(d)}
                              className="flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-surface-2 hover:border-accent/40 hover:text-accent text-muted transition-colors text-xs" title="Edit">
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                            {isAdmin && d.assigned_user && (
                              <button onClick={() => setKeyDevice(d)}
                                className="flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-surface-2 hover:border-amber-500/40 hover:text-amber-400 text-muted transition-colors text-xs" title="Change password">
                                <KeyRound className="w-3 h-3" />
                              </button>
                            )}
                            <button onClick={() => setClearing(d)}
                              className="p-1 rounded-lg hover:bg-red-500/15 hover:text-red-400 text-muted transition-colors" title="Move to clearances">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-muted text-xs px-4 py-2 border-t border-border">
              {filtered.length} record{filtered.length !== 1 ? 's' : ''}
              {selectedSite ? ` in ${selectedSite}` : ''}
            </p>
          </div>
          </div>
        </div>
      )}

      {showAdd  && <AddDeviceModal  onClose={() => setShowAdd(false)}  onSaved={onSaved} sites={siteTabs} />}
      {editing  && <EditDeviceModal device={editing} onClose={() => setEditing(null)} onSaved={onSaved}
                     canDelete={canEditInventory} sites={siteTabs}
                     onDeleted={() => { setEditing(null); loadDevices(); loadOptions(); loadSites() }} />}
      {clearing && <ClearDeviceModal deviceId={clearing.id} employeeName={clearing.assigned_user?.name ?? 'Unknown'}
                     onClose={() => setClearing(null)} onCleared={onSaved} />}
      {viewingDocs && <DocViewerModal device={viewingDocs} onClose={() => setViewingDocs(null)} />}
      {keyDevice?.assigned_user && (
        <SetPasswordModal
          userId={keyDevice.assigned_user.id}
          userName={keyDevice.assigned_user.name}
          onClose={() => setKeyDevice(null)}
        />
      )}
      </div>
    </Layout>
  )
}

// ── Set password modal (admin) ────────────────────────────────────────────────
function SetPasswordModal({ userId, userName, onClose }: { userId: number; userName: string; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [forceChange, setForceChange] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 6) { setError('Password must be at least 6 characters'); return }
    setLoading(true); setError('')
    try {
      await api.patch(`/users/${userId}/set-password`, { new_password: password, force_change: forceChange })
      setDone(true)
    } catch (e: any) {
      setError(e.response?.data?.detail ?? 'Failed')
    } finally { setLoading(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="card w-full max-w-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-primary">Change Password</h2>
            <p className="text-muted text-xs mt-0.5">{userName}</p>
          </div>
          <button onClick={onClose} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
        </div>

        {done ? (
          <div className="text-center py-4">
            <p className="text-emerald-400 font-medium mb-3">Password updated successfully</p>
            <button onClick={onClose} className="btn-primary px-6">Done</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <p className="text-red-400 text-sm">{error}</p>}
            <div>
              <label className="block text-xs font-medium text-muted mb-1">New Password</label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="input text-sm pr-9 w-full"
                  placeholder="At least 6 characters"
                  required
                />
                <button type="button" onClick={() => setShowPw(v => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-primary">
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={forceChange} onChange={e => setForceChange(e.target.checked)}
                className="accent-[#FF9550] w-4 h-4" />
              <span className="text-sm text-primary">Force user to change password on next login</span>
            </label>
            <div className="flex gap-3 pt-1">
              <button type="button" onClick={onClose} className="btn-ghost flex-1 border border-border">Cancel</button>
              <button type="submit" disabled={loading} className="btn-primary flex-1 flex items-center justify-center gap-2">
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {loading ? 'Saving…' : 'Set Password'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

// ── Document viewer modal ─────────────────────────────────────────────────────
function DocViewerModal({ device, onClose }: { device: { id: number; assigned_user: { name: string } | null }; onClose: () => void }) {
  const [photos, setPhotos] = useState<{ id: number; filename: string | null; photo_data: string }[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get<typeof photos>(`/devices/${device.id}/photos`)
      .then(({ data }) => setPhotos(data))
      .finally(() => setLoading(false))
  }, [device.id])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="card w-full max-w-lg p-6 max-h-[80vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold text-primary">Documents</h2>
            <p className="text-muted text-xs mt-0.5">{device.assigned_user?.name ?? 'Unknown'}</p>
          </div>
          <button onClick={onClose} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
        </div>
        {loading ? (
          <div className="flex justify-center py-10">
            <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
          </div>
        ) : photos.length === 0 ? (
          <p className="text-muted text-sm text-center py-8">No documents found</p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {photos.map(ph => (
              <div key={ph.id} className="relative group">
                {ph.photo_data.startsWith('data:image') ? (
                  <img src={ph.photo_data} alt={ph.filename ?? 'doc'} className="w-full h-32 object-cover rounded-lg border border-border" />
                ) : (
                  <div className="w-full h-32 flex flex-col items-center justify-center rounded-lg border border-border bg-surface-2 gap-2">
                    <FileImage className="w-8 h-8 text-muted" />
                    <span className="text-muted text-xs">PDF</span>
                  </div>
                )}
                <p className="text-muted text-xs mt-1 truncate">{ph.filename ?? 'document'}</p>
                <a
                  href={ph.photo_data}
                  download={ph.filename ?? 'document'}
                  className="absolute top-1.5 right-1.5 p-1 bg-black/60 rounded-md text-white text-xs hover:bg-black/80 opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Download"
                >↓</a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
