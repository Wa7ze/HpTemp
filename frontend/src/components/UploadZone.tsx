import { useState } from 'react'
import { FileSpreadsheet, CheckCircle2, RefreshCw, X } from 'lucide-react'
import api, { errorMessage, UPLOAD_TIMEOUT } from '../lib/api'
import { useLang } from '../i18n'
import { FileDrop } from './ui/Files'
import { FormError, Toggle } from './ui/form'

interface UploadResult {
  users_created: number
  devices_updated: number
  errors: string[]
  columns_found: string[]
}

export default function UploadZone({ onSuccess }: { onSuccess: () => void }) {
  const { t } = useLang()
  const [uploading, setUploading] = useState(false)
  const [result, setResult] = useState<UploadResult | null>(null)
  const [error, setError] = useState('')
  const [fresh, setFresh] = useState(false)

  const upload = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    if (!/\.xlsx?$/i.test(file.name)) { setError(t('import.wrongType')); return }
    setUploading(true); setResult(null); setError('')
    const formData = new FormData()
    formData.append('file', file)
    try {
      const { data } = await api.post<UploadResult>(`/upload/excel${fresh ? '?fresh=true' : ''}`, formData, { timeout: UPLOAD_TIMEOUT })
      setResult(data)
      onSuccess()
    } catch (err) {
      setError(errorMessage(err, 'import.failed'))
    } finally {
      setUploading(false)
    }
  }

  const warnings = result?.errors.filter(Boolean) ?? []

  return (
    <div className="space-y-4">
      <Toggle checked={fresh} onChange={setFresh} tone="red"
        label={fresh ? t('import.replaceAll') : t('import.merge')}
        description={fresh ? t('import.replaceAllHint') : t('import.mergeHint')} />

      <FileDrop multiple={false} accept=".xlsx,.xls" onFiles={upload} disabled={uploading} busy={uploading}
        tone={fresh ? 'danger' : 'accent'}
        icon={fresh ? <RefreshCw className="w-9 h-9 text-red-400/70" /> : <FileSpreadsheet className="w-9 h-9 text-muted" />}
        title={uploading ? t('import.processing') : fresh ? t('import.dropReplace') : t('import.drop')}
        hint={uploading ? t('import.processingHint') : t('import.dropHint')} />

      <FormError message={error} />

      {result && (
        <div className="card p-4 border-emerald-500/25" role="status">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-emerald-300 font-medium text-sm">{t('import.success')}</p>
              <p className="text-muted text-xs mt-1 tabular">
                {t('import.summary', { users: result.users_created, devices: result.devices_updated })}
              </p>
              {result.columns_found.length > 0 && (
                <details className="mt-2">
                  <summary className="text-muted text-xs cursor-pointer hover:text-primary select-none">
                    {t('import.columns', { n: result.columns_found.length })}
                  </summary>
                  <ul className="mt-1.5 space-y-0.5 ps-2" dir="ltr">
                    {result.columns_found.map((c, i) => <li key={i} className="text-accent/80 text-xs font-mono">{c}</li>)}
                  </ul>
                </details>
              )}
              {warnings.length > 0 && (
                <ul className="mt-2 space-y-0.5" dir="auto">
                  {warnings.map((e, i) => <li key={i} className="text-amber-300 text-xs">{e}</li>)}
                </ul>
              )}
            </div>
            <button onClick={() => setResult(null)} className="icon-btn w-8 h-8 -m-1" aria-label={t('common.close')}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
