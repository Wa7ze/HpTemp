import { useState, useEffect } from 'react'
import { X, Loader2, AlertCircle, Zap, Paperclip } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useAuth } from '../contexts/AuthContext'
import api from '../lib/api'

const DEPTS = ['IT Support', 'Network', 'Odoo'] as const

interface FormData {
  title: string
  description: string
  department: string
  priority: string
  phone_number: string
  employee_number: string
  ext_num: string
}

interface Props {
  onClose: () => void
  onCreated: () => void
}

export default function NewTicketModal({ onClose, onCreated }: Props) {
  const { isEditor } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [users, setUsers] = useState<{ id: number; name: string; role: string }[]>([])
  const [approvalOn, setApprovalOn] = useState(false)
  const [approverId, setApproverId] = useState<number | ''>('')
  const [attachments, setAttachments] = useState<File[]>([])
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    defaultValues: { department: '', priority: 'Normal', phone_number: '', employee_number: '', ext_num: '' },
  })

  useEffect(() => {
    if (isEditor) {
      api.get<{ id: number; name: string; role: string }[]>('/users')
        .then(r => setUsers(r.data))
        .catch(() => {})
    }
  }, [isEditor])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (files.length) setAttachments(f => [...f, ...files])
    e.target.value = ''
  }

  const onSubmit = async (data: FormData) => {
    setLoading(true)
    setError('')
    try {
      const res = await api.post('/tickets', {
        title: data.title,
        description: data.description,
        department: data.department || undefined,
        priority: isEditor ? data.priority : undefined,
        approval_required: approvalOn && !!approverId,
        approval_requested_from_id: approvalOn && approverId ? Number(approverId) : undefined,
        phone_number: data.phone_number || undefined,
        employee_number: data.employee_number || undefined,
        ext_num: data.ext_num || undefined,
      })
      const ticketId = res.data.id
      for (const file of attachments) {
        try {
          const fd = new FormData()
          fd.append('file', file)
          await api.post(`/tickets/${ticketId}/photos`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
        } catch {}
      }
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
      <div className="card w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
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

          {/* Contact info */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Phone <span className="opacity-50">(opt.)</span></label>
              <input {...register('phone_number')} placeholder="05X-XXX-XXXX" className="input text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Ext. <span className="opacity-50">(opt.)</span></label>
              <input {...register('ext_num')} placeholder="1234" className="input text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Emp. # <span className="opacity-50">(opt.)</span></label>
              <input {...register('employee_number')} placeholder="EMP-001" className="input text-sm" />
            </div>
          </div>

          {/* Department selector */}
          <div>
            <label className="block text-sm font-medium text-muted mb-2">
              Send to department <span className="text-muted font-normal text-xs">(optional)</span>
            </label>
            <div className="flex flex-wrap gap-2">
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

          {/* Approval toggle — only editors */}
          {isEditor && (
            <div>
              <div className="flex items-center gap-3 mb-2">
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" checked={approvalOn} onChange={e => setApprovalOn(e.target.checked)} />
                  <div className="w-9 h-5 bg-surface-3 rounded-full peer peer-checked:bg-accent transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-4" />
                </label>
                <span className="text-sm text-muted">Requires approval</span>
              </div>
              {approvalOn && (
                <div>
                  <label className="block text-xs font-medium text-muted mb-1.5">Approval from <span className="text-red-400">*</span></label>
                  <select
                    value={approverId}
                    onChange={e => setApproverId(e.target.value === '' ? '' : Number(e.target.value))}
                    className="input text-sm"
                    required={approvalOn}
                  >
                    <option value="">Select approver…</option>
                    {users.map(u => (
                      <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Attachments */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-muted">Attachments <span className="opacity-50">(optional)</span></label>
              <label className="flex items-center gap-1.5 text-xs text-muted hover:text-accent cursor-pointer transition-colors">
                <Paperclip className="w-3.5 h-3.5" />
                Add files
                <input type="file" multiple accept="image/*,.pdf,image/heic,image/heif" className="hidden" onChange={handleFileChange} />
              </label>
            </div>
            {attachments.length > 0 && (
              <div className="space-y-1">
                {attachments.map((f, i) => (
                  <div key={i} className="flex items-center justify-between text-xs bg-surface-2 border border-border rounded-lg px-3 py-1.5">
                    <span className="text-muted truncate flex-1">{f.name}</span>
                    <button type="button" onClick={() => setAttachments(fs => fs.filter((_, j) => j !== i))}
                      className="ml-2 text-muted hover:text-red-400 shrink-0">×</button>
                  </div>
                ))}
              </div>
            )}
          </div>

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
