import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import api, { errorMessage } from '../lib/api'
import { qk } from '../lib/queries'
import { roleBadge, roleLabel } from '../lib/labels'
import { toast } from '../lib/toast'
import { useAuth, type User } from '../contexts/AuthContext'
import { useLang } from '../i18n'
import Modal from './ui/Modal'
import { FormActions, FormError } from './ui/form'
import { Avatar } from './ui/misc'
import { ProfileFields, DeviceSummary, useProfileForm } from './ProfileFields'

export default function ProfileModal({ user, isAdmin, onClose }: { user: User; isAdmin: boolean; onClose: () => void }) {
  const { setUser } = useAuth()
  const { t, lang } = useLang()
  const qc = useQueryClient()
  const form = useProfileForm(user)
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true); setError('')
    try {
      const { data } = await api.patch('/users/me/profile', form.payload(false))
      setUser({ ...user, name: data.name, email: data.email })
      qc.invalidateQueries({ queryKey: qk.myDevices })
      toast.success(t('toast.saved'))
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'err.saveFailed'))
      setLoading(false)
    }
  }

  const contact: [string, string | null | undefined][] = [
    [t('field.ext_num'), form.device?.ext_num],
    [t('field.employee_num'), form.device?.employee_num],
    [t('field.ip_address'), form.device?.ip_address],
  ]

  return (
    <Modal
      title={editing ? t('profile.editTitle') : t('profile.title')}
      onClose={onClose}
      onSubmit={editing ? save : undefined}
      footer={editing
        ? <FormActions onCancel={() => setEditing(false)} submitLabel={t('common.save')} loading={loading} loadingLabel={t('common.saving')} />
        : !isAdmin && (
          <button type="button" onClick={() => setEditing(true)} className="btn-secondary w-full">
            <Pencil className="w-4 h-4" /> {t('profile.edit')}
          </button>
        )}
    >
      <div className="flex items-center gap-4">
        <Avatar name={user.name} size="lg" />
        <div className="min-w-0">
          <p className="text-primary font-semibold truncate"><span dir="auto">{user.name}</span></p>
          <p className="text-muted text-xs mb-1.5 truncate rtl:text-right" dir="ltr">{user.email}</p>
          <span className={`badge ${roleBadge(user.role)}`}>{roleLabel(user.role, lang)}</span>
        </div>
      </div>

      <FormError message={error} />

      {editing ? (
        <>
          <ProfileFields form={form} />
          <p className="field-hint">{t('profile.passwordNote')}</p>
        </>
      ) : (
        <>
          {form.device && contact.some(c => c[1]) && (
            <div className="rounded-xl border border-border bg-surface-2/40 p-4">
              <p className="text-[13px] font-semibold text-stone-200 mb-3">{t('profile.contactInfo')}</p>
              <dl className="grid grid-cols-3 gap-x-4">
                {contact.map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-[11px] text-muted">{label}</dt>
                    <dd className="text-sm text-primary font-mono truncate"><span dir="ltr">{value || '—'}</span></dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <DeviceSummary device={form.device} loading={form.isLoading} />
          {isAdmin && <p className="field-hint">{t('profile.adminNote')}</p>}
        </>
      )}
    </Modal>
  )
}
