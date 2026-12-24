import type { ReactNode } from 'react'
import { AlertTriangle, Inbox, Loader2 } from 'lucide-react'

interface EmptyStateProps {
  title: string
  description: string
  icon?: ReactNode
  action?: ReactNode
}

export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <div className="state-panel">
      <div className="state-icon">{icon ?? <Inbox size={20} aria-hidden="true" />}</div>
      <div className="state-title">{title}</div>
      <p className="state-desc">{description}</p>
      {action ? <div style={{ marginTop: 4 }}>{action}</div> : null}
    </div>
  )
}

interface ErrorStateProps {
  title: string
  description: string
  onRetry?: () => void
  retryLabel?: string
}

export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel = 'Try again',
}: ErrorStateProps) {
  return (
    <div className="state-panel" role="alert">
      <div className="state-icon error">
        <AlertTriangle size={20} aria-hidden="true" />
      </div>
      <div className="state-title">{title}</div>
      <p className="state-desc">{description}</p>
      {onRetry ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          {retryLabel}
        </button>
      ) : null}
    </div>
  )
}

export function DashboardSkeleton() {
  return (
    <div className="dashboard-stack" aria-busy="true" aria-label="Loading dashboard">
      <div className="skeleton-block" style={{ height: 132 }} />
      <div className="kpi-grid">
        <div className="skeleton-block" style={{ height: 112 }} />
        <div className="skeleton-block" style={{ height: 112 }} />
        <div className="skeleton-block" style={{ height: 112 }} />
        <div className="skeleton-block" style={{ height: 112 }} />
      </div>
      <div className="main-bento">
        <div className="skeleton-block" style={{ height: 380 }} />
        <div className="skeleton-block" style={{ height: 380 }} />
      </div>
    </div>
  )
}

interface ModuleInlineStatusProps {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  label: string
  hasExistingData?: boolean
  onRetry?: () => void
}

export function ModuleInlineStatus({
  status,
  error,
  label,
  hasExistingData = false,
  onRetry,
}: ModuleInlineStatusProps) {
  if (status === 'loading') {
    return (
      <div className="module-sync-strip loading" role="status" aria-live="polite">
        <Loader2 size={13} className="auth-spinner" aria-hidden="true" />
        <span>{hasExistingData ? `Refreshing ${label}…` : `Loading ${label}…`}</span>
      </div>
    )
  }

  if (status === 'error' && error) {
    return (
      <div className="module-sync-strip error" role="alert">
        <AlertTriangle size={13} style={{ flexShrink: 0 }} aria-hidden="true" />
        <span style={{ flex: 1 }}>
          Failed to load {label}: {error}
        </span>
        {onRetry ? (
          <button
            type="button"
            className="mini-chip-btn"
            onClick={onRetry}
          >
            Retry
          </button>
        ) : null}
      </div>
    )
  }

  return null
}
