import { useState, type FormEvent } from 'react'
import { Plus, Target, Trash2 } from 'lucide-react'
import type { GoalScope } from '@shared/types'
import { useDashboard } from '@/context/DashboardContext'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge, type BadgeTone } from '@/components/ui/Badge'
import { EmptyState, ModuleInlineStatus } from '@/components/ui/StateViews'
import { clampPercent } from '@/utils/formatters'

const SCOPE_META: Record<GoalScope, { label: string; tone: BadgeTone; color: string }> = {
  daily: { label: 'Daily', tone: 'cyan', color: '#38bdf8' },
  weekly: { label: 'Weekly', tone: 'primary', color: '#7c8cff' },
  long_term: { label: 'Long-term', tone: 'emerald', color: '#34d399' },
}

export function GoalsPanel() {
  const {
    isLiveDb,
    snapshot,
    moduleStates,
    retryModule,
    addGoal,
    updateGoalProgress,
    deleteGoal,
  } = useDashboard()
  const [showForm, setShowForm] = useState(false)
  const [title, setTitle] = useState('')
  const [scope, setScope] = useState<GoalScope>('weekly')
  const [targetLabel, setTargetLabel] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSaving(true)
    setFormError(null)
    try {
      const result = await addGoal({
        title,
        scope,
        targetLabel,
        dueDate: dueDate || undefined,
      })
      if (!result.ok) {
        setFormError(result.error)
        return
      }
      setTitle('')
      setTargetLabel('')
      setDueDate('')
      setShowForm(false)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader
        title="Active Goals"
        subtitle={
          isLiveDb ? 'Synced with Supabase goals' : 'Daily, weekly & semester targets'
        }
        icon={<Target size={16} />}
        action={
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Badge tone="neutral">{snapshot.goals.length} active</Badge>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setShowForm((p) => !p)
                setFormError(null)
              }}
              aria-label="Add goal"
              aria-expanded={showForm}
              title="Add goal"
            >
              <Plus size={15} aria-hidden="true" />
            </button>
          </div>
        }
      />

      {showForm ? (
        <form className="inline-mini-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <input
            type="text"
            className="field-input"
            placeholder="Goal title (e.g., Finish 10 DSA problems)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Goal title"
          />
          <div className="inline-mini-row">
            <select
              className="field-select"
              value={scope}
              onChange={(e) => setScope(e.target.value as GoalScope)}
              aria-label="Goal scope"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="long_term">Long-term</option>
            </select>
            <input
              type="text"
              className="field-input"
              placeholder="Target (e.g. 10 problems)"
              value={targetLabel}
              onChange={(e) => setTargetLabel(e.target.value)}
              aria-label="Goal target label"
            />
          </div>
          <div className="inline-mini-row">
            <input
              type="date"
              className="field-input tabular"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              aria-label="Goal due date"
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={isSaving}>
              {isSaving ? 'Saving…' : 'Save'}
            </button>
          </div>
          {formError ? (
            <div className="form-error" role="alert">
              {formError}
            </div>
          ) : null}
        </form>
      ) : null}

      <ModuleInlineStatus
        status={moduleStates.goals.status}
        error={moduleStates.goals.error}
        label="goals"
        hasExistingData={snapshot.goals.length > 0}
        onRetry={() => retryModule('goals')}
      />

      {snapshot.goals.length === 0 ? (
        moduleStates.goals.status === 'loading' ? null : (
        <EmptyState
          title="No active goals yet"
          description="Click + above to add a daily, weekly, or semester goal."
          icon={<Target size={20} aria-hidden="true" />}
        />
        )
      ) : (
        <div className="item-list">
          {snapshot.goals.map((goal) => {
            const meta = SCOPE_META[goal.scope]
            const pct = clampPercent(goal.progressPercent)
            return (
              <div key={goal.id} className="goal-card">
                <div className="goal-top">
                  <div className="goal-title">{goal.title}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    <button
                      type="button"
                      className="icon-btn danger"
                      onClick={() => deleteGoal(goal.id)}
                      aria-label={`Delete goal "${goal.title}"`}
                      title="Delete goal"
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div className="progress-track" aria-hidden="true">
                  <div
                    className="progress-fill"
                    style={{ width: `${pct}%`, backgroundColor: meta.color }}
                  />
                </div>
                <div className="goal-meta tabular">
                  <span>{goal.targetLabel || `${pct}% progress`}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span>
                      {pct}% · {goal.dueLabel}
                    </span>
                    {pct < 100 ? (
                      <button
                        type="button"
                        className="mini-chip-btn"
                        onClick={() => updateGoalProgress(goal.id, Math.min(100, pct + 10))}
                        aria-label={`Increase progress on "${goal.title}"`}
                      >
                        +10%
                      </button>
                    ) : null}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}
