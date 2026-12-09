import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import api, { errorMessage } from '../lib/api'
import { useLang } from '../i18n'
import Modal from './ui/Modal'
import { Field, FormActions, FormError, PasswordInput } from './ui/form'

/** Forced on first login: cannot be dismissed until a new password is set. */
export default function ChangePasswordModal({ onChanged }: { onChanged: (wasFirstLogin: boolean) => void }) {
  const { t } = useLang()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const mismatch = confirm.length > 0 && next !== confirm

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (next !== confirm) { setError(t('password.mismatch')); return }
    if (next.length < 6) { setError(t('password.tooShort')); return }
    setLoading(true); setError('')
    try {
      const { data } = await api.post('/users/me/change-password', { current_password: current, new_password: next })
      onChanged(data.was_first_login)
    } catch (err) {
      setError(errorMessage(err, 'err.passwordFailed'))
      setLoading(false)
    }
  }

  return (
    <Modal
      size="sm"
      z="z-[100]"
      title={t('password.changeTitle')}
      subtitle={t('password.changeSubtitle')}
      icon={<KeyRound className="w-5 h-5" />}
      onSubmit={handleSubmit}
      footer={<FormActions submitLabel={t('password.setNew')} loading={loading} loadingLabel={t('common.saving')} />}
    >
      <FormError message={error} />
      <Field label={t('password.current')} required>
        <PasswordInput value={current} onChange={e => setCurrent(e.target.value)} autoComplete="current-password" required />
      </Field>
      <Field label={t('password.new')} required hint={t('password.rule')}>
        <PasswordInput value={next} onChange={e => setNext(e.target.value)} autoComplete="new-password" minLength={6} required />
      </Field>
      <Field label={t('password.confirm')} required error={mismatch ? t('password.mismatch') : undefined}>
        <PasswordInput value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" required />
      </Field>
    </Modal>
  )
}
