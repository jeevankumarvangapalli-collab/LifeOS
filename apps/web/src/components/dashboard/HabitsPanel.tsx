import { useState, type FormEvent } from 'react'
import { Activity, Check, Flame, Plus, Trash2 } from 'lucide-react'
import { useDashboard } from '@/context/DashboardContext'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { EmptyState, ModuleInlineStatus } from '@/components/ui/StateViews'

type HabitCategory = 'fitness' | 'wellness' | 'learning' | 'routine'

export function HabitsPanel() {
  const {
    isLiveDb,
    snapshot,
    habitLogs,
    moduleStates,
    retryModule,
    toggleHabitToday,
    addHabit,
    deleteHabit,
  } = useDashboard()
  const [showForm, setShowForm] = useState(false)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<HabitCategory>('routine')
  const [targetLabel, setTargetLabel] = useState('Daily')
  const [isSaving, setIsSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const completedCount = snapshot.habits.filter((habit) => habit.completedToday).length

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSaving(true)
    setFormError(null)
    try {
      const result = await addHabit({ title, category, targetLabel })
      if (!result.ok) {
        setFormError(result.error)
        return
      }
      setTitle('')
      setTargetLabel('Daily')
      setShowForm(false)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader
        title="Fitness & Habits"
        subtitle={
          isLiveDb
            ? `Synced with habits & habit_logs (${habitLogs.length} log${habitLogs.length === 1 ? '' : 's'})`
            : 'Toggle today’s local check-ins'
        }
        icon={<Activity size={16} />}
        action={
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Badge tone="emerald" className="tabular">
              {completedCount}/{snapshot.habits.length} done
            </Badge>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setShowForm((p) => !p)
                setFormError(null)
              }}
              aria-label="Add habit"
              aria-expanded={showForm}
              title="Add habit"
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
            placeholder="Habit title (e.g., Drink 2.5L water)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Habit title"
          />
          <div className="inline-mini-row">
            <select
              className="field-select"
              value={category}
              onChange={(e) => setCategory(e.target.value as HabitCategory)}
              aria-label="Habit category"
            >
              <option value="routine">Routine</option>
              <option value="fitness">Fitness</option>
              <option value="wellness">Wellness</option>
              <option value="learning">Learning</option>
            </select>
            <input
              type="text"
              className="field-input"
              placeholder="Target (e.g. 30 min)"
              value={targetLabel}
              onChange={(e) => setTargetLabel(e.target.value)}
              aria-label="Habit target"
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
        status={moduleStates.habits.status === 'error' ? 'error' : moduleStates.habitLogs.status === 'error' ? 'error' : moduleStates.habits.status === 'loading' ? 'loading' : 'ready'}
        error={moduleStates.habits.error ?? moduleStates.habitLogs.error}
        label={moduleStates.habitLogs.status === 'error' ? 'habit logs' : 'habits'}
        hasExistingData={snapshot.habits.length > 0}
        onRetry={() => {
          if (moduleStates.habits.status === 'error') retryModule('habits')
          if (moduleStates.habitLogs.status === 'error') retryModule('habitLogs')
        }}
      />

      {snapshot.habits.length === 0 ? (
        moduleStates.habits.status === 'loading' ? null : (
        <EmptyState
          title="No habits configured"
          description="Click + above to create your first habit and start tracking daily habit logs."
          icon={<Activity size={20} aria-hidden="true" />}
        />
        )
      ) : (
        <div className="item-list">
          {snapshot.habits.map((habit) => (
            <div key={habit.id} className="habit-row">
              <div className="habit-row-left">
                <button
                  type="button"
                  className={`check-toggle ${habit.completedToday ? 'checked' : ''}`}
                  onClick={() => toggleHabitToday(habit.id)}
                  aria-label={
                    habit.completedToday
                      ? `Undo "${habit.title}" for today`
                      : `Check in "${habit.title}" for today`
                  }
                  aria-pressed={habit.completedToday}
                >
                  {habit.completedToday ? (
                    <Check size={13} strokeWidth={3} aria-hidden="true" />
                  ) : null}
                </button>
                <div style={{ minWidth: 0 }}>
                  <div
                    className="habit-name"
                    style={
                      habit.completedToday
                        ? { color: 'var(--text-secondary)' }
                        : undefined
                    }
                  >
                    {habit.title}
                  </div>
                  <div className="habit-sub">{habit.targetLabel}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                <span className="streak-chip tabular">
                  <Flame size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} aria-hidden="true" />
                  {habit.streakDays}d
                </span>
                <button
                  type="button"
                  className="icon-btn danger"
                  onClick={() => deleteHabit(habit.id)}
                  aria-label={`Delete habit "${habit.title}"`}
                  title="Delete habit"
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
