import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Clock, Sparkles, X } from 'lucide-react'
import { useDashboard } from '@/context/DashboardContext'
import { evaluateTaskDeadline, getDefaultReferenceClock } from '@/planner'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { TaskQueue } from '@/components/dashboard/TaskQueue'
import { clampPercent } from '@/utils/formatters'

export function TasksPage() {
  const { isLiveDb, snapshot, storageError, dismissStorageError } = useDashboard()
  const clock = getDefaultReferenceClock()

  const total = snapshot.tasks.length
  const completed = snapshot.tasks.filter((t) => t.status === 'completed').length
  const inProgress = snapshot.tasks.filter((t) => t.status === 'in_progress').length
  const overdue = snapshot.tasks.filter(
    (t) => t.status !== 'completed' && evaluateTaskDeadline(t, clock).isOverdue,
  ).length
  const pending = snapshot.tasks.filter((t) => t.status === 'pending').length
  const completionPct = total > 0 ? clampPercent((completed / total) * 100) : 0

  return (
    <div className="dashboard-stack">
      {storageError ? (
        <div className="info-banner error" role="alert">
          <span>{storageError}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={dismissStorageError}
            aria-label="Dismiss warning"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <Card accent className="hero-card">
        <div className="hero-copy">
          <div className="hero-eyebrow">
            <Badge tone={isLiveDb ? 'emerald' : 'amber'}>
              {isLiveDb ? 'Live · Supabase Tasks' : 'Preview Mode'}
            </Badge>
            <span>RLS user isolation enabled</span>
          </div>
          <h1 className="hero-title">Task Manager</h1>
          <p className="hero-subtitle">
            Create, search, edit, update status, and delete tasks directly in your{' '}
            {isLiveDb ? 'Supabase account' : 'local preview'}. Changes immediately feed the Smart
            Planner.
          </p>
          <div className="hero-actions">
            <Link to="/planner" className="btn btn-secondary btn-sm">
              <Sparkles size={14} aria-hidden="true" />
              Open Smart Planner
            </Link>
          </div>
        </div>

        <div className="hero-score-wrap">
          <ProgressRing
            value={completionPct}
            size={96}
            strokeWidth={8}
            label={`Task completion ${completionPct} percent`}
            sublabel="Complete"
          />
          <div className="hero-score-meta">
            <div className="hero-score-title">Completion Rate</div>
            <p className="hero-score-detail tabular">
              {completed} of {total} tasks completed
            </p>
          </div>
        </div>
      </Card>

      <div className="kpi-grid" role="region" aria-label="Task summary metrics">
        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Pending</span>
            <Clock size={16} style={{ color: '#97a4ff' }} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular">{pending}</div>
          <div className="kpi-meta">Waiting to start</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">In Progress</span>
            <Badge tone="cyan">Active</Badge>
          </div>
          <div className="kpi-value tabular">{inProgress}</div>
          <div className="kpi-meta">Currently underway</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Overdue</span>
            <AlertTriangle
              size={16}
              style={{ color: overdue > 0 ? '#fb7185' : '#6ee7b7' }}
              aria-hidden="true"
            />
          </div>
          <div className="kpi-value tabular">{overdue}</div>
          <div className="kpi-meta">Past deadline</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Completed</span>
            <CheckCircle2 size={16} style={{ color: '#6ee7b7' }} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular">{completed}</div>
          <div className="kpi-meta tabular">{completionPct}% finished</div>
        </div>
      </div>

      <TaskQueue fullView />
    </div>
  )
}
