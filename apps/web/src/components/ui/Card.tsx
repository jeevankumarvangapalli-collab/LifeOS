import type { ReactNode } from 'react'

interface CardProps {
  children: ReactNode
  className?: string
  accent?: boolean
  id?: string
}

export function Card({ children, className = '', accent = false, id }: CardProps) {
  const classes = ['card', accent ? 'card-accent' : '', className].filter(Boolean).join(' ')
  return (
    <section id={id} className={classes}>
      {children}
    </section>
  )
}

interface CardHeaderProps {
  title: string
  subtitle?: string
  icon?: ReactNode
  action?: ReactNode
}

export function CardHeader({ title, subtitle, icon, action }: CardHeaderProps) {
  return (
    <div className="card-header">
      <div className="card-title-row">
        {icon ? <div className="card-icon-badge">{icon}</div> : null}
        <div>
          <h2 className="card-title">{title}</h2>
          {subtitle ? <p className="card-subtitle">{subtitle}</p> : null}
        </div>
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  )
}
