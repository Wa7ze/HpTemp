import { useState } from 'react'
import { X, Loader2, CheckCircle } from 'lucide-react'
import api from '../lib/api'

interface Props {
  ticketId: number
  ticketTitle: string
  onClose: () => void
  onClosed: () => void
}

export default function CloseTicketModal({ ticketId, ticketTitle, onClose, onClosed }: Props) {
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleClose = async () => {
    if (!notes.trim()) {
      setError('Please describe what was done to resolve this issue.')
      return
    }
    setLoading(true)
    setError('')
    try {
      await api.patch(`/tickets/${ticketId}/close`, { resolution_notes: notes })
      onClosed()
      onClose()
    } catch (err: any) {
      setError(err.response?.data?.detail ?? 'Failed to close ticket')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="card w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-lg font-semibold text-primary">Close Ticket</h2>
            <p className="text-muted text-xs mt-0.5 line-clamp-1">{ticketTitle}</p>
          </div>
          <button onClick={onClose} className="text-muted hover:text-primary btn-ghost p-1.5">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-start gap-3 bg-accent/8 border border-accent/20 rounded-xl p-3 mb-5">
          <CheckCircle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <p className="text-accent text-xs">
            Before closing, you must describe what action was taken. This is saved to the ticket history.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-muted mb-1.5">What was the solution?</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Replaced the network cable. Device was connecting to wrong SSID — reconfigured Wi-Fi profile."
              rows={4}
              className="input resize-none"
            />
            {error && <p className="text-red-400 text-xs mt-1">{error}</p>}
          </div>

          <div className="flex gap-3">
            <button onClick={onClose} className="btn-ghost flex-1 border border-border">
              Cancel
            </button>
            <button onClick={handleClose} disabled={loading} className="btn-primary flex-1 flex items-center justify-center gap-2">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Closing…' : 'Close Ticket'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
