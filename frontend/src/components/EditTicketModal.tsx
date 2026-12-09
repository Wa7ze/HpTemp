import { useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { Zap, Pencil, CheckCircle2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useCloseTicket, useUpdateTicket, useUsers } from '../lib/queries'
import { DEPTS, deptLabel, roleLabel } from '../lib/labels'
import { useLang } from '../i18n'
import Modal from './ui/Modal'
import { Field, FormGrid, FormActions, Segmented, Select, Toggle, Section, Callout } from './ui/form'
import { Attachments } from './ui/Files'
import type { Ticket } from '../lib/types'

interface FormData {
  title: string
  description: string
  assigned_to: string
  priority: string
  resolution_notes: string
  phone_number: string
  employee_number: string
  ext_num: string
}

export default function EditTicketModal({ ticket, onClose }: { ticket: Ticket; onClose: () => void }) {
  const { user, isPrivileged, isEditor } = useAuth()
  const { t, lang } = useLang()
  const [approvalOn, setApprovalOn] = useState(ticket.approval_required ?? false)
  const [approverId, setApproverId] = useState<number | ''>(ticket.approval_requested_from_id ?? '')
  const [closing, setClosing] = useState(false)
  const [closeNotes, setCloseNotes] = useState(ticket.resolution_notes ?? '')
  const [closeError, setCloseError] = useState('')
  const { data: users = [] } = useUsers(isEditor)
  const update = useUpdateTicket()
  const close = useCloseTicket(user)

  const { register, handleSubmit, control } = useForm<FormData>({
    defaultValues: {
      title:            ticket.title,
      description:      ticket.description,
      assigned_to:      ticket.assigned_to,
      priority:         ticket.priority ?? 'Normal',
      resolution_notes: ticket.resolution_notes ?? '',
      phone_number:     ticket.phone_number ?? '',
      employee_number:  ticket.employee_number ?? '',
      ext_num:          ticket.ext_num ?? '',
    },
  })

  // Optimistic: the list updates and the modal closes immediately; a server
  // rejection rolls the change back and shows an error toast.
  const onSubmit = (data: FormData) => {
    update.mutate({
      id: ticket.id,
      patch: {
        title:            data.title || undefined,
        description:      data.description || undefined,
        assigned_to:      data.assigned_to || undefined,
        priority:         data.priority || undefined,
        resolution_notes: data.resolution_notes || undefined,
        approval_required: approvalOn,
        approval_requested_from_id: approvalOn && approverId ? Number(approverId) : undefined,
        phone_number:     data.phone_number || undefined,
        employee_number:  data.employee_number || undefined,
        ext_num:          data.ext_num || undefined,
      },
    })
    onClose()
  }

  const confirmClose = () => {
    if (!closeNotes.trim()) { setCloseError(t('ticket.resolutionRequired')); return }
    close.mutate({ id: ticket.id, notes: closeNotes.trim() })
    onClose()
  }

  return (
    <Modal
      title={t('ticket.editTitle')}
      subtitle={<span dir="auto">#{ticket.id} · {ticket.title}</span>}
      icon={<Pencil className="w-[18px] h-[18px]" />}
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      footer={closing
        ? <FormActions onCancel={() => setClosing(false)} submitLabel={t('ticket.confirmClose')} variant="success" onSubmitClick={confirmClose} />
        : <FormActions onCancel={onClose} submitLabel={t('common.saveChanges')} />}
    >
      {closing ? (
        <>
          <Callout icon={<CheckCircle2 className="w-4 h-4 text-accent" />}>{t('ticket.closeExplain')}</Callout>
          <Field label={t('ticket.resolution')} required error={closeError}>
            <textarea value={closeNotes} onChange={e => { setCloseNotes(e.target.value); setCloseError('') }}
              rows={5} placeholder={t('ticket.resolutionPlaceholder')} className="input" dir="auto" data-autofocus />
          </Field>
        </>
      ) : (
        <>
          <Field label={t('ticket.title')}>
            <input {...register('title')} className="input" dir="auto" />
          </Field>

          <Field label={t('ticket.description')}>
            <textarea {...register('description')} rows={4} className="input" dir="auto" />
          </Field>

          <Section title={t('ticket.contact')}>
            <FormGrid cols={3}>
              <Field label={t('field.phone_number')}>
                <input {...register('phone_number')} placeholder="05X-XXX-XXXX" className="input" dir="ltr" inputMode="tel" />
              </Field>
              <Field label={t('field.ext_num')}>
                <input {...register('ext_num')} placeholder="1234" className="input" dir="ltr" inputMode="numeric" />
              </Field>
              <Field label={t('field.employee_num')}>
                <input {...register('employee_number')} placeholder="EMP-001" className="input" dir="ltr" />
              </Field>
            </FormGrid>
          </Section>

          <Field label={t('ticket.department')}>
            <Controller control={control} name="assigned_to" render={({ field }) => (
              <Segmented cols={3} value={field.value} onChange={field.onChange} label={t('ticket.department')}
                options={DEPTS.map(d => ({ value: d as string, label: deptLabel(d, lang) }))} />
            )} />
          </Field>

          <Field label={t('ticket.priority')}>
            <Controller control={control} name="priority" render={({ field }) => (
              <Segmented value={field.value} onChange={field.onChange} label={t('ticket.priority')}
                options={[
                  { value: 'Normal', label: t('priority.Normal'), tone: 'green' },
                  { value: 'Urgent', label: t('priority.Urgent'), tone: 'red', icon: <Zap className="w-3.5 h-3.5 shrink-0" /> },
                ]} />
            )} />
          </Field>

          <div className="space-y-3">
            <Toggle checked={approvalOn} onChange={setApprovalOn}
              label={t('ticket.requiresApproval')} description={t('ticket.requiresApprovalHint')} />
            {approvalOn && (
              <Field label={t('ticket.approvalFrom')} required>
                <Select value={approverId} onChange={e => setApproverId(e.target.value === '' ? '' : Number(e.target.value))} required>
                  <option value="">{t('ticket.selectApprover')}</option>
                  {users.map(u => <option key={u.id} value={u.id}>{u.name} · {roleLabel(u.role, lang)}</option>)}
                </Select>
              </Field>
            )}
          </div>

          {ticket.status === 'Closed' && (
            <Field label={t('ticket.resolution')}>
              <textarea {...register('resolution_notes')} rows={3} className="input" dir="auto" />
            </Field>
          )}

          <Attachments kind="ticket" ownerId={ticket.id} canDelete={isEditor} />

          {isPrivileged && ticket.status === 'Open' && (
            <div className="pt-1">
              <button type="button" onClick={() => setClosing(true)} className="btn-success w-full">
                <CheckCircle2 className="w-4 h-4" /> {t('ticket.closeTicket')}
              </button>
            </div>
          )}
        </>
      )}
    </Modal>
  )
}
