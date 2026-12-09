import { motion } from 'framer-motion'
import { useCountUp } from '../../lib/motion'

/** Renders a number that counts up/down to its value. */
export default function Count({ value, className }: { value: number; className?: string }) {
  const n = useCountUp(value)
  return <motion.span className={className}>{n}</motion.span>
}

/** A translated "{n} things" label whose number counts. Pass t(key, { n: '{n}' }). */
export function CountLabel({ template, value }: { template: string; value: number }) {
  const [before, after = ''] = template.split('{n}')
  return <>{before}<Count value={value} />{after}</>
}
