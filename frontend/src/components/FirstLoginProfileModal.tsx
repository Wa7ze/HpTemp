import { useState } from 'react'
import { UserRound } from 'lucide-react'
import api, { errorMessage } from '../lib/api'
import { useLang } from '../i18n'
import Modal from './ui/Modal'
import { FormActions, FormError } from './ui/form'
import { ProfileFields, DeviceSummary, useProfileForm } from './ProfileFields'

interface Props {
  userName: string
  userEmail: string
  onDone: (updatedUser?: { name: string; email: string }) => void
}

export default function FirstLoginProfileModal({ userName, userEmail, onDone }: Props) {
  const { t } = useLang()
  const form = useProfileForm({ name: userName, email: userEmail })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true); setError('')
    try {
      await api.patch('/users/me/profile', form.payload(true))
      onDone({ name: form.v.name.trim() || userName, email: form.v.email.trim() || userEmail })
    } catch (err) {
      setError(errorMessage(err, 'err.saveFailed'))
      setLoading(false)
    }
  }

  return (
    <Modal
      z="z-[100]"
      title={t('firstLogin.title')}
      subtitle={t('firstLogin.subtitle')}
      icon={<UserRound className="w-5 h-5" />}
      onClose={() => onDone()}
      onSubmit={submit}
      footer={<FormActions onCancel={() => onDone()} cancelLabel={t('firstLogin.skip')} submitLabel={t('common.save')} loading={loading} loadingLabel={t('common.saving')} />}
    >
      <FormError message={error} />
      <ProfileFields form={form} />
      <DeviceSummary device={form.device} loading={form.isLoading} />
    </Modal>
  )
}
