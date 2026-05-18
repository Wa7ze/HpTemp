import { useState, useEffect } from 'react'
import { X, Pencil, Loader2, User2 } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../contexts/AuthContext'

interface UserData {
  id: number
  name: string
  email: string
  role: string
  location: string | null
}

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
  user: UserData
  isAdmin: boolean
  onClose: () => void
}

const ROLE_STYLE: Record<string, string> = {
  'Admin':      'bg-violet-500/15 text-violet-400 border border-violet-500/25',
  'IT Support': 'bg-blue-500/15 text-blue-400 border border-blue-500/25',
  'Network':    'bg-cyan-500/15 text-cyan-400 border border-cyan-500/25',
  'Odoo':       'bg-amber-500/15 text-amber-400 border border-amber-500/25',
  'ERP':        'bg-yellow-500/15 text-yellow-400 border border-yellow-500/25',
  'Employee':   'bg-surface-2 text-muted border border-border',
}

export default function ProfileModal({ user, isAdmin, onClose }: Props) {
  const { setUser } = useAuth()
  const [editing, setEditing] = useState(false)
  const [device, setDevice] = useState<DeviceInfo | null>(null)
  const [name, setName] = useState(user.name)
  const [email, setEmail] = useState(user.email)
  const [extNum, setExtNum] = useState('')
  const [empNum, setEmpNum] = useState('')
  const [ipAddress, setIpAddress] = useState('')
  const [empNumEditable, setEmpNumEditable] = useState(false)
  const [loading, setLoading] = useState(false)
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
  }, [])

  const handleSave = async () => {
    setLoading(true); setError('')
    try {
      const payload: Record<string, any> = { is_first_login: false }
      if (name.trim() !== user.name) payload.name = name.trim()
      if (email.trim() !== user.email) payload.email = email.trim()
      if (extNum.trim() !== (device?.ext_num ?? '')) payload.ext_num = extNum.trim()
      if (empNumEditable && empNum.trim() !== (device?.employee_num ?? '')) payload.employee_num = empNum.trim()
      if (ipAddress.trim() !== (device?.ip_address ?? '')) payload.ip_address = ipAddress.trim()

      const { data } = await api.patch('/users/me/profile', payload)
      setUser({ ...user, name: data.name, email: data.email } as any)
      setEditing(false)
      onClose()
    } catch (e: any) {
      setError(e.response?.data?.detail ?? 'Failed to save')
    } finally {
      setLoading(false)
    }
  }

  const roleStyle = ROLE_STYLE[user.role] ?? 'bg-surface-2 text-muted border border-border'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="card w-full max-w-md p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-base font-semibold text-primary">My Profile</h2>
          <button onClick={onClose} className="btn-ghost p-1.5"><X className="w-5 h-5" /></button>
        </div>

        {/* Avatar + role */}
        <div className="flex items-center gap-4 mb-5">
          <div className="w-14 h-14 rounded-full bg-accent-gradient flex items-center justify-center shadow-glow-sm shrink-0">
            <span className="text-white text-xl font-bold">{user.name.charAt(0).toUpperCase()}</span>
          </div>
          <div>
            <p className="text-primary font-semibold text-base">{user.name}</p>
            <p className="text-muted text-xs mb-1">{user.email}</p>
            <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${roleStyle}`}>{user.role}</span>
          </div>
        </div>

        {error && <p className="text-red-400 text-sm mb-3">{error}</p>}

        {!editing ? (
          <>
            {/* View mode */}
            <div className="space-y-3">
              {device && (
                <div className="card p-3 space-y-2">
                  <p className="text-xs font-medium text-muted">Contact Info</p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    {device.ext_num && <span className="text-muted">Ext: <span className="text-primary">{device.ext_num}</span></span>}
                    {device.employee_num && <span className="text-muted">Emp #: <span className="text-primary">{device.employee_num}</span></span>}
                    {device.ip_address && <span className="text-muted col-span-2">IP: <span className="text-primary font-mono">{device.ip_address}</span></span>}
                  </div>
                </div>
              )}
              {device && (
                <div className="card p-3 space-y-2">
                  <p className="text-xs font-medium text-muted">Assigned Device</p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    {device.brand && <span className="text-muted">Brand: <span className="text-primary">{device.brand}</span></span>}
                    {device.model && <span className="text-muted">Model: <span className="text-primary">{device.model}</span></span>}
                    {device.device_name && <span className="text-muted col-span-2">PC Name: <span className="text-primary font-mono">{device.device_name}</span></span>}
                    {device.serial_number && <span className="text-muted col-span-2">Serial: <span className="text-primary font-mono">{device.serial_number}</span></span>}
                    {device.lp_os && <span className="text-muted">LP OS: <span className="text-primary">{device.lp_os}</span></span>}
                    {device.pc_os && <span className="text-muted">PC OS: <span className="text-primary">{device.pc_os}</span></span>}
                  </div>
                </div>
              )}
            </div>
            {!isAdmin && (
              <button onClick={() => setEditing(true)}
                className="mt-4 flex items-center gap-1.5 btn-ghost border border-border px-4 py-2 text-sm">
                <Pencil className="w-3.5 h-3.5" /> Edit Info
              </button>
            )}
            {isAdmin && (
              <p className="mt-4 text-muted text-xs">Admin profile edits are done through the user management system.</p>
            )}
          </>
        ) : (
          <>
            {/* Edit mode */}
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">Full Name</label>
                  <input value={name} onChange={e => setName(e.target.value)}
                    className="input text-sm w-full" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">Email</label>
                  <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                    className="input text-sm w-full" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">Extension No.</label>
                  <input value={extNum} onChange={e => setExtNum(e.target.value)}
                    className="input text-sm w-full" placeholder="1234" />
                </div>
                <div>
                  <label className={`block text-xs font-medium mb-1 ${empNumEditable ? 'text-muted' : 'text-muted/50'}`}>
                    Employee No. {!empNumEditable && <span className="text-[10px]">(set)</span>}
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
              <p className="text-muted text-xs">Password changes must be done by an admin.</p>
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={() => setEditing(false)} className="btn-ghost flex-1 border border-border text-sm">Cancel</button>
              <button onClick={handleSave} disabled={loading}
                className="btn-primary flex-1 flex items-center justify-center gap-2 text-sm">
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {loading ? 'Saving…' : 'Save'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
