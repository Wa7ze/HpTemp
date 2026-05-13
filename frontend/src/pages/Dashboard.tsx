import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import StatCard from '../components/StatCard'
import UploadZone from '../components/UploadZone'
import { Monitor, Users, TicketCheck, Laptop, ArrowRight } from 'lucide-react'
import api from '../lib/api'

interface Stats {
  total_devices: number
  total_users: number
  open_tickets: number
  laptops: number
  desktops: number
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [uploadKey, setUploadKey] = useState(0)
  const navigate = useNavigate()

  const loadStats = () =>
    api.get<Stats>('/devices/stats').then(({ data }) => setStats(data))

  useEffect(() => { loadStats() }, [uploadKey])

  return (
    <Layout title="Dashboard" subtitle="Overview and inventory import">
      {/* Stats row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard
          label="Total Devices"
          value={stats?.total_devices ?? '—'}
          icon={<Monitor className="w-5 h-5 text-white" />}
          accent
          sub={`${stats?.laptops ?? 0} laptops · ${stats?.desktops ?? 0} desktops`}
        />
        <StatCard
          label="Employees"
          value={stats?.total_users ?? '—'}
          icon={<Users className="w-4 h-4 text-muted" />}
          sub="registered in system"
        />
        <StatCard
          label="Open Tickets"
          value={stats?.open_tickets ?? '—'}
          icon={<TicketCheck className="w-4 h-4 text-muted" />}
          sub="awaiting resolution"
        />
        <StatCard
          label="Laptops"
          value={stats?.laptops ?? '—'}
          icon={<Laptop className="w-4 h-4 text-muted" />}
          sub={`${stats?.desktops ?? 0} desktops`}
        />
      </div>

      {/* Upload */}
      <div className="mb-8">
        <h2 className="font-semibold text-primary mb-1">Import Inventory</h2>
        <p className="text-muted text-xs mb-3">
          Upload an Excel file with device and network sheets. Merges by employee name automatically.
        </p>
        <UploadZone onSuccess={() => setUploadKey((k) => k + 1)} />
      </div>

      {/* Go to Inventory */}
      <button
        onClick={() => navigate('/inventory')}
        className="w-full card p-4 flex items-center justify-between hover:border-accent/30 hover:bg-surface-2/50 transition-all duration-200 group text-left"
      >
        <div>
          <p className="text-primary font-medium text-sm">View Full Inventory</p>
          <p className="text-muted text-xs mt-0.5">Search, filter and edit all device records</p>
        </div>
        <ArrowRight className="w-4 h-4 text-muted group-hover:text-accent group-hover:translate-x-1 transition-all duration-150" />
      </button>
    </Layout>
  )
}
