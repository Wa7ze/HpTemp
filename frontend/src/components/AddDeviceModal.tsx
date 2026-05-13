import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { X, Loader2 } from 'lucide-react'
import api from '../lib/api'

interface FormData {
  employee_name: string
  location: string
  device_name: string
  brand: string
  model: string
  serial_number: string
  has_laptop: boolean
  has_pc: boolean
  lp_os: string
  pc_os: string
  screen_count: number
}

export default function AddDeviceModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    defaultValues: { has_laptop: false, has_pc: false, screen_count: 0 },
  })

  const onSubmit = async (data: FormData) => {
    setLoading(true); setError('')
    try {
      await api.post('/devices', {
        ...data,
        screen_count: Number(data.screen_count) || 0,
        location:      data.location      || null,
        device_name:   data.device_name   || null,
        brand:         data.brand         || null,
        model:         data.model         || null,
        serial_number: data.serial_number || null,
        lp_os:         data.lp_os         || null,
        pc_os:         data.pc_os         || null,
      })
      onSaved(); onClose()
    } catch (e: any) {
      setError(e.response?.data?.detail ?? 'Failed to create record')
    } finally { setLoading(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="card w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-lg font-semibold text-primary">Add Device Record</h2>
            <p className="text-muted text-xs mt-0.5">Creates a new employee + device entry</p>
          </div>
          <button onClick={onClose} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
        </div>

        {error && <p className="text-red-400 text-sm mb-4 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">{error}</p>}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-muted mb-1">Employee Name *</label>
              <input {...register('employee_name', { required: true })} placeholder="John Doe" className="input text-sm" />
              {errors.employee_name && <p className="text-red-400 text-xs mt-1">Required</p>}
            </div>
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
          </div>

          {/* Device types */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="card p-3 space-y-2">
              <div className="flex items-center gap-2">
                <input type="checkbox" {...register('has_laptop')} id="add_lp" className="accent-[#FF9550]" />
                <label htmlFor="add_lp" className="text-sm text-primary font-medium">Has Laptop</label>
              </div>
              <div>
                <label className="block text-xs text-muted mb-1">Laptop OS</label>
                <input {...register('lp_os')} placeholder="Windows-11" className="input text-xs py-1.5" />
              </div>
            </div>
            <div className="card p-3 space-y-2">
              <div className="flex items-center gap-2">
                <input type="checkbox" {...register('has_pc')} id="add_pc" className="accent-[#FF9550]" />
                <label htmlFor="add_pc" className="text-sm text-primary font-medium">Has Desktop PC</label>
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
              {loading ? 'Creating…' : 'Create Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
