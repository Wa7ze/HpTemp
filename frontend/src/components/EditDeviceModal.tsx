import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useQueryClient } from '@tanstack/react-query'
import { Trash2, AlertTriangle, Pencil, Loader2 } from 'lucide-react'
import api, { errorMessage } from '../lib/api'
import { qk, useUpdateDevice } from '../lib/queries'
import { ASSIGNABLE_ROLES, roleLabel } from '../lib/labels'
import { toast } from '../lib/toast'
import { useLang } from '../i18n'
import { useAuth } from '../contexts/AuthContext'
import Modal from './ui/Modal'
import { Field, FormGrid, FormActions, Section, Select, Callout } from './ui/form'
import { Attachments } from './ui/Files'
import { HardwareFields, NetworkFields, DeviceTypeFields, SiteSelect, devicePayload, type DeviceFormValues } from './DeviceFields'
import type { Device } from '../lib/types'

export default function EditDeviceModal({ device, onClose, canDelete, sites }: {
  device: Device; onClose: () => void; canDelete?: boolean; sites?: string[]
}) {
  const { t, lang } = useLang()
  const { can } = useAuth()
  const qc = useQueryClient()
  const update = useUpdateDevice()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const u = device.assigned_user

  const { register, handleSubmit } = useForm<DeviceFormValues>({
    defaultValues: {
      site:          device.site          ?? '',
      location:      device.location      ?? '',
      device_name:   device.device_name   ?? '',
      brand:         device.brand         ?? '',
      model:         device.model         ?? '',
      serial_number: device.serial_number ?? '',
      has_laptop:    device.has_laptop,
      has_pc:        device.has_pc,
      lp_os:         device.lp_os         ?? '',
      pc_os:         device.pc_os         ?? '',
      screen_count:  device.screen_count,
      ext_num:       device.ext_num       ?? '',
      employee_num:  device.employee_num  ?? '',
      ip_address:    device.ip_address    ?? '',
      user_email:    u?.email ?? '',
      user_role:     u?.role  ?? 'Employee',
    },
  })

  const onSubmit = (data: DeviceFormValues) => {
    const userPatch: { email?: string; role?: string } = {}
    const email = data.user_email?.trim()
    const role = data.user_role?.trim()
    if (u && email && email !== u.email) userPatch.email = email
    // Role changes need access management (Users & Access); others only see it
    if (u && role && role !== u.role && can('access.manage')) userPatch.role = role
    // Optimistic: table updates and modal closes now; rolled back with a toast on failure
    update.mutate({ id: device.id, patch: devicePayload(data), userId: u?.id, userPatch })
    onClose()
  }

  const handleDelete = async () => {
    if (!u) return
    setDeleting(true); setDeleteError('')
    try {
      await api.delete(`/users/${u.id}`)
      ;[qk.devices, qk.options, qk.stats, qk.users, qk.tickets].forEach(k => qc.invalidateQueries({ queryKey: k }))
      toast.success(t('toast.userDeleted'))
      onClose()
    } catch (e) {
      setDeleteError(errorMessage(e, 'err.deleteFailed'))
      setDeleting(false)
    }
  }

  return (
    <Modal
      size="lg"
      title={t('device.editTitle')}
      subtitle={<span dir="auto">{u?.name ?? t('device.unassigned')}</span>}
      icon={<Pencil className="w-[18px] h-[18px]" />}
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      footer={<FormActions onCancel={onClose} submitLabel={t('common.saveChanges')} />}
    >
      <Section title={t('device.employee')}>
        <FormGrid>
          {u && (
            <Field label={t('device.employeeEmail')}>
              <input {...register('user_email')} type="email" placeholder="name@alessa.com.sa" className="input" dir="ltr" />
            </Field>
          )}
          {u && (
            <Field label={t('device.userType')} hint={can('access.manage') ? undefined : t('access.roleManagedHint')}>
              <Select {...register('user_role')} disabled={!can('access.manage')}>
                {ASSIGNABLE_ROLES.map(r => <option key={r} value={r}>{roleLabel(r, lang)}</option>)}
              </Select>
            </Field>
          )}
          <Field label={t('device.site')} full>
            <SiteSelect register={register} sites={sites} />
          </Field>
        </FormGrid>
      </Section>

      <HardwareFields register={register} />
      <NetworkFields register={register} />
      <DeviceTypeFields register={register} idPrefix="edit" />

      <Attachments kind="device" ownerId={device.id} canDelete title={t('device.documents')} />

      {canDelete && u && (
        <div className="pt-1 border-t border-border/60">
          {!confirmDelete ? (
            <button type="button" onClick={() => setConfirmDelete(true)}
              className="mt-4 inline-flex items-center gap-2 text-sm text-red-400/80 hover:text-red-300 transition-colors">
              <Trash2 className="w-4 h-4" /> {t('device.deleteUser')}
            </button>
          ) : (
            <div className="mt-4 space-y-3">
              <Callout tone="danger" icon={<AlertTriangle className="w-4 h-4 text-red-400" />}>
                {t('device.deleteExplain', { name: u.name })}
              </Callout>
              {deleteError && <p className="field-error">{deleteError}</p>}
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setConfirmDelete(false)} className="btn-secondary">{t('common.cancel')}</button>
                <button type="button" onClick={handleDelete} disabled={deleting} className="btn-danger">
                  {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {deleting ? t('common.deleting') : t('device.confirmDelete')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
