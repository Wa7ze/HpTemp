import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useQueryClient } from '@tanstack/react-query'
import { MonitorSmartphone } from 'lucide-react'
import api, { errorMessage } from '../lib/api'
import { qk, uploadFiles } from '../lib/queries'
import { toast } from '../lib/toast'
import { useLang } from '../i18n'
import Modal from './ui/Modal'
import { Field, FormGrid, FormActions, FormError, Section } from './ui/form'
import { FileDrop, PendingFiles } from './ui/Files'
import { HardwareFields, NetworkFields, DeviceTypeFields, SiteSelect, devicePayload, type DeviceFormValues } from './DeviceFields'

export default function AddDeviceModal({ onClose, sites }: { onClose: () => void; sites?: string[] }) {
  const { t } = useLang()
  const qc = useQueryClient()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const { register, handleSubmit, formState: { errors } } = useForm<DeviceFormValues>({
    defaultValues: { site: '', has_laptop: false, has_pc: false, screen_count: 0 },
  })

  const onSubmit = async (data: DeviceFormValues) => {
    setLoading(true); setError('')
    try {
      const res = await api.post<{ id: number }>('/devices', { employee_name: data.employee_name, ...devicePayload(data) })
      if (files.length) {
        const { failed } = await uploadFiles('device', res.data.id, files)
        if (failed) toast.error(t('attach.someFailed', { n: failed }))
      }
      ;[qk.devices, qk.options, qk.stats, qk.users].forEach(k => qc.invalidateQueries({ queryKey: k }))
      toast.success(t('toast.deviceCreated'))
      onClose()
    } catch (e) {
      setError(errorMessage(e, 'err.createDevice'))
      setLoading(false)
    }
  }

  return (
    <Modal
      size="lg"
      title={t('device.addTitle')}
      subtitle={t('device.addSubtitle')}
      icon={<MonitorSmartphone className="w-5 h-5" />}
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      footer={<FormActions onCancel={onClose} submitLabel={t('device.create')} loading={loading} loadingLabel={t('device.creating')} />}
    >
      <FormError message={error} />

      <Section title={t('device.employee')}>
        <FormGrid>
          <Field label={t('device.employeeName')} required error={errors.employee_name ? t('form.required') : undefined}>
            <input {...register('employee_name', { required: true })} placeholder="John Doe" className="input" dir="auto" />
          </Field>
          <Field label={t('device.site')}>
            <SiteSelect register={register} sites={sites} />
          </Field>
        </FormGrid>
      </Section>

      <HardwareFields register={register} />
      <NetworkFields register={register} />
      <DeviceTypeFields register={register} idPrefix="add" />

      <Section title={<>{t('device.documents')} <span className="label-opt">({t('form.optional')})</span></>}>
        <FileDrop compact accept="image/*,.pdf" onFiles={f => setFiles(x => [...x, ...f])} />
        <PendingFiles files={files} onRemove={i => setFiles(x => x.filter((_, j) => j !== i))} />
      </Section>
    </Modal>
  )
}
