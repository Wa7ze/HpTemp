import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { Monitor, Loader2, AlertCircle, Eye } from 'lucide-react'
import { landingPath } from '../lib/roles'
import DemoPreview from '../demo/DemoPreview'

export default function Login() {
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Interactive preview: mounted while open (plus its exit animation), then removed
  // so the real sign-in never goes through the mock backend.
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewMounted, setPreviewMounted] = useState(false)
  const [previewVisible, setPreviewVisible] = useState(false)
  const closePreview = useCallback(() => setPreviewOpen(false), [])

  useEffect(() => {
    if (previewOpen) {
      setPreviewMounted(true)
      // Let the panel render off-screen first so it can slide in
      const raf = requestAnimationFrame(() => requestAnimationFrame(() => setPreviewVisible(true)))
      return () => cancelAnimationFrame(raf)
    }
    setPreviewVisible(false)
    const t = setTimeout(() => setPreviewMounted(false), 500)
    return () => clearTimeout(t)
  }, [previewOpen])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const loggedInUser = await login(email, password)
      // Full page redirect so localStorage is read fresh on mount — no state timing issues
      window.location.href = landingPath(loggedInUser.role)
    } catch {
      setError('Invalid credentials. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    /* No solid bg — the fixed html gradient shows through */
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden">

      {/* Extra ambient orbs on the login page */}
      <div className="absolute top-1/4 left-1/3 w-[480px] h-[480px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(255,149,80,0.08) 0%, transparent 70%)', filter: 'blur(48px)' }} />
      <div className="absolute bottom-1/4 right-1/3 w-72 h-72 rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(170,110,50,0.07) 0%, transparent 70%)', filter: 'blur(36px)' }} />

      {/* Warm grid overlay */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: 'linear-gradient(rgba(255,180,100,1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,180,100,1) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          opacity: 0.025,
        }}
      />

      {/* Preview toggle — top right */}
      <button
        type="button"
        onClick={() => setPreviewOpen(o => !o)}
        aria-pressed={previewOpen}
        className="fixed top-4 right-4 z-50 flex items-center gap-2.5 pl-3 pr-2 py-1.5 rounded-full text-sm font-medium
                   bg-surface/80 border border-border backdrop-blur-md shadow-card hover:border-accent/40 transition-colors"
      >
        <Eye className={`w-4 h-4 transition-colors ${previewOpen ? 'text-accent' : 'text-muted'}`} />
        <span className={previewOpen ? 'text-primary' : 'text-muted'}>Preview</span>
        <span className={`relative w-9 h-5 rounded-full transition-colors duration-300 ${previewOpen ? 'bg-accent' : 'bg-surface-3 border border-border-2'}`}>
          <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-300 ${previewOpen ? 'translate-x-4' : ''}`} />
        </span>
      </button>

      {previewMounted && <DemoPreview visible={previewVisible} onClose={closePreview} />}

      <div
        className={`w-full max-w-md relative z-10 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          previewOpen ? 'translate-x-[60vw] opacity-0 pointer-events-none' : ''
        }`}
        aria-hidden={previewOpen}
      >
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-accent-gradient flex items-center justify-center shadow-glow mb-4">
            <Monitor className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-primary tracking-tight">IT Portal</h1>
          <p className="text-muted text-sm mt-1">Inventory & Helpdesk System</p>
        </div>

        {/* Card */}
        <div className="card p-8">
          <h2 className="text-xl font-semibold text-primary mb-1">Welcome back</h2>
          <p className="text-muted text-sm mb-6">Sign in to your account to continue</p>

          {error && (
            <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 text-red-400 px-4 py-3 rounded-xl mb-5 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-muted mb-1.5">Username or Email</label>
              <input
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Admin"
                required
                className="input"
                autoComplete="username"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-muted mb-1.5">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="input"
              />
            </div>

            <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2 mt-2">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        </div>

        <p className="text-center text-muted text-xs mt-5 opacity-40">Alessa IT Department · Internal System</p>
      </div>
    </div>
  )
}
