import { useState } from 'react'
import { AlertTriangle, UserX } from 'lucide-react'
import { useClearDevice } from '../lib/queries'
import { useLang } from '../i18n'
import Modal from './ui/Modal'
import { Field, FormActions, Callout } from './ui/form'

export default function ClearDeviceModal({ deviceId, employeeName, onClose }: {
  deviceId: number; employeeName: string; onClose: () => void
}) {
  const { t } = useLang()
  const [notes, setNotes] = useState('')
  const clear = useClearDevice()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    clear.mutate({ id: deviceId, notes: notes.trim() || null })   // row disappears immediately
    onClose()
  }

  return (
    <Modal
      size="md"
      title={t('clear.title')}
      subtitle={<span dir="auto">{employeeName}</span>}
      icon={<UserX className="w-5 h-5" />}
      onClose={onClose}
      onSubmit={submit}
      footer={<FormActions onCancel={onClose} submitLabel={t('clear.confirm')} variant="danger" />}
    >
      <Callout tone="warn" icon={<AlertTriangle className="w-4 h-4 text-amber-400" />}>
        {t('clear.explain', { name: employeeName })}
      </Callout>
      <Field label={t('clear.notes')} optional>
        <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3}
          placeholder={t('clear.notesPlaceholder')} className="input" dir="auto" />
      </Field>
    </Modal>
  )
}
