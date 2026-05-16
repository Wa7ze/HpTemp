import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { X, Loader2, Zap } from 'lucide-react'
import api from '../lib/api'

const DEPTS = ['IT Support', 'Network', 'Odoo'] as const

interface Ticket {
  id: number
  title: string
  description: string
  assigned_to: string
  priority: string
  status: string
  resolution_notes: string | null
}

interface FormData {
  title: string
  description: string
  assigned_to: string
  priority: string
  resolution_notes: string
}

interface Props {
  ticket: Ticket
  onClose: () => void
  onSaved: () => void
}

export default function EditTicketModal({ ticket, onClose, onSaved }: Props) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { register, handleSubmit } = useForm<FormData>({
    defaultValues: {
      title:            ticket.title,
      description:      ticket.description,
      assigned_to:      ticket.assigned_to,
      priority:         ticket.priority ?? 'Normal',
      resolution_notes: ticket.resolution_notes ?? '',
    },
  })

  const onSubmit = async (data: FormData) => {
    setLoading(true); setError('')
    try {
      await api.patch(`/tickets/${ticket.id}`, {
        title:            data.title || undefined,
        description:      data.description || undefined,
        assigned_to:      data.assigned_to || undefined,
        priority:         data.priority || undefined,
        resolution_notes: data.resolution_notes || undefined,
      })
      onSaved(); onClose()
    } catch (e: any) {
      setError(e.response?.data?.detail ?? 'Failed to save')
    } finally { setLoading(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="card w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-lg font-semibold text-primary">Edit Ticket</h2>
            <p className="text-muted text-xs mt-0.5">#{ticket.id}</p>
          </div>
          <button onClick={onClose} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
        </div>

        {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-muted mb-1">Title</label>
            <input {...register('title')} className="input text-sm" />
          </div>

          <div>
            <label className="block text-xs font-medium text-muted mb-1">Description</label>
            <textarea {...register('description')} rows={4} className="input resize-none text-sm" />
          </div>

          {/* Department */}
          <div>
            <label className="block text-xs font-medium text-muted mb-2">Department</label>
            <div className="flex gap-2 flex-wrap">
              {DEPTS.map(d => (
                <label key={d} className="flex items-center gap-2 text-xs text-muted cursor-pointer px-3 py-2 rounded-lg border border-border hover:border-accent/30 has-[:checked]:border-accent/50 has-[:checked]:bg-accent/8 has-[:checked]:text-accent transition-all">
                  <input type="radio" {...register('assigned_to')} value={d} className="hidden" />
                  <span className="w-2 h-2 rounded-full border-2 border-current flex-shrink-0" />
                  {d}
                </label>
              ))}
            </div>
          </div>

          {/* Priority */}
          <div>
            <label className="block text-xs font-medium text-muted mb-2">Priority</label>
            <div className="flex gap-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer px-3 py-2 rounded-lg border border-border hover:border-emerald-500/30 has-[:checked]:border-emerald-500/50 has-[:checked]:bg-emerald-500/8 has-[:checked]:text-emerald-400 text-muted transition-all">
                <input type="radio" {...register('priority')} value="Normal" className="hidden" />
                <span className="w-2 h-2 rounded-full bg-emerald-400 flex-shrink-0" />
                Normal
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer px-3 py-2 rounded-lg border border-border hover:border-red-500/30 has-[:checked]:border-red-500/50 has-[:checked]:bg-red-500/8 has-[:checked]:text-red-400 text-muted transition-all">
                <input type="radio" {...register('priority')} value="Urgent" className="hidden" />
                <Zap className="w-3 h-3 text-red-400 flex-shrink-0" />
                Urgent
              </label>
            </div>
          </div>

          {/* Resolution notes (if ticket is closed) */}
          {ticket.status === 'Closed' && (
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Resolution Notes</label>
              <textarea {...register('resolution_notes')} rows={3} className="input resize-none text-sm" />
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-ghost flex-1 border border-border">Cancel</button>
            <button type="submit" disabled={loading} className="btn-primary flex-1 flex items-center justify-center gap-2">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
