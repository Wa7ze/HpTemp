import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { X, Loader2, Zap, Paperclip } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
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
  approval_required?: boolean
  approval_requested_from_id?: number | null
  phone_number?: string | null
  employee_number?: string | null
  ext_num?: string | null
}

interface FormData {
  title: string
  description: string
  assigned_to: string
  priority: string
  resolution_notes: string
  phone_number: string
  employee_number: string
  ext_num: string
}

interface Props {
  ticket: Ticket
  onClose: () => void
  onSaved: () => void
}

export default function EditTicketModal({ ticket, onClose, onSaved }: Props) {
  const { isPrivileged, isEditor } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [approvalOn, setApprovalOn] = useState(ticket.approval_required ?? false)
  const [approverId, setApproverId] = useState<number | ''>(ticket.approval_requested_from_id ?? '')
  const [users, setUsers] = useState<{ id: number; name: string; role: string }[]>([])
  const [photos, setPhotos] = useState<{ id: number; filename: string | null; photo_data: string }[]>([])
  const [uploading, setUploading] = useState(false)
  const [closing, setClosing] = useState(false)
  const [closeNotes, setCloseNotes] = useState(ticket.resolution_notes ?? '')
  const [closeLoading, setCloseLoading] = useState(false)

  const { register, handleSubmit } = useForm<FormData>({
    defaultValues: {
      title:            ticket.title,
      description:      ticket.description,
      assigned_to:      ticket.assigned_to,
      priority:         ticket.priority ?? 'Normal',
      resolution_notes: ticket.resolution_notes ?? '',
      phone_number:     ticket.phone_number ?? '',
      employee_number:  ticket.employee_number ?? '',
      ext_num:          ticket.ext_num ?? '',
    },
  })

  useEffect(() => {
    api.get<typeof users>('/users').then(r => setUsers(r.data)).catch(() => {})
    api.get<typeof photos>(`/tickets/${ticket.id}/photos`).then(({ data }) => setPhotos(data)).catch(() => {})
  }, [ticket.id])

  const handleAddPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (!files.length) return
    setUploading(true)
    try {
      for (const file of files) {
        const fd = new FormData()
        fd.append('file', file)
        const { data } = await api.post(`/tickets/${ticket.id}/photos`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        setPhotos(p => [...p, data])
      }
    } finally { setUploading(false) }
  }

  const handleDeletePhoto = async (id: number) => {
    await api.delete(`/tickets/ticket-photos/${id}`)
    setPhotos(p => p.filter(ph => ph.id !== id))
  }

  const onSubmit = async (data: FormData) => {
    setLoading(true); setError('')
    try {
      await api.patch(`/tickets/${ticket.id}`, {
        title:            data.title || undefined,
        description:      data.description || undefined,
        assigned_to:      data.assigned_to || undefined,
        priority:         data.priority || undefined,
        resolution_notes: data.resolution_notes || undefined,
        approval_required: approvalOn,
        approval_requested_from_id: approvalOn && approverId ? Number(approverId) : undefined,
        phone_number:     data.phone_number || undefined,
        employee_number:  data.employee_number || undefined,
        ext_num:          data.ext_num || undefined,
      })
      onSaved(); onClose()
    } catch (e: any) {
      setError(e.response?.data?.detail ?? 'Failed to save')
    } finally { setLoading(false) }
  }

  const handleClose = async () => {
    setCloseLoading(true); setError('')
    try {
      await api.patch(`/tickets/${ticket.id}/close`, { resolution_notes: closeNotes })
      onSaved(); onClose()
    } catch (e: any) {
      setError(e.response?.data?.detail ?? 'Failed to close ticket')
    } finally { setCloseLoading(false) }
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

          {/* Contact info */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Phone</label>
              <input {...register('phone_number')} placeholder="05X-XXX-XXXX" className="input text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Ext.</label>
              <input {...register('ext_num')} placeholder="1234" className="input text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Emp. #</label>
              <input {...register('employee_number')} placeholder="EMP-001" className="input text-sm" />
            </div>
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

          {/* Approval toggle */}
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

          {/* Resolution notes (if ticket is already closed) */}
          {ticket.status === 'Closed' && (
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Resolution Notes</label>
              <textarea {...register('resolution_notes')} rows={3} className="input resize-none text-sm" />
            </div>
          )}

          {/* Attachments */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-medium text-muted">Attachments</label>
              <label className="flex items-center gap-1.5 text-xs text-muted hover:text-accent cursor-pointer transition-colors">
                <Paperclip className="w-3.5 h-3.5" />
                {uploading ? 'Uploading…' : 'Add files'}
                <input type="file" multiple accept="image/*,.pdf,image/heic,image/heif" className="hidden" onChange={handleAddPhoto} />
              </label>
            </div>
            {photos.length === 0 ? (
              <p className="text-muted-2 text-xs">No attachments</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {photos.map(ph => (
                  <div key={ph.id} className="relative group">
                    {ph.photo_data.startsWith('data:image') ? (
                      <img src={ph.photo_data} alt={ph.filename ?? 'attachment'} className="w-full h-20 object-cover rounded-lg border border-border" />
                    ) : (
                      <div className="w-full h-20 flex items-center justify-center rounded-lg border border-border bg-surface-2 text-muted text-xs">
                        PDF
                      </div>
                    )}
                    <div className="absolute inset-0 flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100 bg-black/50 rounded-lg transition-opacity">
                      <a href={ph.photo_data} download={ph.filename ?? 'attachment'} className="p-1.5 bg-surface rounded-lg text-primary hover:text-accent" title="Download">↓</a>
                      {isEditor && (
                        <button type="button" onClick={() => handleDeletePhoto(ph.id)} className="p-1.5 bg-surface rounded-lg text-muted hover:text-red-400" title="Delete">×</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-ghost flex-1 border border-border">Cancel</button>
            <button type="submit" disabled={loading} className="btn-primary flex-1 flex items-center justify-center gap-2">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>

        {/* Close Ticket — privileged users only, open tickets only */}
        {isPrivileged && ticket.status === 'Open' && (
          <div className="mt-4 pt-4 border-t border-border">
            {!closing ? (
              <button
                type="button"
                onClick={() => setClosing(true)}
                className="w-full py-2 text-sm font-medium text-red-400 border border-red-500/30 rounded-xl hover:bg-red-500/10 transition-colors"
              >
                Close Ticket
              </button>
            ) : (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-muted">Resolution Notes</label>
                <textarea
                  value={closeNotes}
                  onChange={e => setCloseNotes(e.target.value)}
                  rows={3}
                  placeholder="Describe how the issue was resolved…"
                  className="input resize-none text-sm w-full"
                />
                <div className="flex gap-2">
                  <button type="button" onClick={() => setClosing(false)} className="btn-ghost flex-1 border border-border text-sm">
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    disabled={closeLoading}
                    className="flex-1 py-2 text-sm font-medium text-red-400 border border-red-500/50 bg-red-500/8 hover:bg-red-500/15 rounded-xl flex items-center justify-center gap-2 transition-colors"
                  >
                    {closeLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                    {closeLoading ? 'Closing…' : 'Confirm Close'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
