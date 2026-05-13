import { useCallback, useState } from 'react'
import { useDropzone } from 'react-dropzone'
import { Upload, FileSpreadsheet, CheckCircle, AlertCircle, Loader2, X, RefreshCw } from 'lucide-react'
import api from '../lib/api'

interface UploadResult {
  users_created: number
  devices_updated: number
  errors: string[]
  columns_found: string[]
}

interface Props {
  onSuccess: () => void
}

export default function UploadZone({ onSuccess }: Props) {
  const [uploading, setUploading] = useState(false)
  const [result, setResult] = useState<UploadResult | null>(null)
  const [error, setError] = useState('')
  const [fresh, setFresh] = useState(false)

  const onDrop = useCallback(async (accepted: File[]) => {
    if (!accepted.length) return
    setUploading(true)
    setResult(null)
    setError('')

    const formData = new FormData()
    formData.append('file', accepted[0])

    try {
      const { data } = await api.post<UploadResult>(
        `/upload/excel${fresh ? '?fresh=true' : ''}`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      )
      setResult(data)
      onSuccess()
    } catch (err: any) {
      setError(err.response?.data?.detail ?? 'Upload failed. Please try again.')
    } finally {
      setUploading(false)
    }
  }, [onSuccess, fresh])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
      'application/vnd.ms-excel': ['.xls'],
    },
    multiple: false,
    disabled: uploading,
  })

  return (
    <div className="space-y-3">
      {/* Replace-all toggle */}
      <label className="flex items-center gap-2.5 cursor-pointer select-none w-fit group">
        <div
          onClick={() => setFresh(f => !f)}
          className={`relative w-9 h-5 rounded-full transition-colors ${
            fresh ? 'bg-red-500/70' : 'bg-surface-2 border border-border'
          }`}
        >
          <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
            fresh ? 'translate-x-4' : 'translate-x-0.5'
          }`} />
        </div>
        <span className={`text-xs font-medium transition-colors ${fresh ? 'text-red-400' : 'text-muted group-hover:text-primary'}`}>
          {fresh ? 'Replace all data — existing employees & devices will be deleted' : 'Merge with existing data'}
        </span>
      </label>

      {/* Drop zone */}
      <div
        {...getRootProps()}
        className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all duration-200 ${
          isDragActive
            ? 'border-accent bg-accent/10 shadow-glow'
            : fresh
            ? 'border-red-500/40 hover:border-red-500/60 hover:bg-red-500/5'
            : 'border-border hover:border-accent/50 hover:bg-surface-2'
        } ${uploading ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        <input {...getInputProps()} />
        <div className="flex flex-col items-center gap-3">
          {uploading ? (
            <Loader2 className="w-10 h-10 text-accent animate-spin" />
          ) : isDragActive ? (
            <Upload className="w-10 h-10 text-accent" />
          ) : fresh ? (
            <RefreshCw className="w-10 h-10 text-red-400/70" />
          ) : (
            <FileSpreadsheet className="w-10 h-10 text-muted" />
          )}
          <div>
            <p className="text-primary font-medium text-sm">
              {uploading
                ? 'Processing Excel file…'
                : isDragActive
                ? 'Drop it here'
                : fresh
                ? 'Drag & drop to wipe & re-import'
                : 'Drag & drop Excel file'}
            </p>
            <p className="text-muted text-xs mt-0.5">
              {uploading
                ? 'Merging inventory data into database'
                : 'or click to browse — .xlsx / .xls'}
            </p>
          </div>
        </div>
      </div>

      {/* Success */}
      {result && (
        <div className="card p-4 border-emerald-500/20 bg-emerald-500/5">
          <div className="flex items-start gap-3">
            <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-emerald-400 font-medium text-sm">Import successful</p>
              <p className="text-muted text-xs mt-1">
                {result.users_created} new employees · {result.devices_updated} devices updated
              </p>
              {result.columns_found.length > 0 && (
                <details className="mt-2">
                  <summary className="text-muted text-xs cursor-pointer hover:text-primary select-none">
                    {result.columns_found.length} columns detected — click to verify
                  </summary>
                  <ul className="mt-1 space-y-0.5 pl-2">
                    {result.columns_found.map((c, i) => (
                      <li key={i} className="text-accent/80 text-xs font-mono">{c}</li>
                    ))}
                  </ul>
                </details>
              )}
              {result.errors.filter(e => e).length > 0 && (
                <ul className="mt-2 space-y-0.5">
                  {result.errors.filter(e => e).map((e, i) => (
                    <li key={i} className="text-yellow-400 text-xs">{e}</li>
                  ))}
                </ul>
              )}
            </div>
            <button onClick={() => setResult(null)} className="text-muted hover:text-primary">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="card p-4 border-red-500/20 bg-red-500/5">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <p className="text-red-400 text-sm flex-1">{error}</p>
            <button onClick={() => setError('')} className="text-muted hover:text-primary">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
