import { useState } from 'react'
import { X, Loader2, AlertCircle, Zap } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useAuth } from '../contexts/AuthContext'
import api from '../lib/api'

const DEPTS = ['IT Support', 'Network', 'Odoo'] as const

interface FormData {
  title: string
  description: string
  department: string
  priority: string
}

interface Props {
  onClose: () => void
  onCreated: () => void
}

export default function NewTicketModal({ onClose, onCreated }: Props) {
  const { isEditor } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    defaultValues: { department: '', priority: 'Normal' },
  })

  const onSubmit = async (data: FormData) => {
    setLoading(true)
    setError('')
    try {
      await api.post('/tickets', {
        title: data.title,
        description: data.description,
        department: data.department || undefined,
        priority: isEditor ? data.priority : undefined,
      })
      onCreated()
      onClose()
    } catch (err: any) {
      setError(err.response?.data?.detail ?? 'Failed to create ticket')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="card w-full max-w-lg p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-lg font-semibold text-primary">Report an Issue</h2>
            <p className="text-muted text-xs mt-0.5">Fill in the details below to submit a ticket</p>
          </div>
          <button onClick={onClose} className="text-muted hover:text-primary btn-ghost p-1.5">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 text-red-400 px-4 py-3 rounded-xl mb-4 text-sm">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-muted mb-1.5">Issue title <span className="text-red-400">*</span></label>
            <input
              {...register('title', { required: 'Title is required' })}
              placeholder="e.g. Printer not working in office 3"
              className="input"
            />
            {errors.title && <p className="text-red-400 text-xs mt-1">{errors.title.message}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-muted mb-1.5">Description <span className="text-red-400">*</span></label>
            <textarea
              {...register('description', { required: 'Description is required' })}
              placeholder="Describe the problem in detail…"
              rows={4}
              className="input resize-none"
            />
            {errors.description && <p className="text-red-400 text-xs mt-1">{errors.description.message}</p>}
          </div>

          {/* Department selector */}
          <div>
            <label className="block text-sm font-medium text-muted mb-2">
              Send to department <span className="text-muted font-normal text-xs">(optional — auto-routes if left blank)</span>
            </label>
            <div className="flex gap-2">
              <label className="flex items-center gap-2 text-xs text-muted cursor-pointer px-3 py-2 rounded-lg border border-border hover:border-accent/30 has-[:checked]:border-accent/50 has-[:checked]:bg-accent/8 has-[:checked]:text-accent transition-all">
                <input type="radio" {...register('department')} value="" className="hidden" defaultChecked />
                <span className="w-2 h-2 rounded-full border-2 border-current flex-shrink-0" />
                Auto
              </label>
              {DEPTS.map(d => (
                <label key={d} className="flex items-center gap-2 text-xs text-muted cursor-pointer px-3 py-2 rounded-lg border border-border hover:border-accent/30 has-[:checked]:border-accent/50 has-[:checked]:bg-accent/8 has-[:checked]:text-accent transition-all">
                  <input type="radio" {...register('department')} value={d} className="hidden" />
                  <span className="w-2 h-2 rounded-full border-2 border-current flex-shrink-0" />
                  {d}
                </label>
              ))}
            </div>
          </div>

          {/* Priority — only editors */}
          {isEditor && (
            <div>
              <label className="block text-sm font-medium text-muted mb-2">Priority</label>
              <div className="flex gap-2">
                <label className="flex items-center gap-2 text-xs cursor-pointer px-3 py-2 rounded-lg border border-border hover:border-emerald-500/30 has-[:checked]:border-emerald-500/50 has-[:checked]:bg-emerald-500/8 has-[:checked]:text-emerald-400 text-muted transition-all">
                  <input type="radio" {...register('priority')} value="Normal" className="hidden" defaultChecked />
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
          )}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="btn-ghost flex-1 border border-border">
              Cancel
            </button>
            <button type="submit" disabled={loading} className="btn-primary flex-1 flex items-center justify-center gap-2">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Submitting…' : 'Submit Ticket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
