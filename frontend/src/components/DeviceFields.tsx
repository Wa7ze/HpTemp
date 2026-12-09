// Field groups shared by the Add and Edit device forms, so both stay identical.
import type { UseFormRegister } from 'react-hook-form'
import { Laptop, Monitor } from 'lucide-react'
import { useLang } from '../i18n'
import { Field, FormGrid, Section, Select } from './ui/form'

export interface DeviceFormValues {
  employee_name?: string
  site: string; location: string; device_name: string; brand: string; model: string
  serial_number: string; has_laptop: boolean; has_pc: boolean
  lp_os: string; pc_os: string; screen_count: number
  ext_num: string; employee_num: string; ip_address: string
  user_email?: string; user_role?: string
}

type Reg = UseFormRegister<DeviceFormValues>

export function SiteSelect({ register, sites, ...rest }: { register: Reg; sites?: string[] } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const { t } = useLang()
  return (
    <Select {...rest} {...register('site')}>
      <option value="">{t('common.none')}</option>
      {(sites ?? []).map(s => <option key={s} value={s}>{s}</option>)}
    </Select>
  )
}

export function HardwareFields({ register }: { register: Reg }) {
  const { t } = useLang()
  return (
    <Section title={t('device.hardware')}>
      <FormGrid>
        <Field label={t('device.location')}><input {...register('location')} placeholder="RYD-SC" className="input" dir="auto" /></Field>
        <Field label={t('device.computerName')}><input {...register('device_name')} placeholder="RYD-SC-XXXX" className="input" dir="ltr" /></Field>
        <Field label={t('device.brand')}><input {...register('brand')} placeholder="THINKPAD" className="input" dir="auto" /></Field>
        <Field label={t('device.model')}><input {...register('model')} placeholder="E16 GEN 3" className="input" dir="auto" /></Field>
        <Field label={t('device.serial')}><input {...register('serial_number')} placeholder="PF-5LVK9L" className="input" dir="ltr" /></Field>
        <Field label={t('device.screens')}><input type="number" {...register('screen_count')} min={0} max={6} className="input" inputMode="numeric" /></Field>
      </FormGrid>
    </Section>
  )
}

export function NetworkFields({ register }: { register: Reg }) {
  const { t } = useLang()
  return (
    <Section title={t('device.contactNetwork')}>
      <FormGrid cols={3}>
        <Field label={t('field.employee_num')}><input {...register('employee_num')} placeholder="EMP-001" className="input" dir="ltr" /></Field>
        <Field label={t('field.ext_num')}><input {...register('ext_num')} placeholder="1234" className="input" dir="ltr" inputMode="numeric" /></Field>
        <Field label={t('field.ip_address')}><input {...register('ip_address')} placeholder="192.168.1.100" className="input" dir="ltr" /></Field>
      </FormGrid>
    </Section>
  )
}

/** Laptop / desktop cards: checkbox + OS, side by side and the same height. */
export function DeviceTypeFields({ register, idPrefix }: { register: Reg; idPrefix: string }) {
  const { t } = useLang()
  const card = (key: 'has_laptop' | 'has_pc', os: 'lp_os' | 'pc_os', Icon: typeof Laptop, label: string, osLabel: string, ph: string) => (
    <div className="rounded-xl border border-border bg-surface-2/40 p-3.5 space-y-3 has-[:checked]:border-accent/40 has-[:checked]:bg-accent/5 transition-colors">
      <label htmlFor={`${idPrefix}-${key}`} className="flex items-center gap-2.5 cursor-pointer">
        <input type="checkbox" {...register(key)} id={`${idPrefix}-${key}`} className="w-4 h-4 accent-[#FF9550]" />
        <Icon className="w-4 h-4 text-muted" />
        <span className="text-sm font-medium text-primary">{label}</span>
      </label>
      <Field label={osLabel}><input {...register(os)} placeholder={ph} className="input" dir="ltr" /></Field>
    </div>
  )
  return (
    <Section title={t('device.types')}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {card('has_laptop', 'lp_os', Laptop, t('device.hasLaptop'), t('device.laptopOs'), 'Windows-11')}
        {card('has_pc', 'pc_os', Monitor, t('device.hasPc'), t('device.pcOs'), 'Windows-10')}
      </div>
    </Section>
  )
}

/** Form values → API payload (empty strings become null). */
export function devicePayload(d: DeviceFormValues) {
  const n = (v?: string) => (v && v.trim()) || null
  return {
    site: n(d.site), location: n(d.location), device_name: n(d.device_name), brand: n(d.brand),
    model: n(d.model), serial_number: n(d.serial_number), has_laptop: !!d.has_laptop, has_pc: !!d.has_pc,
    lp_os: n(d.lp_os), pc_os: n(d.pc_os), screen_count: Number(d.screen_count) || 0,
    ext_num: n(d.ext_num), employee_num: n(d.employee_num), ip_address: n(d.ip_address),
  }
}
