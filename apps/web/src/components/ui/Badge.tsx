import type { ReactNode } from 'react'

export type BadgeTone = 'neutral' | 'primary' | 'cyan' | 'emerald' | 'amber' | 'rose'

interface BadgeProps {
  tone?: BadgeTone
  children: ReactNode
  className?: string
}

export function Badge({ tone = 'neutral', children, className = '' }: BadgeProps) {
  return <span className={`badge badge-${tone} ${className}`.trim()}>{children}</span>
}
