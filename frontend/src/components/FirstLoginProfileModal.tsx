import { useState, useEffect } from 'react'
import { Loader2, User2, X } from 'lucide-react'
import api from '../lib/api'

interface DeviceInfo {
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
}

interface Props {
  userName: string
  userEmail: string
  onDone: (updatedUser?: { name: string; email: string }) => void
}

export default function FirstLoginProfileModal({ userName, userEmail, onDone }: Props) {
  const [name, setName] = useState(userName)
  const [email, setEmail] = useState(userEmail)
  const [extNum, setExtNum] = useState('')
  const [empNum, setEmpNum] = useState('')
  const [ipAddress, setIpAddress] = useState('')
  const [device, setDevice] = useState<DeviceInfo | null>(null)
  const [empNumEditable, setEmpNumEditable] = useState(false)
  const [loading, setLoading] = useState(false)
  const [fetching, setFetching] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get<DeviceInfo[]>('/devices/my')
      .then(({ data }) => {
        const d = data[0] ?? null
        setDevice(d)
        setExtNum(d?.ext_num ?? '')
        setEmpNum(d?.employee_num ?? '')
        setIpAddress(d?.ip_address ?? '')
        setEmpNumEditable(!d?.employee_num)
      })
      .catch(() => {})
      .finally(() => setFetching(false))
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true); setError('')
    try {
      const payload: Record<string, any> = {
        is_first_login: true,
      }
      if (name.trim() !== userName) payload.name = name.trim()
      if (email.trim() !== userEmail) payload.email = email.trim()
      if (extNum.trim() !== (device?.ext_num ?? '')) payload.ext_num = extNum.trim()
      if (empNumEditable && empNum.trim()) payload.employee_num = empNum.trim()
      if (ipAddress.trim() !== (device?.ip_address ?? '')) payload.ip_address = ipAddress.trim()

      await api.patch('/users/me/profile', payload)
      onDone({ name: name.trim() || userName, email: email.trim() || userEmail })
    } catch (e: any) {
      setError(e.response?.data?.detail ?? 'Failed to update profile')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="card w-full max-w-md p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-accent/15 flex items-center justify-center">
              <User2 className="w-4.5 h-4.5 text-accent" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-primary">Update Your Info</h2>
              <p className="text-muted text-xs">Review and update your details</p>
            </div>
          </div>
          <button onClick={() => onDone()} className="btn-ghost p-1.5 text-muted hover:text-primary">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Full Name</label>
              <input value={name} onChange={e => setName(e.target.value)}
                className="input text-sm w-full" placeholder="Your name" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Email</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                className="input text-sm w-full" placeholder="email@alessa.com.sa" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Extension No.</label>
              <input value={extNum} onChange={e => setExtNum(e.target.value)}
                className="input text-sm w-full" placeholder="1234" />
            </div>
            <div>
              <label className={`block text-xs font-medium mb-1 ${empNumEditable ? 'text-muted' : 'text-muted/50'}`}>
                Employee No. {!empNumEditable && <span className="text-[10px]">(already set)</span>}
              </label>
              <input value={empNum} onChange={e => setEmpNum(e.target.value)}
                disabled={!empNumEditable}
                className={`input text-sm w-full ${!empNumEditable ? 'opacity-50 cursor-not-allowed' : ''}`}
                placeholder="EMP-001" />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-muted mb-1">IP Address</label>
              <input value={ipAddress} onChange={e => setIpAddress(e.target.value)}
                className="input text-sm w-full" placeholder="192.168.1.100" />
            </div>
          </div>

          {/* Device info — read-only */}
          {fetching ? (
            <div className="flex justify-center py-4">
              <div className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" />
            </div>
          ) : device ? (
            <div className="card p-3 space-y-2">
              <p className="text-xs font-medium text-muted mb-2">Your Assigned Device (read-only)</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                {device.brand && <span className="text-muted">Brand: <span className="text-primary">{device.brand}</span></span>}
                {device.model && <span className="text-muted">Model: <span className="text-primary">{device.model}</span></span>}
                {device.device_name && <span className="text-muted">PC Name: <span className="text-primary font-mono">{device.device_name}</span></span>}
                {device.serial_number && <span className="text-muted">Serial: <span className="text-primary font-mono">{device.serial_number}</span></span>}
                {device.lp_os && <span className="text-muted">LP OS: <span className="text-primary">{device.lp_os}</span></span>}
                {device.pc_os && <span className="text-muted">PC OS: <span className="text-primary">{device.pc_os}</span></span>}
              </div>
            </div>
          ) : null}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={() => onDone()}
              className="btn-ghost flex-1 border border-border text-sm">
              Skip
            </button>
            <button type="submit" disabled={loading}
              className="btn-primary flex-1 flex items-center justify-center gap-2 text-sm">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
