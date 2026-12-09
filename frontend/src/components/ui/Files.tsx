import { useEffect, useMemo, useState } from 'react'
import { UploadCloud, FileText, X, Download, Trash2, Loader2, Maximize2 } from 'lucide-react'
import { useLang } from '../../i18n'
import { useFetchFullPhoto, usePhotos, usePhotoMutations, type PhotoKind } from '../../lib/queries'
import { toast } from '../../lib/toast'
import type { Photo } from '../../lib/types'

// ── Drop zone (click or drag) ────────────────────────────────────────────────
export function FileDrop({ onFiles, accept, multiple = true, disabled, busy, title, hint, icon, tone = 'accent', compact }: {
  onFiles: (files: File[]) => void
  accept?: string
  multiple?: boolean
  disabled?: boolean
  busy?: boolean
  title?: React.ReactNode
  hint?: React.ReactNode
  icon?: React.ReactNode
  tone?: 'accent' | 'danger'
  compact?: boolean
}) {
  const { t } = useLang()
  const [over, setOver] = useState(false)
  const take = (list: FileList | null) => {
    const files = Array.from(list ?? [])
    if (files.length) onFiles(multiple ? files : files.slice(0, 1))
  }
  const ring = over
    ? 'border-accent bg-accent/10'
    : tone === 'danger' ? 'border-red-500/40 hover:border-red-500/60 hover:bg-red-500/5'
    : 'border-border hover:border-accent/50 hover:bg-surface-2/60'
  return (
    <label
      onDragOver={e => { e.preventDefault(); if (!disabled) setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); if (!disabled) take(e.dataTransfer.files) }}
      className={`flex ${compact ? 'flex-row gap-3 px-4 py-3.5' : 'flex-col gap-2 px-6 py-8'} items-center justify-center text-center
        border-2 border-dashed rounded-2xl cursor-pointer transition-colors focus-within:border-accent
        ${ring} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <input type="file" className="sr-only" accept={accept} multiple={multiple} disabled={disabled}
        onChange={e => { take(e.target.files); e.target.value = '' }} />
      {busy ? <Loader2 className={`${compact ? 'w-5 h-5' : 'w-9 h-9'} text-accent animate-spin`} />
        : icon ?? <UploadCloud className={`${compact ? 'w-5 h-5' : 'w-9 h-9'} ${over ? 'text-accent' : 'text-muted'}`} />}
      <span className={compact ? 'text-start' : ''}>
        <span className="block text-sm font-medium text-primary">{title ?? t('files.dropTitle')}</span>
        <span className="block text-xs text-muted mt-0.5">{hint ?? t('files.dropHint')}</span>
      </span>
    </label>
  )
}

const isImage = (f: File) => f.type.startsWith('image/') && !/hei[cf]/i.test(f.type)

// ── Files chosen but not uploaded yet ────────────────────────────────────────
export function PendingFiles({ files, onRemove }: { files: File[]; onRemove: (i: number) => void }) {
  const { t } = useLang()
  const urls = useMemo(() => files.map(f => (isImage(f) ? URL.createObjectURL(f) : null)), [files])
  useEffect(() => () => urls.forEach(u => u && URL.revokeObjectURL(u)), [urls])
  if (!files.length) return null
  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {files.map((f, i) => (
        <li key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/60 p-2 pe-1">
          {urls[i]
            ? <img src={urls[i]!} alt="" width={40} height={40} className="w-10 h-10 rounded-lg object-cover shrink-0" />
            : <span className="w-10 h-10 rounded-lg bg-surface-3 flex items-center justify-center shrink-0"><FileText className="w-5 h-5 text-muted" /></span>}
          <span className="flex-1 min-w-0">
            <span className="block text-xs text-primary truncate" dir="auto">{f.name}</span>
            <span className="block text-[11px] text-muted tabular">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
          </span>
          <button type="button" onClick={() => onRemove(i)} className="icon-btn w-8 h-8 hover:text-red-400" aria-label={t('common.remove')}>
            <X className="w-4 h-4" />
          </button>
        </li>
      ))}
    </ul>
  )
}

// ── Saved attachments: thumbnails, full file loaded on demand ────────────────
export function Attachments({ kind, ownerId, canUpload = true, canDelete = false, title }: {
  kind: PhotoKind; ownerId: number; canUpload?: boolean; canDelete?: boolean; title?: React.ReactNode
}) {
  const { t } = useLang()
  const { data: photos, isLoading } = usePhotos(kind, ownerId)
  const { upload, remove } = usePhotoMutations(kind, ownerId)
  const fetchFull = useFetchFullPhoto()
  const [viewing, setViewing] = useState<{ src: string; name: string } | null>(null)
  const [opening, setOpening] = useState<number | null>(null)

  const open = async (p: Photo) => {
    setOpening(p.id)
    try {
      const full = await fetchFull(kind, p.id)
      const src = full.photo_data ?? ''
      if (src.startsWith('data:image/') && p.thumb_data) setViewing({ src, name: p.filename ?? '' })
      else downloadDataUrl(src, p.filename ?? 'attachment')
    } catch { toast.error(t('err.network')) }
    finally { setOpening(null) }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[13px] font-semibold text-stone-200">{title ?? t('files.attachments')}</h3>
        {photos && photos.length > 0 && <span className="text-xs text-muted tabular">{photos.length}</span>}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {[0, 1, 2].map(i => <div key={i} className="skeleton aspect-square rounded-xl" />)}
        </div>
      ) : photos && photos.length > 0 ? (
        <ul className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {photos.map(p => (
            <li key={p.id} className="group relative aspect-square rounded-xl overflow-hidden border border-border bg-surface-2">
              <button type="button" onClick={() => open(p)} className="absolute inset-0 w-full h-full"
                title={p.filename ?? ''} aria-label={t('files.open', { name: p.filename ?? '' })}>
                {p.thumb_data
                  ? <img src={p.thumb_data} alt="" loading="lazy" decoding="async" width={160} height={160} className="w-full h-full object-cover" />
                  : <span className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-2">
                      <FileText className="w-6 h-6 text-muted" />
                      <span className="text-[10px] text-muted truncate max-w-full" dir="auto">{p.filename}</span>
                    </span>}
              </button>
              <span className="pointer-events-none absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity flex items-center justify-center">
                {opening === p.id
                  ? <Loader2 className="w-5 h-5 text-white animate-spin" />
                  : p.thumb_data ? <Maximize2 className="w-5 h-5 text-white" /> : <Download className="w-5 h-5 text-white" />}
              </span>
              {canDelete && (
                <button type="button" onClick={() => remove.mutate(p.id)}
                  className="absolute top-1 end-1 w-7 h-7 rounded-lg bg-black/60 text-white/80 hover:text-red-300 hover:bg-black/80 flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                  aria-label={t('common.delete')}>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted">{t('files.none')}</p>
      )}

      {canUpload && (
        <FileDrop compact busy={upload.isPending} disabled={upload.isPending}
          accept="image/*,.pdf,image/heic,image/heif"
          title={upload.isPending ? t('files.uploading') : t('files.addFiles')}
          onFiles={files => upload.mutate(files)} />
      )}

      {viewing && <Lightbox src={viewing.src} name={viewing.name} onClose={() => setViewing(null)} />}
    </div>
  )
}

export function downloadDataUrl(src: string, name: string) {
  const a = document.createElement('a')
  a.href = src
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function Lightbox({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  const { t } = useLang()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-[70] bg-black/90 flex flex-col animate-fade-in" onClick={onClose} role="dialog" aria-modal="true" aria-label={name}>
      <div className="flex items-center gap-2 p-3 text-white/80" onClick={e => e.stopPropagation()}>
        <span className="flex-1 min-w-0 truncate text-sm" dir="auto">{name}</span>
        <button type="button" onClick={() => downloadDataUrl(src, name || 'image.webp')} className="icon-btn text-white/80 hover:text-white hover:bg-white/10" aria-label={t('files.download')}>
          <Download className="w-5 h-5" />
        </button>
        <button type="button" onClick={onClose} className="icon-btn text-white/80 hover:text-white hover:bg-white/10" aria-label={t('common.close')} autoFocus>
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center p-4">
        <img src={src} alt={name} decoding="async" className="max-w-full max-h-full object-contain rounded-lg" onClick={e => e.stopPropagation()} />
      </div>
    </div>
  )
}
