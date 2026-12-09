import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import api, { errorMessage } from '../lib/api'
import { toast } from '../lib/toast'
import { useLang } from '../i18n'
import Modal from './ui/Modal'
import { Field, FormActions, FormError, PasswordInput } from './ui/form'

/** Admin sets another user's password. */
export default function SetPasswordModal({ userId, userName, onClose }: { userId: number; userName: string; onClose: () => void }) {
  const { t } = useLang()
  const [password, setPassword] = useState('')
  const [forceChange, setForceChange] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 6) { setError(t('password.tooShort')); return }
    setLoading(true); setError('')
    try {
      await api.patch(`/users/${userId}/set-password`, { new_password: password, force_change: forceChange })
      toast.success(t('password.updated'))
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'err.passwordFailed'))
      setLoading(false)
    }
  }

  return (
    <Modal
      size="sm"
      title={t('password.setTitle')}
      subtitle={<span dir="auto">{userName}</span>}
      icon={<KeyRound className="w-5 h-5" />}
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={<FormActions onCancel={onClose} submitLabel={t('password.setButton')} loading={loading} loadingLabel={t('common.saving')} />}
    >
      <FormError message={error} />
      <Field label={t('password.new')} required hint={t('password.rule')}>
        <PasswordInput value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" required />
      </Field>
      <label className="flex items-start gap-3 cursor-pointer rounded-xl border border-border bg-surface-2/50 px-3.5 py-3">
        <input type="checkbox" checked={forceChange} onChange={e => setForceChange(e.target.checked)}
          className="w-4 h-4 mt-0.5 accent-[#FF9550] shrink-0" />
        <span className="text-sm text-primary">{t('password.forceChange')}</span>
      </label>
    </Modal>
  )
}
