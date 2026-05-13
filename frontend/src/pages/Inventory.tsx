import { useState, useEffect, useMemo } from 'react'
import Layout from '../components/Layout'
import EditDeviceModal from '../components/EditDeviceModal'
import AddDeviceModal from '../components/AddDeviceModal'
import ClearDeviceModal from '../components/ClearDeviceModal'
import { Search, Plus, Pencil, Trash2, Laptop, Monitor, ServerCrash, X, ChevronDown, ZoomIn, ZoomOut } from 'lucide-react'
import api from '../lib/api'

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
  cleared: boolean
  assigned_user: { id: number; name: string; email: string; location: string | null } | null
}

interface Options { sites: string[]; locations: string[]; brands: string[]; os: string[] }

type DType = '' | 'laptop' | 'pc' | 'both'

// Site tab order — known sites first, unknown appended dynamically
const SITE_ORDER = ['Head Office', 'Factory', 'Service Center']

export default function Inventory() {
  const [devices, setDevices] = useState<Device[]>([])
  const [options, setOptions] = useState<Options>({ sites: [], locations: [], brands: [], os: [] })
  const [loading, setLoading] = useState(true)
  const [zoom, setZoom] = useState(100)

  const [selectedSite, setSelectedSite] = useState('')
  const [search, setSearch] = useState('')
  const [filterLocation, setFilterLocation] = useState('')
  const [filterBrand, setFilterBrand] = useState('')
  const [filterOS, setFilterOS] = useState('')
  const [filterType, setFilterType] = useState<DType>('')

  const [editing, setEditing] = useState<Device | null>(null)
  const [clearing, setClearing] = useState<Device | null>(null)
  const [showAdd, setShowAdd] = useState(false)

  const loadDevices = () => {
    setLoading(true)
    api.get<Device[]>('/devices').then(({ data }) => setDevices(data)).finally(() => setLoading(false))
  }

  const loadOptions = () =>
    api.get<Options>('/devices/options').then(({ data }) => setOptions(data))

  useEffect(() => { loadDevices(); loadOptions() }, [])

  // Build ordered tab list from whatever sites exist in the data
  const siteTabs = useMemo(() => {
    const known = SITE_ORDER.filter(s => options.sites.includes(s))
    const others = options.sites.filter(s => !SITE_ORDER.includes(s))
    return [...known, ...others]
  }, [options.sites])

  // Reset location filter when switching site tabs
  const handleSiteChange = (site: string) => {
    setSelectedSite(site)
    setFilterLocation('')
  }

  // Location options scoped to the selected site tab
  const locationOptions = useMemo(() => {
    if (!selectedSite) return options.locations
    const inSite = devices.filter(d => d.site === selectedSite)
    return [...new Set(inSite.map(d => d.location).filter(Boolean) as string[])].sort()
  }, [selectedSite, devices, options.locations])

  const filtered = useMemo(() => {
    const s = search.toLowerCase()
    return devices.filter(d => {
      if (selectedSite && d.site !== selectedSite) return false
      if (s && ![
        d.assigned_user?.name, d.device_name, d.brand, d.model,
        d.serial_number, d.location, d.lp_os, d.pc_os,
      ].some(v => v?.toLowerCase().includes(s))) return false
      if (filterLocation && d.location !== filterLocation) return false
      if (filterBrand && d.brand !== filterBrand) return false
      if (filterOS && d.lp_os?.toLowerCase() !== filterOS.toLowerCase() && d.pc_os?.toLowerCase() !== filterOS.toLowerCase()) return false
      if (filterType === 'laptop' && !d.has_laptop) return false
      if (filterType === 'pc' && !d.has_pc) return false
      if (filterType === 'both' && !(d.has_laptop && d.has_pc)) return false
      return true
    })
  }, [devices, selectedSite, search, filterLocation, filterBrand, filterOS, filterType])

  const anyFilter = search || filterLocation || filterBrand || filterOS || filterType
  const clearFilters = () => {
    setSearch(''); setFilterLocation(''); setFilterBrand(''); setFilterOS(''); setFilterType('')
  }

  const onSaved = () => { loadDevices(); loadOptions() }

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
  const showSiteCol = !selectedSite && siteTabs.length > 1
  const colCount = showSiteCol ? 12 : 11

  // Per-tab counts
  const countFor = (site: string) => devices.filter(d => d.site === site).length

  return (
    <Layout title="Inventory" subtitle="All active device records">

      {/* Site tabs */}
      {siteTabs.length > 1 && (
        <div className="flex items-center gap-1 mb-4 border-b border-border">
          <button
            onClick={() => handleSiteChange('')}
            className={`px-4 py-2.5 text-sm font-medium transition-all border-b-2 -mb-px ${
              selectedSite === ''
                ? 'text-accent border-accent'
                : 'text-muted border-transparent hover:text-primary hover:border-border'
            }`}
          >
            All
            <span className="ml-1.5 text-xs opacity-60">{devices.length}</span>
          </button>
          {siteTabs.map(site => (
            <button
              key={site}
              onClick={() => handleSiteChange(site)}
              className={`px-4 py-2.5 text-sm font-medium transition-all border-b-2 -mb-px ${
                selectedSite === site
                  ? 'text-accent border-accent'
                  : 'text-muted border-transparent hover:text-primary hover:border-border'
              }`}
            >
              {site}
              <span className="ml-1.5 text-xs opacity-60">{countFor(site)}</span>
            </button>
          ))}
        </div>
      )}

      {/* Action bar */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search name, device, brand…"
            className="input pl-9 text-sm w-52"
          />
        </div>

        <Sel value={filterLocation} onChange={setFilterLocation} options={locationOptions} placeholder="Department" />
        <Sel value={filterBrand}    onChange={setFilterBrand}    options={options.brands}   placeholder="Brand" />
        <Sel value={filterOS}       onChange={setFilterOS}       options={options.os}       placeholder="OS" />

        {/* Type pills */}
        <div className="flex gap-1">
          {(['', 'laptop', 'pc', 'both'] as DType[]).map(t => (
            <button key={t}
              onClick={() => setFilterType(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                filterType === t ? 'bg-accent text-white' : 'bg-surface-2 text-muted hover:text-primary'
              }`}
            >{t === '' ? 'All' : t === 'laptop' ? 'Laptop' : t === 'pc' ? 'PC' : 'Both'}</button>
          ))}
        </div>

        {anyFilter && (
          <button onClick={clearFilters} className="flex items-center gap-1 text-xs text-muted hover:text-primary px-2 py-1.5 rounded-lg hover:bg-surface-2">
            <X className="w-3 h-3" /> Clear
          </button>
        )}

        <div className="ml-auto flex items-center gap-2">
          {/* Zoom controls */}
          <div className="flex items-center gap-0.5 bg-surface-2 border border-border rounded-lg px-1 py-1">
            <button
              onClick={() => setZoom(z => Math.max(60, z - 10))}
              className="w-6 h-6 flex items-center justify-center rounded text-muted hover:text-primary hover:bg-surface transition-colors"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs text-muted w-9 text-center tabular-nums">{zoom}%</span>
            <button
              onClick={() => setZoom(z => Math.min(150, z + 10))}
              className="w-6 h-6 flex items-center justify-center rounded text-muted hover:text-primary hover:bg-surface transition-colors"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <span className="text-muted text-xs">{filtered.length} record{filtered.length !== 1 ? 's' : ''}</span>
          <button onClick={() => setShowAdd(true)} className="btn-primary flex items-center gap-1.5 text-sm px-4 py-2">
            <Plus className="w-4 h-4" /> Add
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-auto" style={{ maxHeight: 'calc(100vh - 260px)' }}>
          <table className="w-full text-sm whitespace-nowrap" style={{ zoom: zoom / 100 }}>
            <thead>
              <tr>
                <th className={`${thBase} sticky left-0 z-30 text-left px-4 py-3`}>Employee</th>
                {showSiteCol && (
                  <th className={`${thBase} text-left px-4 py-3`}>Site</th>
                )}
                <th className={`${thBase} text-left px-4 py-3`}>Dept.</th>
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
                    {anyFilter ? 'No records match your filters' : 'No devices yet — upload an Excel file on the Dashboard'}
                  </p>
                </td></tr>
              ) : filtered.map(d => (
                <tr key={d.id} className="border-b border-border/40 hover:bg-surface-2/60 transition-colors group">
                  <td className="sticky left-0 z-10 bg-surface group-hover:bg-surface-2 px-4 py-3">
                    <p className="text-primary font-medium">{d.assigned_user?.name ?? '—'}</p>
                    <p className="text-muted text-xs">{d.assigned_user?.email ?? ''}</p>
                  </td>
                  {showSiteCol && (
                    <td className="px-4 py-3">
                      <span className="text-xs text-muted bg-surface-2 border border-border rounded-full px-2 py-0.5">
                        {d.site ?? '—'}
                      </span>
                    </td>
                  )}
                  <td className="px-4 py-3 text-muted text-xs">{d.location ?? '—'}</td>
                  <td className="px-4 py-3">
                    <p className="text-primary">{d.brand ?? '—'}</p>
                    <p className="text-muted text-xs">{d.model ?? ''}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-primary">{d.device_name ?? '—'}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted">{d.serial_number ?? '—'}</td>
                  <td className="px-3 py-3 text-center">
                    {d.has_laptop
                      ? <Laptop className="w-4 h-4 text-accent mx-auto" />
                      : <span className="text-muted-2">—</span>}
                  </td>
                  <td className="px-4 py-3 text-muted text-xs">{d.lp_os ?? '—'}</td>
                  <td className="px-3 py-3 text-center">
                    {d.has_pc
                      ? <Monitor className="w-4 h-4 text-accent mx-auto" />
                      : <span className="text-muted-2">—</span>}
                  </td>
                  <td className="px-4 py-3 text-muted text-xs">{d.pc_os ?? '—'}</td>
                  <td className="px-3 py-3 text-center text-muted text-xs">
                    {d.screen_count > 0 ? d.screen_count : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => setEditing(d)}
                        className="p-1.5 rounded-lg hover:bg-accent/15 hover:text-accent text-muted transition-colors"
                        title="Edit">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => setClearing(d)}
                        className="p-1.5 rounded-lg hover:bg-red-500/15 hover:text-red-400 text-muted transition-colors"
                        title="Move to clearances">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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

      {showAdd  && <AddDeviceModal  onClose={() => setShowAdd(false)}  onSaved={onSaved} />}
      {editing  && <EditDeviceModal device={editing} onClose={() => setEditing(null)} onSaved={onSaved} />}
      {clearing && <ClearDeviceModal deviceId={clearing.id} employeeName={clearing.assigned_user?.name ?? 'Unknown'}
                     onClose={() => setClearing(null)} onCleared={onSaved} />}
    </Layout>
  )
}
