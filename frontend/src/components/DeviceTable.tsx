import { useState, useEffect } from 'react'
import { Search, Monitor, Laptop, ServerCrash } from 'lucide-react'
import api from '../lib/api'

interface Device {
  id: number
  pc_name: string | null
  serial_number: string | null
  type: string | null
  windows_version: string | null
  location: string | null
  has_monitor: boolean
  assigned_user: { id: number; name: string; email: string; location: string | null } | null
}

interface Props {
  refreshKey: number
}

export default function DeviceTable({ refreshKey }: Props) {
  const [devices, setDevices] = useState<Device[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')

  useEffect(() => {
    const t = setTimeout(() => setQuery(search), 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    setLoading(true)
    api.get<Device[]>('/devices', { params: query ? { search: query } : {} })
      .then(({ data }) => setDevices(data))
      .finally(() => setLoading(false))
  }, [query, refreshKey])

  const TypeIcon = ({ type }: { type: string | null }) =>
    type?.toLowerCase().includes('laptop') ? (
      <Laptop className="w-4 h-4 text-accent" />
    ) : (
      <Monitor className="w-4 h-4 text-muted" />
    )

  return (
    <div className="card overflow-hidden">
      {/* Table header */}
      <div className="flex items-center justify-between p-4 border-b border-border">
        <h2 className="font-semibold text-primary text-sm">Device Inventory</h2>
        <div className="relative">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, serial, location…"
            className="input pl-9 text-sm py-2 w-64"
          />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-2">
              {['Employee', 'Location', 'PC Name', 'Serial Number', 'Type', 'Windows', 'Monitor'].map((h) => (
                <th key={h} className="text-left px-4 py-3 text-muted text-xs font-medium uppercase tracking-wide">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="text-center py-12 text-muted">
                  <div className="flex flex-col items-center gap-2">
                    <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
                    <span className="text-xs">Loading devices…</span>
                  </div>
                </td>
              </tr>
            ) : devices.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-12">
                  <ServerCrash className="w-8 h-8 text-muted mx-auto mb-2" />
                  <p className="text-muted text-xs">
                    {query ? 'No devices match your search' : 'No devices yet — upload an Excel file to get started'}
                  </p>
                </td>
              </tr>
            ) : (
              devices.map((d) => (
                <tr key={d.id} className="border-b border-border/50 hover:bg-surface-2/50 transition-colors">
                  <td className="px-4 py-3">
                    <div>
                      <p className="text-primary font-medium">{d.assigned_user?.name ?? '—'}</p>
                      <p className="text-muted text-xs">{d.assigned_user?.email ?? ''}</p>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted">{d.location ?? '—'}</td>
                  <td className="px-4 py-3 text-primary font-mono text-xs">{d.pc_name ?? '—'}</td>
                  <td className="px-4 py-3 text-muted font-mono text-xs">{d.serial_number ?? '—'}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <TypeIcon type={d.type} />
                      <span className="text-muted">{d.type ?? '—'}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted">{d.windows_version ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-block w-2 h-2 rounded-full ${d.has_monitor ? 'bg-emerald-400' : 'bg-border-2'}`} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        {!loading && devices.length > 0 && (
          <p className="text-muted text-xs px-4 py-2 border-t border-border">{devices.length} device{devices.length !== 1 ? 's' : ''}</p>
        )}
      </div>
    </div>
  )
}
