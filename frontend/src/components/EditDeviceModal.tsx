import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { X, Loader2, Paperclip, Trash2, AlertTriangle } from 'lucide-react'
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
  assigned_user: { id: number; name: string; email: string; role?: string } | null
}

interface DeviceFormData {
  site: string; location: string; device_name: string; brand: string; model: string
  serial_number: string; has_laptop: boolean; has_pc: boolean
  lp_os: string; pc_os: string; screen_count: number
  ext_num: string; employee_num: string; ip_address: string
  user_email: string; user_role: string
}

export default function EditDeviceModal({ device, onClose, onSaved, onDeleted, canDelete, sites }: {
  device: Device; onClose: () => void; onSaved: () => void; onDeleted?: () => void; canDelete?: boolean
  sites?: string[]
}) {
  const { isAdmin } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [photos, setPhotos] = useState<{ id: number; filename: string | null; photo_data: string }[]>([])
  const [uploading, setUploading] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  const { register, handleSubmit } = useForm<DeviceFormData>({
    defaultValues: {
      site:          device.site          ?? '',
      location:      device.location      ?? '',
      device_name:   device.device_name   ?? '',
      brand:         device.brand         ?? '',
      model:         device.model         ?? '',
      serial_number: device.serial_number ?? '',
      has_laptop:    device.has_laptop,
      has_pc:        device.has_pc,
      lp_os:         device.lp_os         ?? '',
      pc_os:         device.pc_os         ?? '',
      screen_count:  device.screen_count,
      ext_num:       device.ext_num       ?? '',
      employee_num:  device.employee_num  ?? '',
      ip_address:    device.ip_address    ?? '',
      user_email:    device.assigned_user?.email ?? '',
      user_role:     device.assigned_user?.role  ?? 'Employee',
    },
  })

  useEffect(() => {
    api.get<typeof photos>(`/devices/${device.id}/photos`)
      .then(({ data }) => setPhotos(data))
      .catch(() => {})
  }, [device.id])

  const handleAddPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (!files.length) return
    setUploading(true)
    try {
      for (const file of files) {
        const fd = new FormData()
        fd.append('file', file)
        const { data } = await api.post(`/devices/${device.id}/photos`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        setPhotos(p => [...p, data])
      }
    } finally { setUploading(false) }
  }

  const handleDeletePhoto = async (id: number) => {
    await api.delete(`/devices/photos/${id}`)
    setPhotos(p => p.filter(ph => ph.id !== id))
  }

  const handleDelete = async () => {
    if (!device.assigned_user) return
    setDeleting(true); setDeleteError('')
    try {
      await api.delete(`/users/${device.assigned_user.id}`)
      onDeleted?.()
    } catch (e: any) {
      setDeleteError(e.response?.data?.detail ?? 'Failed to delete user')
    } finally { setDeleting(false) }
  }

  const onSubmit = async (data: DeviceFormData) => {
    setLoading(true); setError('')
    try {
      await api.patch(`/devices/${device.id}`, {
        ...data,
        screen_count:  Number(data.screen_count) || 0,
        site:          data.site          || null,
        location:      data.location      || null,
        device_name:   data.device_name   || null,
        brand:         data.brand         || null,
        model:         data.model         || null,
        serial_number: data.serial_number || null,
        lp_os:         data.lp_os         || null,
        pc_os:         data.pc_os         || null,
        ext_num:       data.ext_num       || null,
        employee_num:  data.employee_num  || null,
        ip_address:    data.ip_address    || null,
      })
      // Update email separately if changed and user exists
      const newEmail = data.user_email.trim()
      if (device.assigned_user && newEmail && newEmail !== device.assigned_user.email) {
        await api.patch(`/users/${device.assigned_user.id}`, { email: newEmail })
      }
      // Update role separately if changed and user exists
      const newRole = data.user_role.trim()
      if (device.assigned_user && newRole && newRole !== device.assigned_user.role) {
        await api.patch(`/users/${device.assigned_user.id}`, { role: newRole })
      }
      onSaved(); onClose()
    } catch (e: any) {
      setError(e.response?.data?.detail ?? 'Failed to save')
    } finally { setLoading(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="card w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-lg font-semibold text-primary">Edit Device</h2>
            <p className="text-muted text-xs mt-0.5">{device.assigned_user?.name ?? 'Unassigned'}</p>
          </div>
          <button onClick={onClose} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
        </div>

        {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Employee email — full width */}
          {device.assigned_user && (
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Employee Email</label>
              <input {...register('user_email')} type="email" placeholder="email@alessa.com.sa" className="input text-sm" />
            </div>
          )}

          {/* User Type (role) */}
          {device.assigned_user && (
            <div>
              <label className="block text-xs font-medium text-muted mb-1">User Type</label>
              <select {...register('user_role')} className="input text-sm">
                <option value="Employee">Employee</option>
                <option value="IT Support">IT Support</option>
                <option value="Network">Network</option>
                <option value="Odoo">Odoo</option>
                <option value="ERP">ERP</option>
              </select>
            </div>
          )}

          {/* Site */}
          {sites && sites.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Site</label>
              <select {...register('site')} className="input text-sm">
                <option value="">— None —</option>
                {sites.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Location</label>
              <input {...register('location')} placeholder="RYD-SC" className="input text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Device Name</label>
              <input {...register('device_name')} placeholder="RYD-SC-XXXX" className="input text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Brand</label>
              <input {...register('brand')} placeholder="THINKPAD" className="input text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Model</label>
              <input {...register('model')} placeholder="E16 GEN 3" className="input text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Serial Number</label>
              <input {...register('serial_number')} placeholder="PF-5LVK9L" className="input text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Screens</label>
              <input type="number" {...register('screen_count')} min={0} max={4} className="input text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Employee No.</label>
              <input {...register('employee_num')} placeholder="EMP-001" className="input text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Ext. Number</label>
              <input {...register('ext_num')} placeholder="1234" className="input text-sm" />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-muted mb-1">IP Address</label>
              <input {...register('ip_address')} placeholder="192.168.1.100" className="input text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="card p-3 space-y-2">
              <div className="flex items-center gap-2">
                <input type="checkbox" {...register('has_laptop')} id="edit_lp" className="accent-[#FF9550]" />
                <label htmlFor="edit_lp" className="text-sm text-primary font-medium">Has Laptop</label>
              </div>
              <div>
                <label className="block text-xs text-muted mb-1">Laptop OS</label>
                <input {...register('lp_os')} placeholder="Windows-11" className="input text-xs py-1.5" />
              </div>
            </div>
            <div className="card p-3 space-y-2">
              <div className="flex items-center gap-2">
                <input type="checkbox" {...register('has_pc')} id="edit_pc" className="accent-[#FF9550]" />
                <label htmlFor="edit_pc" className="text-sm text-primary font-medium">Has Desktop PC</label>
              </div>
              <div>
                <label className="block text-xs text-muted mb-1">PC OS</label>
                <input {...register('pc_os')} placeholder="Windows-10" className="input text-xs py-1.5" />
              </div>
            </div>
          </div>

          {/* Documents */}
          <div className="pt-1">
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-medium text-muted">Signed Documents</label>
              <label className="flex items-center gap-1.5 text-xs text-muted hover:text-accent cursor-pointer transition-colors">
                <Paperclip className="w-3.5 h-3.5" />
                {uploading ? 'Uploading…' : 'Add files'}
                <input type="file" multiple accept="image/*,.pdf" className="hidden" onChange={handleAddPhoto} />
              </label>
            </div>
            {photos.length === 0 ? (
              <p className="text-muted-2 text-xs">No documents attached</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {photos.map(ph => (
                  <div key={ph.id} className="relative group">
                    {ph.photo_data.startsWith('data:image') ? (
                      <img src={ph.photo_data} alt={ph.filename ?? 'doc'} className="w-full h-20 object-cover rounded-lg border border-border" />
                    ) : (
                      <div className="w-full h-20 flex items-center justify-center rounded-lg border border-border bg-surface-2 text-muted text-xs">
                        PDF
                      </div>
                    )}
                    <div className="absolute inset-0 flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100 bg-black/50 rounded-lg transition-opacity">
                      <a href={ph.photo_data} download={ph.filename ?? 'document'} className="p-1.5 bg-surface rounded-lg text-primary hover:text-accent" title="Download">↓</a>
                      <button type="button" onClick={() => handleDeletePhoto(ph.id)} className="p-1.5 bg-surface rounded-lg text-muted hover:text-red-400" title="Delete">×</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Delete user — inventory managers only */}
          {canDelete && device.assigned_user && (
            <div className="pt-2 border-t border-border">
              {!confirmDelete ? (
                <button type="button" onClick={() => setConfirmDelete(true)}
                  className="flex items-center gap-1.5 text-xs text-red-400/70 hover:text-red-400 transition-colors">
                  <Trash2 className="w-3.5 h-3.5" /> Delete User
                </button>
              ) : (
                <div className="card p-3 border-red-500/20 bg-red-500/5 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <p className="text-xs text-red-300">
                      This will permanently delete <strong>{device.assigned_user.name}</strong> and all their tickets. Their device will become unassigned.
                    </p>
                  </div>
                  {deleteError && <p className="text-red-400 text-xs">{deleteError}</p>}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setConfirmDelete(false)}
                      className="btn-ghost text-xs px-3 py-1.5 border border-border flex-1">Cancel</button>
                    <button type="button" onClick={handleDelete} disabled={deleting}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 border border-red-500/30 text-xs transition-colors disabled:opacity-50">
                      {deleting && <Loader2 className="w-3 h-3 animate-spin" />}
                      {deleting ? 'Deleting…' : 'Confirm Delete'}
                    </button>
                  </div>
                </div>
              )}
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
