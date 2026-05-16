import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { X, Loader2 } from 'lucide-react'
import api from '../lib/api'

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
  ext_num: string | null
  employee_num: string | null
  ip_address: string | null
  assigned_user: { id: number; name: string; email: string } | null
}

interface FormData {
  location: string; device_name: string; brand: string; model: string
  serial_number: string; has_laptop: boolean; has_pc: boolean
  lp_os: string; pc_os: string; screen_count: number
  ext_num: string; employee_num: string; ip_address: string
  user_email: string
}

export default function EditDeviceModal({ device, onClose, onSaved }: { device: Device; onClose: () => void; onSaved: () => void }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { register, handleSubmit } = useForm<FormData>({
    defaultValues: {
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
    },
  })

  const onSubmit = async (data: FormData) => {
    setLoading(true); setError('')
    try {
      await api.patch(`/devices/${device.id}`, {
        ...data,
        screen_count:  Number(data.screen_count) || 0,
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
