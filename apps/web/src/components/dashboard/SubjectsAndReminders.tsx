import { useState, type FormEvent } from 'react'
import { Bell, BookOpen, Check, Plus, Trash2 } from 'lucide-react'
import type { ReminderChannel, TaskPriority } from '@shared/types'
import { useDashboard } from '@/context/DashboardContext'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { EmptyState, ModuleInlineStatus } from '@/components/ui/StateViews'

const ACCENT_PALETTE = ['#7c8cff', '#38bdf8', '#a78bfa', '#34d399', '#fbbf24']

export function SubjectsAndReminders() {
  const {
    isLiveDb,
    snapshot,
    moduleStates,
    retryModule,
    addSubject,
    deleteSubject,
    addReminder,
    dismissReminder,
    deleteReminder,
  } = useDashboard()

  // Subject form state
  const [showSubForm, setShowSubForm] = useState(false)
  const [subCode, setSubCode] = useState('')
  const [subName, setSubName] = useState('')
  const [subCredits, setSubCredits] = useState('4')
  const [subMilestone, setSubMilestone] = useState('')
  const [subDate, setSubDate] = useState('')
  const [subError, setSubError] = useState<string | null>(null)
  const [subSaving, setSubSaving] = useState(false)

  // Reminder form state
  const [showRemForm, setShowRemForm] = useState(false)
  const [remTitle, setRemTitle] = useState('')
  const [remTrigger, setRemTrigger] = useState('')
  const [remChannel, setRemChannel] = useState<ReminderChannel>('in_app')
  const [remPriority, setRemPriority] = useState<TaskPriority>('medium')
  const [remError, setRemError] = useState<string | null>(null)
  const [remSaving, setRemSaving] = useState(false)

  const handleSubjectSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubSaving(true)
    setSubError(null)
    try {
      const color = ACCENT_PALETTE[snapshot.subjects.length % ACCENT_PALETTE.length]
      const res = await addSubject({
        code: subCode,
        name: subName,
        credits: Number(subCredits) || 3,
        nextMilestone: subMilestone || undefined,
        milestoneDate: subDate || undefined,
        accentColor: color,
      })
      if (!res.ok) {
        setSubError(res.error)
        return
      }
      setSubCode('')
      setSubName('')
      setSubMilestone('')
      setSubDate('')
      setShowSubForm(false)
    } finally {
      setSubSaving(false)
    }
  }

  const handleReminderSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setRemSaving(true)
    setRemError(null)
    try {
      const res = await addReminder({
        title: remTitle,
        triggerAt: remTrigger,
        channel: remChannel,
        relatedModule: 'tasks',
        priority: remPriority,
      })
      if (!res.ok) {
        setRemError(res.error)
        return
      }
      setRemTitle('')
      setRemTrigger('')
      setShowRemForm(false)
    } finally {
      setRemSaving(false)
    }
  }

  return (
    <div className="double-bento">
      <Card>
        <CardHeader
          title="Study & Subjects"
          subtitle={isLiveDb ? 'Synced with Supabase subjects' : snapshot.semesterLabel}
          icon={<BookOpen size={16} />}
          action={
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Badge tone="neutral">{snapshot.subjects.length} courses</Badge>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setShowSubForm((p) => !p)
                  setSubError(null)
                }}
                aria-label="Add subject"
                aria-expanded={showSubForm}
                title="Add subject"
              >
                <Plus size={15} aria-hidden="true" />
              </button>
            </div>
          }
        />

        {showSubForm ? (
          <form className="inline-mini-form" onSubmit={(e) => void handleSubjectSubmit(e)} noValidate>
            <div className="inline-mini-row">
              <input
                type="text"
                className="field-input"
                placeholder="Code (e.g. CS301)"
                value={subCode}
                onChange={(e) => setSubCode(e.target.value)}
                aria-label="Subject code"
                style={{ maxWidth: 120 }}
              />
              <input
                type="text"
                className="field-input"
                placeholder="Subject name"
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                aria-label="Subject name"
              />
              <input
                type="number"
                min={0}
                max={30}
                className="field-input tabular"
                value={subCredits}
                onChange={(e) => setSubCredits(e.target.value)}
                aria-label="Credits"
                style={{ maxWidth: 74 }}
              />
            </div>
            <div className="inline-mini-row">
              <input
                type="text"
                className="field-input"
                placeholder="Next milestone (optional)"
                value={subMilestone}
                onChange={(e) => setSubMilestone(e.target.value)}
                aria-label="Next milestone"
              />
              <input
                type="date"
                className="field-input tabular"
                value={subDate}
                onChange={(e) => setSubDate(e.target.value)}
                aria-label="Milestone date"
              />
              <button type="submit" className="btn btn-primary btn-sm" disabled={subSaving}>
                {subSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
            {subError ? (
              <div className="form-error" role="alert">
                {subError}
              </div>
            ) : null}
          </form>
        ) : null}

        <ModuleInlineStatus
          status={moduleStates.subjects.status}
          error={moduleStates.subjects.error}
          label="subjects"
          hasExistingData={snapshot.subjects.length > 0}
          onRetry={() => retryModule('subjects')}
        />

        {snapshot.subjects.length === 0 ? (
          moduleStates.subjects.status === 'loading' ? null : (
          <EmptyState
            title="No courses added"
            description="Click + above to enroll a subject and link tasks or schedule blocks."
            icon={<BookOpen size={20} aria-hidden="true" />}
          />
          )
        ) : (
          <div className="subject-grid">
            {snapshot.subjects.map((subject) => (
              <div key={subject.id} className="subject-tile">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                  <span className="subject-code" style={{ color: subject.accentColor }}>
                    {subject.code}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span className="habit-sub tabular">{subject.attendancePercent}% att.</span>
                    <button
                      type="button"
                      className="icon-btn danger"
                      onClick={() => deleteSubject(subject.id)}
                      aria-label={`Delete subject "${subject.code}"`}
                      title="Delete subject"
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div className="subject-name">{subject.name}</div>
                <div className="progress-track" style={{ height: 5 }} aria-hidden="true">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${subject.attendancePercent}%`,
                      backgroundColor: subject.accentColor,
                    }}
                  />
                </div>
                <div className="subject-meta tabular">
                  {subject.nextMilestone}
                  {subject.milestoneDate ? ` · in ${subject.daysUntilMilestone}d` : ''} ·{' '}
                  {subject.credits} cr
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Smart Reminders"
          subtitle={
            isLiveDb
              ? 'Synced with Supabase reminders (push delivery later)'
              : 'Preview only · push & email delivery in Phase 5'
          }
          icon={<Bell size={16} />}
          action={
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Badge tone={isLiveDb ? 'emerald' : 'amber'}>
                {isLiveDb ? 'DB' : 'Preview'}
              </Badge>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setShowRemForm((p) => !p)
                  setRemError(null)
                }}
                aria-label="Add reminder"
                aria-expanded={showRemForm}
                title="Add reminder"
              >
                <Plus size={15} aria-hidden="true" />
              </button>
            </div>
          }
        />

        {showRemForm ? (
          <form className="inline-mini-form" onSubmit={(e) => void handleReminderSubmit(e)} noValidate>
            <input
              type="text"
              className="field-input"
              placeholder="Reminder title (e.g. DBMS quiz prep)"
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              aria-label="Reminder title"
            />
            <div className="inline-mini-row">
              <input
                type="datetime-local"
                className="field-input tabular"
                value={remTrigger}
                onChange={(e) => setRemTrigger(e.target.value)}
                aria-label="Reminder trigger date and time"
              />
              <select
                className="field-select"
                value={remChannel}
                onChange={(e) => setRemChannel(e.target.value as ReminderChannel)}
                aria-label="Reminder channel"
                style={{ maxWidth: 110 }}
              >
                <option value="in_app">In-app</option>
                <option value="push">Push</option>
                <option value="email">Email</option>
              </select>
              <select
                className="field-select"
                value={remPriority}
                onChange={(e) => setRemPriority(e.target.value as TaskPriority)}
                aria-label="Reminder priority"
                style={{ maxWidth: 105 }}
              >
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <button type="submit" className="btn btn-primary btn-sm" disabled={remSaving}>
                {remSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
            {remError ? (
              <div className="form-error" role="alert">
                {remError}
              </div>
            ) : null}
          </form>
        ) : null}

        <ModuleInlineStatus
          status={moduleStates.reminders.status}
          error={moduleStates.reminders.error}
          label="reminders"
          hasExistingData={snapshot.reminders.length > 0}
          onRetry={() => retryModule('reminders')}
        />

        {snapshot.reminders.length === 0 ? (
          moduleStates.reminders.status === 'loading' ? null : (
          <EmptyState
            title="No upcoming reminders"
            description="Click + above to create a reminder saved to your account."
            icon={<Bell size={20} aria-hidden="true" />}
          />
          )
        ) : (
          <div className="item-list">
            {snapshot.reminders.map((reminder) => (
              <div
                key={reminder.id}
                className="habit-row"
                style={reminder.status === 'dismissed' ? { opacity: 0.6 } : undefined}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="habit-name">{reminder.title}</div>
                  <div className="habit-sub tabular">
                    {reminder.triggerLabel} · {reminder.channel.replace('_', '-')}
                    {reminder.status === 'dismissed' ? ' · dismissed' : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                  <Badge
                    tone={
                      reminder.priority === 'urgent'
                        ? 'rose'
                        : reminder.priority === 'high'
                          ? 'amber'
                          : 'primary'
                    }
                  >
                    {reminder.relatedModule}
                  </Badge>
                  {reminder.status !== 'dismissed' ? (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => dismissReminder(reminder.id)}
                      aria-label={`Dismiss reminder "${reminder.title}"`}
                      title="Dismiss reminder"
                    >
                      <Check size={13} aria-hidden="true" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="icon-btn danger"
                    onClick={() => deleteReminder(reminder.id)}
                    aria-label={`Delete reminder "${reminder.title}"`}
                    title="Delete reminder"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
