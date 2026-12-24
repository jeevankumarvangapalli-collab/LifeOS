import { useEffect, useState, type FormEvent } from 'react'
import { AlertTriangle, Loader2, Save, X } from 'lucide-react'
import type { TaskItem, TaskPriority, TaskStatus } from '@shared/types'
import type { ActionResult, UpdateTaskFormInput } from '@/context/DashboardContext'
import { minutesToTimeInputValue, parseDueTimeMinutes } from '@/planner'

interface TaskEditModalProps {
  task: TaskItem
  isLiveDb: boolean
  onSave: (taskId: string, input: UpdateTaskFormInput) => Promise<ActionResult>
  onClose: () => void
}

function getInitialTimeInput(task: TaskItem): string {
  if (task.dueAt) {
    const d = new Date(task.dueAt)
    if (!Number.isNaN(d.getTime())) {
      return minutesToTimeInputValue(d.getHours() * 60 + d.getMinutes())
    }
  }
  const parsed = parseDueTimeMinutes(task.dueTime)
  return parsed !== null ? minutesToTimeInputValue(parsed) : ''
}

function getInitialDateInput(task: TaskItem): string {
  if (task.dueAt) {
    const d = new Date(task.dueAt)
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      return `${y}-${m}-${day}`
    }
  }
  if (task.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate)) {
    return task.dueDate
  }
  return ''
}

export function TaskEditModal({
  task,
  isLiveDb,
  onSave,
  onClose,
}: TaskEditModalProps) {
  const [title, setTitle] = useState(task.title)
  const [description, setDescription] = useState(task.description ?? '')
  const [subject, setSubject] = useState(task.subject)
  const [dueDate, setDueDate] = useState(() => getInitialDateInput(task))
  const [dueTime, setDueTime] = useState(() => getInitialTimeInput(task))
  const [priority, setPriority] = useState<TaskPriority>(task.priority)
  const [status, setStatus] = useState<TaskStatus>(task.status)
  const [estimatedMinutes, setEstimatedMinutes] = useState(
    String(task.estimatedMinutes),
  )
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSaving) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isSaving, onClose])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    const cleanTitle = title.trim()
    if (cleanTitle.length < 3) {
      setError('Task title must be at least 3 characters.')
      return
    }
    const mins = Number(estimatedMinutes)
    if (!Number.isFinite(mins) || mins < 5 || mins > 480) {
      setError('Estimated time must be between 5 and 480 minutes.')
      return
    }

    setIsSaving(true)
    try {
      const result = await onSave(task.id, {
        title: cleanTitle,
        description,
        subject,
        priority,
        status,
        estimatedMinutes: mins,
        dueDate: dueDate.trim() ? dueDate.trim() : null,
        dueTime: dueDate.trim() && dueTime.trim() ? dueTime.trim() : null,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      onClose()
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose()
      }}
    >
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-task-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="edit-task-title" className="modal-title">
              Edit Task
            </h2>
            <p className="modal-subtitle">
              {isLiveDb
                ? 'Updates save directly to your Supabase account.'
                : 'Updates apply to the active preview mode.'}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close edit task dialog"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        {error ? (
          <div className="auth-alert error" role="alert">
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <form className="modal-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <label className="planner-field">
            <span className="planner-field-label">Title</span>
            <input
              type="text"
              className="field-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isSaving}
              placeholder="Task title"
              autoFocus
              required
            />
          </label>

          <label className="planner-field">
            <span className="planner-field-label">Description (optional)</span>
            <textarea
              className="field-input modal-textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSaving}
              placeholder="Notes, subtasks, links, or submission details…"
              rows={3}
            />
          </label>

          <div className="modal-grid-2">
            <label className="planner-field">
              <span className="planner-field-label">Due date</span>
              <input
                type="date"
                className="field-input tabular"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                disabled={isSaving}
              />
            </label>

            <label className="planner-field">
              <span className="planner-field-label">Due time (optional)</span>
              <input
                type="time"
                className="field-input tabular"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                disabled={isSaving || !dueDate}
              />
            </label>
          </div>

          {dueDate ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ alignSelf: 'flex-start', paddingLeft: 0 }}
              onClick={() => {
                setDueDate('')
                setDueTime('')
              }}
              disabled={isSaving}
            >
              Clear due date
            </button>
          ) : null}

          <div className="modal-grid-2">
            <label className="planner-field">
              <span className="planner-field-label">Priority</span>
              <select
                className="field-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                disabled={isSaving}
              >
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>

            <label className="planner-field">
              <span className="planner-field-label">Status</span>
              <select
                className="field-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                disabled={isSaving}
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In progress</option>
                <option value="completed">Completed</option>
              </select>
            </label>
          </div>

          <div className="modal-grid-2">
            <label className="planner-field">
              <span className="planner-field-label">Subject</span>
              <input
                type="text"
                className="field-input"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                disabled={isSaving}
                placeholder="e.g., CS301"
              />
            </label>

            <label className="planner-field">
              <span className="planner-field-label">Estimated minutes</span>
              <input
                type="number"
                min={5}
                max={480}
                step={5}
                className="field-input tabular"
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(e.target.value)}
                disabled={isSaving}
              />
            </label>
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onClose}
              disabled={isSaving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={isSaving}
            >
              {isSaving ? (
                <>
                  <Loader2 size={14} className="auth-spinner" aria-hidden="true" />
                  Saving…
                </>
              ) : (
                <>
                  <Save size={14} aria-hidden="true" />
                  Save changes
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
