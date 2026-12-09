// Contact-info fields shared by the profile modal and the first-login modal.
import { useEffect, useState } from 'react'
import { useLang } from '../i18n'
import { useMyDevice } from '../lib/queries'
import { Field, FormGrid } from './ui/form'
import { Skeleton } from './ui/Skeleton'
import type { Device } from '../lib/types'

export interface ProfileValues { name: string; email: string; extNum: string; empNum: string; ipAddress: string }

export function useProfileForm(user: { name: string; email: string }) {
  const { data: device, isLoading } = useMyDevice()
  const [v, setV] = useState<ProfileValues>({ name: user.name, email: user.email, extNum: '', empNum: '', ipAddress: '' })
  useEffect(() => {
    if (device === undefined) return
    setV(x => ({ ...x, extNum: device?.ext_num ?? '', empNum: device?.employee_num ?? '', ipAddress: device?.ip_address ?? '' }))
  }, [device])
  const empNumLocked = !!device?.employee_num

  /** Only the fields that actually changed. */
  const payload = (isFirstLogin: boolean) => {
    const p: Record<string, unknown> = { is_first_login: isFirstLogin }
    if (v.name.trim() && v.name.trim() !== user.name) p.name = v.name.trim()
    if (v.email.trim() && v.email.trim() !== user.email) p.email = v.email.trim()
    if (v.extNum.trim() !== (device?.ext_num ?? '')) p.ext_num = v.extNum.trim()
    if (!empNumLocked && v.empNum.trim()) p.employee_num = v.empNum.trim()
    if (v.ipAddress.trim() !== (device?.ip_address ?? '')) p.ip_address = v.ipAddress.trim()
    return p
  }
  return { v, setV, device: device ?? null, isLoading, empNumLocked, payload }
}

export function ProfileFields({ form }: { form: ReturnType<typeof useProfileForm> }) {
  const { t } = useLang()
  const { v, setV, empNumLocked } = form
  const set = (k: keyof ProfileValues) => (e: React.ChangeEvent<HTMLInputElement>) => setV(x => ({ ...x, [k]: e.target.value }))
  return (
    <FormGrid>
      <Field label={t('profile.fullName')}>
        <input value={v.name} onChange={set('name')} className="input" dir="auto" autoComplete="name" />
      </Field>
      <Field label={t('profile.email')}>
        <input type="email" value={v.email} onChange={set('email')} className="input" dir="ltr" autoComplete="email" />
      </Field>
      <Field label={t('field.ext_num')}>
        <input value={v.extNum} onChange={set('extNum')} className="input" placeholder="1234" dir="ltr" inputMode="numeric" />
      </Field>
      <Field label={t('field.employee_num')} hint={empNumLocked ? t('profile.empNumLocked') : undefined}>
        <input value={v.empNum} onChange={set('empNum')} disabled={empNumLocked} className="input" placeholder="EMP-001" dir="ltr" />
      </Field>
      <Field label={t('field.ip_address')} full>
        <input value={v.ipAddress} onChange={set('ipAddress')} className="input" placeholder="192.168.1.100" dir="ltr" />
      </Field>
    </FormGrid>
  )
}

/** Read-only summary of the user's assigned device. */
export function DeviceSummary({ device, loading }: { device: Device | null; loading?: boolean }) {
  const { t } = useLang()
  if (loading) return <Skeleton className="h-24 rounded-xl" />
  if (!device) return null
  const rows: [string, string | null, boolean?][] = [
    [t('device.brand'), device.brand],
    [t('device.model'), device.model],
    [t('device.computerName'), device.device_name, true],
    [t('device.serial'), device.serial_number, true],
    [t('device.laptopOs'), device.lp_os],
    [t('device.pcOs'), device.pc_os],
  ]
  const shown = rows.filter(r => r[1])
  if (!shown.length) return null
  return (
    <div className="rounded-xl border border-border bg-surface-2/40 p-4">
      <p className="text-[13px] font-semibold text-stone-200 mb-3">{t('profile.assignedDevice')}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
        {shown.map(([label, value, mono]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[11px] text-muted">{label}</dt>
            <dd className={`text-sm text-primary truncate ${mono ? 'font-mono text-[13px]' : ''}`} dir="auto">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
