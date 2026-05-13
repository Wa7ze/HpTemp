interface StatCardProps {
  label: string
  value: number | string
  icon: React.ReactNode
  accent?: boolean
  sub?: string
}

export default function StatCard({ label, value, icon, accent = false, sub }: StatCardProps) {
  return (
    <div className={`card p-5 flex items-center gap-4 ${accent ? 'border-accent/30 bg-accent/5' : ''}`}>
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${accent ? 'bg-accent-gradient shadow-glow-sm' : 'bg-surface-2 border border-border'}`}>
        {icon}
      </div>
      <div>
        <p className="text-muted text-xs font-medium uppercase tracking-wide">{label}</p>
        <p className={`text-2xl font-bold mt-0.5 ${accent ? 'text-accent' : 'text-primary'}`}>{value}</p>
        {sub && <p className="text-muted text-xs mt-0.5">{sub}</p>}
      </div>
    </div>
  )
}
