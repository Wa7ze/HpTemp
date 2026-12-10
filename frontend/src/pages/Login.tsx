import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { Monitor, Loader2, Eye } from 'lucide-react'
import { landingPath } from '../lib/roles'
import { permissionsOf } from '../lib/permissions'
import { errorMessage } from '../lib/api'
import { useLang } from '../i18n'
import { Field, FormError, PasswordInput } from '../components/ui/form'
import LanguageToggle from '../components/LanguageToggle'

// The preview (mock backend + every page) is only downloaded if someone opens it
const DemoPreview = lazy(() => import('../demo/DemoPreview'))

export default function Login() {
  const { login } = useAuth()
  const { t } = useLang()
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
      const raf = requestAnimationFrame(() => requestAnimationFrame(() => setPreviewVisible(true)))
      return () => cancelAnimationFrame(raf)
    }
    setPreviewVisible(false)
    const tm = setTimeout(() => setPreviewMounted(false), 500)
    return () => clearTimeout(tm)
  }, [previewOpen])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const loggedInUser = await login(email, password)
      // Full page redirect so localStorage is read fresh on mount — no state timing issues
      window.location.href = landingPath(permissionsOf(loggedInUser))
    } catch (err: any) {
      setError(err?.response?.status === 401 ? t('login.invalid') : errorMessage(err, 'login.invalid'))
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-1/4 start-1/3 w-[480px] h-[480px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(255,149,80,0.08) 0%, transparent 70%)', filter: 'blur(48px)' }} />
      <div className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: 'linear-gradient(rgba(255,180,100,1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,180,100,1) 1px, transparent 1px)',
          backgroundSize: '48px 48px', opacity: 0.025,
        }} />

      {/* Top bar: language + preview toggle */}
      <div className="fixed top-4 end-4 z-50 flex items-center gap-2">
        <LanguageToggle compact />
        <button type="button" onClick={() => setPreviewOpen(o => !o)} aria-pressed={previewOpen}
          className="flex items-center gap-2.5 ps-3 pe-2 h-9 rounded-full text-sm font-medium bg-surface/80 border border-border shadow-card hover:border-accent/40 transition-colors">
          <Eye className={`w-4 h-4 transition-colors ${previewOpen ? 'text-accent' : 'text-muted'}`} />
          <span className={previewOpen ? 'text-primary' : 'text-muted'}>{t('login.preview')}</span>
          <span className={`relative w-9 h-5 rounded-full transition-colors duration-300 ${previewOpen ? 'bg-accent' : 'bg-surface-3 border border-border-2'}`}>
            <span className={`absolute top-0.5 start-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-300 ${previewOpen ? 'translate-x-4 rtl:-translate-x-4' : ''}`} />
          </span>
        </button>
      </div>

      {previewMounted && (
        <Suspense fallback={null}>
          <DemoPreview visible={previewVisible} onClose={closePreview} />
        </Suspense>
      )}

      <div
        className={`w-full max-w-md relative z-10 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          previewOpen ? 'translate-x-[60vw] rtl:-translate-x-[60vw] opacity-0 pointer-events-none' : ''}`}
        aria-hidden={previewOpen}
      >
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-accent-gradient flex items-center justify-center mb-4 shadow-[0_8px_28px_rgba(224,120,48,0.35)]">
            <Monitor className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-primary">{t('app.name')}</h1>
          <p className="text-muted text-sm mt-1">{t('login.tagline')}</p>
        </div>

        <div className="card p-6 sm:p-8">
          <h2 className="text-xl font-semibold text-primary">{t('login.welcome')}</h2>
          <p className="text-muted text-sm mt-1 mb-6">{t('login.subtitle')}</p>

          <form onSubmit={handleSubmit} className="space-y-5">
            <FormError message={error} />
            <Field label={t('login.username')}>
              <input type="text" value={email} onChange={e => setEmail(e.target.value)} placeholder="Admin"
                required className="input h-11" autoComplete="username" dir="ltr" autoFocus />
            </Field>
            <Field label={t('login.password')}>
              <PasswordInput value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••"
                required className="h-11" autoComplete="current-password" />
            </Field>
            <button type="submit" disabled={loading} className="btn-primary w-full h-11">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? t('login.signingIn') : t('login.signIn')}
            </button>
          </form>
        </div>

        <p className="text-center text-muted text-xs mt-5 opacity-50">{t('login.footer')}</p>
      </div>
    </div>
  )
}
