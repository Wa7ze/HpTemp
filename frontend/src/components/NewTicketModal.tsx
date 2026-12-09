import { useState } from 'react'
import { Zap, Sparkles, TicketPlus } from 'lucide-react'
import { useForm, Controller } from 'react-hook-form'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../contexts/AuthContext'
import api, { errorMessage } from '../lib/api'
import { qk, uploadFiles, useUsers } from '../lib/queries'
import { DEPTS, deptLabel, roleLabel } from '../lib/labels'
import { toast } from '../lib/toast'
import { useLang } from '../i18n'
import Modal from './ui/Modal'
import { Field, FormGrid, FormActions, FormError, Segmented, Select, Toggle, Section } from './ui/form'
import { FileDrop, PendingFiles } from './ui/Files'
import type { Ticket } from '../lib/types'

interface FormData {
  title: string
  description: string
  department: string
  priority: 'Normal' | 'Urgent'
  phone_number: string
  employee_number: string
  ext_num: string
}

export default function NewTicketModal({ onClose }: { onClose: () => void }) {
  const { isEditor } = useAuth()
  const { t, lang } = useLang()
  const qc = useQueryClient()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [approvalOn, setApprovalOn] = useState(false)
  const [approverId, setApproverId] = useState<number | ''>('')
  const [attachments, setAttachments] = useState<File[]>([])
  const { data: users = [] } = useUsers(isEditor)
  const { register, handleSubmit, control, formState: { errors } } = useForm<FormData>({
    defaultValues: { department: '', priority: 'Normal', phone_number: '', employee_number: '', ext_num: '' },
  })

  const onSubmit = async (data: FormData) => {
    if (approvalOn && !approverId) { setError(t('ticket.approverRequired')); return }
    setLoading(true)
    setError('')
    try {
      const { data: created } = await api.post<Ticket>('/tickets', {
        title: data.title,
        description: data.description,
        department: data.department || undefined,
        priority: isEditor ? data.priority : undefined,
        approval_required: approvalOn && !!approverId,
        approval_requested_from_id: approvalOn && approverId ? Number(approverId) : undefined,
        phone_number: data.phone_number || undefined,
        employee_number: data.employee_number || undefined,
        ext_num: data.ext_num || undefined,
      })
      // Show the new ticket immediately, then upload attachments in parallel
      qc.setQueryData<Ticket[]>(qk.tickets, old => (old ? [created, ...old] : old))
      onClose()
      toast.success(t('toast.ticketCreated'))
      if (attachments.length) {
        const { failed } = await uploadFiles('ticket', created.id, attachments)
        if (failed) toast.error(t('attach.someFailed', { n: failed }))
      }
      qc.invalidateQueries({ queryKey: qk.tickets })
      qc.invalidateQueries({ queryKey: ['approvals'] })
    } catch (err) {
      setError(errorMessage(err, 'err.createTicket'))
      setLoading(false)
    }
  }

  return (
    <Modal
      title={t('ticket.newTitle')}
      subtitle={t('ticket.newSubtitle')}
      icon={<TicketPlus className="w-5 h-5" />}
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      footer={<FormActions onCancel={onClose} submitLabel={t('ticket.submit')} loading={loading} loadingLabel={t('ticket.submitting')} />}
    >
      <FormError message={error} />

      <Field label={t('ticket.title')} required error={errors.title?.message}>
        <input {...register('title', { required: t('ticket.titleRequired') })}
          placeholder={t('ticket.titlePlaceholder')} className="input" dir="auto" />
      </Field>

      <Field label={t('ticket.description')} required error={errors.description?.message}>
        <textarea {...register('description', { required: t('ticket.descriptionRequired') })}
          placeholder={t('ticket.descriptionPlaceholder')} rows={4} className="input" dir="auto" />
      </Field>

      <Section title={t('ticket.contact')}>
        <FormGrid cols={3}>
          <Field label={t('field.phone_number')} optional>
            <input {...register('phone_number')} placeholder="05X-XXX-XXXX" className="input" dir="ltr" inputMode="tel" />
          </Field>
          <Field label={t('field.ext_num')} optional>
            <input {...register('ext_num')} placeholder="1234" className="input" dir="ltr" inputMode="numeric" />
          </Field>
          <Field label={t('field.employee_num')} optional>
            <input {...register('employee_number')} placeholder="EMP-001" className="input" dir="ltr" />
          </Field>
        </FormGrid>
      </Section>

      <Field label={t('ticket.department')} optional hint={t('ticket.departmentHint')}>
        <Controller control={control} name="department" render={({ field }) => (
          <Segmented cols={4} value={field.value} onChange={field.onChange} label={t('ticket.department')}
            options={[
              { value: '', label: t('ticket.auto'), icon: <Sparkles className="w-3.5 h-3.5 shrink-0" /> },
              ...DEPTS.map(d => ({ value: d, label: deptLabel(d, lang) })),
            ]} />
        )} />
      </Field>

      {isEditor && (
        <Field label={t('ticket.priority')}>
          <Controller control={control} name="priority" render={({ field }) => (
            <Segmented value={field.value} onChange={field.onChange} label={t('ticket.priority')}
              options={[
                { value: 'Normal', label: t('priority.Normal'), tone: 'green' },
                { value: 'Urgent', label: t('priority.Urgent'), tone: 'red', icon: <Zap className="w-3.5 h-3.5 shrink-0" /> },
              ]} />
          )} />
        </Field>
      )}

      {isEditor && (
        <div className="space-y-3">
          <Toggle checked={approvalOn} onChange={setApprovalOn}
            label={t('ticket.requiresApproval')} description={t('ticket.requiresApprovalHint')} />
          {approvalOn && (
            <Field label={t('ticket.approvalFrom')} required>
              <Select value={approverId} onChange={e => setApproverId(e.target.value === '' ? '' : Number(e.target.value))}>
                <option value="">{t('ticket.selectApprover')}</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.name} · {roleLabel(u.role, lang)}</option>)}
              </Select>
            </Field>
          )}
        </div>
      )}

      <Section title={<>{t('files.attachments')} <span className="label-opt">({t('form.optional')})</span></>}>
        <FileDrop compact accept="image/*,.pdf,image/heic,image/heif" onFiles={f => setAttachments(a => [...a, ...f])} />
        <PendingFiles files={attachments} onRemove={i => setAttachments(a => a.filter((_, j) => j !== i))} />
      </Section>
    </Modal>
  )
}
