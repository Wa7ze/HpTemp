import { useState, useEffect } from 'react'
import Layout from '../components/Layout'
import { RotateCcw, UserX, Loader2 } from 'lucide-react'
import api from '../lib/api'
import { formatDistanceToNow } from 'date-fns'

interface Device {
  id: number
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
  cleared_at: string | null
  clearance_notes: string | null
  assigned_user: { id: number; name: string; email: string } | null
}

export default function Clearances() {
  const [devices, setDevices] = useState<Device[]>([])
  const [loading, setLoading] = useState(true)
  const [restoring, setRestoring] = useState<number | null>(null)

  const load = () => {
    setLoading(true)
    api.get<Device[]>('/devices/clearances').then(({ data }) => setDevices(data)).finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  const restore = async (id: number) => {
    setRestoring(id)
    try {
      await api.patch(`/devices/${id}/restore`)
      load()
    } finally { setRestoring(null) }
  }

  return (
    <Layout title="Clearances" subtitle="Employees removed from active inventory — restore at any time">
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
          <p className="text-muted text-sm">Loading…</p>
        </div>
      ) : devices.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <UserX className="w-10 h-10 text-muted" />
          <p className="text-primary font-medium">No clearances yet</p>
          <p className="text-muted text-sm">Employees moved from Inventory will appear here</p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm whitespace-nowrap">
              <thead>
                <tr className="border-b border-border bg-surface-2 text-muted text-xs font-medium uppercase tracking-wide">
                  <th className="text-left px-4 py-3">Employee</th>
                  <th className="text-left px-4 py-3">Location</th>
                  <th className="text-left px-4 py-3">Brand / Model</th>
                  <th className="text-left px-4 py-3">Device Name</th>
                  <th className="text-left px-4 py-3">Cleared</th>
                  <th className="text-left px-4 py-3">Notes</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {devices.map(d => (
                  <tr key={d.id} className="border-b border-border/40 hover:bg-surface-2/40 transition-colors">
                    <td className="px-4 py-3">
                      <p className="text-primary font-medium">{d.assigned_user?.name ?? '—'}</p>
                      <p className="text-muted text-xs">{d.assigned_user?.email ?? ''}</p>
                    </td>
                    <td className="px-4 py-3 text-muted">{d.location ?? '—'}</td>
                    <td className="px-4 py-3">
                      <p className="text-primary">{d.brand ?? '—'}</p>
                      <p className="text-muted text-xs">{d.model ?? ''}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-primary">{d.device_name ?? '—'}</td>
                    <td className="px-4 py-3 text-muted text-xs">
                      {d.cleared_at ? formatDistanceToNow(new Date(d.cleared_at), { addSuffix: true }) : '—'}
                    </td>
                    <td className="px-4 py-3 text-muted text-xs max-w-48 truncate">
                      {d.clearance_notes ?? <span className="text-muted-2 italic">No notes</span>}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => restore(d.id)}
                        disabled={restoring === d.id}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium
                                   bg-accent/10 text-accent border border-accent/20 hover:bg-accent/20
                                   transition-colors disabled:opacity-50"
                      >
                        {restoring === d.id
                          ? <Loader2 className="w-3 h-3 animate-spin" />
                          : <RotateCcw className="w-3 h-3" />}
                        Restore
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-muted text-xs px-4 py-2 border-t border-border">{devices.length} cleared record{devices.length !== 1 ? 's' : ''}</p>
        </div>
      )}
    </Layout>
  )
}
