import { useState } from 'react'
import { X, Loader2, AlertTriangle } from 'lucide-react'
import api from '../lib/api'

interface Props {
  deviceId: number
  employeeName: string
  onClose: () => void
  onCleared: () => void
}

export default function ClearDeviceModal({ deviceId, employeeName, onClose, onCleared }: Props) {
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleClear = async () => {
    setLoading(true); setError('')
    try {
      await api.patch(`/devices/${deviceId}/clear`, { clearance_notes: notes || null })
      onCleared(); onClose()
    } catch (e: any) {
      setError(e.response?.data?.detail ?? 'Failed to clear')
    } finally { setLoading(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="card w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-primary">Move to Clearances</h2>
          <button onClick={onClose} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex items-start gap-3 bg-yellow-500/8 border border-yellow-500/20 rounded-xl p-3 mb-4">
          <AlertTriangle className="w-4 h-4 text-yellow-400 shrink-0 mt-0.5" />
          <p className="text-yellow-300 text-xs">
            <span className="font-medium">{employeeName}</span> will be removed from the active inventory and moved to the Clearances section. You can restore them at any time.
          </p>
        </div>

        {error && <p className="text-red-400 text-xs mb-3">{error}</p>}

        <div className="mb-4">
          <label className="block text-xs font-medium text-muted mb-1.5">Clearance notes (optional)</label>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Reason for clearance, handover details, etc."
            rows={3}
            className="input resize-none text-sm"
          />
        </div>

        <div className="flex gap-3">
          <button onClick={onClose} className="btn-ghost flex-1 border border-border">Cancel</button>
          <button
            onClick={handleClear}
            disabled={loading}
            className="flex-1 flex items-center justify-center gap-2 bg-red-500/80 hover:bg-red-500 text-white font-semibold px-4 py-2.5 rounded-xl transition-colors"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {loading ? 'Moving…' : 'Move to Clearances'}
          </button>
        </div>
      </div>
    </div>
  )
}
