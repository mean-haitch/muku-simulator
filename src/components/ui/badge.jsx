import { cn } from '@/lib/utils'

const variants = {
  default: 'bg-white/10 text-white/70',
  success: 'bg-green-500/15 text-green-400 border border-green-500/30',
  warning: 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/30',
  violet: 'bg-violet-500/15 text-violet-400 border border-violet-500/30',
}

export function Badge({ className, variant = 'default', children }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', variants[variant], className)}>
      {children}
    </span>
  )
}
