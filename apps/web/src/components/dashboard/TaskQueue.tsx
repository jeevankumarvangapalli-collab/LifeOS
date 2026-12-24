import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, CheckSquare, Edit3, Plus, Search, Trash2 } from 'lucide-react'
import type { TaskItem, TaskPriority } from '@shared/types'
import { PRIORITY_META } from '@shared/constants'
import { useDashboard } from '@/context/DashboardContext'
import {
  evaluateTaskDeadline,
  formatMinutesLabel,
  getDefaultReferenceClock,
  parseDueTimeMinutes,
} from '@/planner'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge, type BadgeTone } from '@/components/ui/Badge'
import { EmptyState, ModuleInlineStatus } from '@/components/ui/StateViews'
import { TaskEditModal } from '@/components/tasks/TaskEditModal'
import { ConfirmDeleteDialog } from '@/components/tasks/ConfirmDeleteDialog'
import { formatDuration } from '@/utils/formatters'

type TaskFilter = 'all' | 'pending' | 'in_progress' | 'high' | 'done'
type TaskSort = 'default' | 'priority' | 'due'
type DuePreset = 'Today' | 'Tomorrow' | 'This week' | 'Overdue' | 'custom'

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
}

function priorityToTone(priority: TaskPriority): BadgeTone {
  switch (priority) {
    case 'urgent':
      return 'rose'
    case 'high':
      return 'amber'
    case 'medium':
      return 'primary'
    default:
      return 'neutral'
  }
}

interface TaskQueueProps {
  /** Enables search, priority/status filters, and sorting on the dedicated /tasks page. */
  fullView?: boolean
}

export function TaskQueue({ fullView = false }: TaskQueueProps) {
  const {
    isLiveDb,
    snapshot,
    moduleStates,
    retryModule,
    toggleTaskCompletion,
    addQuickTask,
    updateTask,
    deleteTask,
  } = useDashboard()

  const [filter, setFilter] = useState<TaskFilter>('all')
  const [sortBy, setSortBy] = useState<TaskSort>('default')
  const [searchQuery, setSearchQuery] = useState('')
  const [showAddForm, setShowAddForm] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [subject, setSubject] = useState('CS301')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [minutes, setMinutes] = useState('45')
  const [duePreset, setDuePreset] = useState<DuePreset>('Today')
  const [customDueDate, setCustomDueDate] = useState('')
  const [dueTime, setDueTime] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const [editingTask, setEditingTask] = useState<TaskItem | null>(null)
  const [deletingTask, setDeletingTask] = useState<TaskItem | null>(null)

  const referenceClock = getDefaultReferenceClock()

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    const filtered = snapshot.tasks.filter((task) => {
      if (filter === 'high') {
        if (
          !((task.priority === 'urgent' || task.priority === 'high') && task.status !== 'completed')
        ) {
          return false
        }
      } else if (filter === 'pending') {
        if (task.status !== 'pending') return false
      } else if (filter === 'in_progress') {
        if (task.status !== 'in_progress') return false
      } else if (filter === 'done') {
        if (task.status !== 'completed') return false
      }

      if (query) {
        const hay = `${task.title} ${task.subject} ${task.description ?? ''}`.toLowerCase()
        if (!hay.includes(query)) return false
      }

      return true
    })

    if (sortBy === 'priority') {
      return [...filtered].sort(
        (a, b) =>
          Number(a.status === 'completed') - Number(b.status === 'completed') ||
          PRIORITY_ORDER[b.priority] - PRIORITY_ORDER[a.priority],
      )
    }
    if (sortBy === 'due') {
      return [...filtered].sort((a, b) => {
        const aTime = a.dueAt ? new Date(a.dueAt).getTime() : Number.POSITIVE_INFINITY
        const bTime = b.dueAt ? new Date(b.dueAt).getTime() : Number.POSITIVE_INFINITY
        return aTime - bTime
      })
    }
    return filtered
  }, [snapshot.tasks, filter, searchQuery, sortBy])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (duePreset === 'custom' && !customDueDate.trim()) {
      setFormError('Choose a due date or switch deadline preset.')
      return
    }
    const resolvedDueLabel =
      duePreset === 'custom' ? customDueDate.trim() : duePreset
    const parsedTime = dueTime.trim() ? parseDueTimeMinutes(dueTime) : null
    const formattedDueTime =
      parsedTime !== null ? formatMinutesLabel(parsedTime) : undefined
    setIsSaving(true)
    setFormError(null)
    try {
      const result = await addQuickTask({
        title,
        description: description.trim() || undefined,
        subject,
        priority,
        estimatedMinutes: Number(minutes),
        dueLabel: resolvedDueLabel,
        dueDate: duePreset === 'custom' ? customDueDate.trim() : undefined,
        dueTime: formattedDueTime,
      })
      if (!result.ok) {
        setFormError(result.error)
        return
      }
      setTitle('')
      setDescription('')
      setMinutes('45')
      setDuePreset('Today')
      setCustomDueDate('')
      setDueTime('')
      setFormError(null)
      setShowAddForm(false)
      setFilter('all')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <>
      <Card id="tasks-section">
        <CardHeader
          title={fullView ? 'All Tasks' : 'Priority Task Queue'}
          subtitle={
            isLiveDb
              ? 'Synced with Supabase tasks (RLS protected)'
              : 'Preview mode — changes stay in local preview storage'
          }
          icon={<CheckSquare size={16} />}
          action={
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <div className="filter-tabs" role="group" aria-label="Filter tasks">
                {(
                  (fullView
                    ? ['all', 'pending', 'in_progress', 'high', 'done']
                    : ['all', 'pending', 'high', 'done']) as readonly TaskFilter[]
                ).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    aria-pressed={filter === tab}
                    className={`filter-tab ${filter === tab ? 'active' : ''}`}
                    onClick={() => setFilter(tab)}
                  >
                    {tab === 'all'
                      ? 'All'
                      : tab === 'pending'
                        ? 'Pending'
                        : tab === 'in_progress'
                          ? 'In progress'
                          : tab === 'high'
                            ? 'High'
                            : 'Done'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setShowAddForm((prev) => !prev)
                  setFormError(null)
                }}
                aria-expanded={showAddForm}
              >
                <Plus size={14} aria-hidden="true" />
                Add task
              </button>
            </div>
          }
        />

        {fullView ? (
          <div className="tasks-toolbar">
            <div className="tasks-search-wrap">
              <Search size={14} className="tasks-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="field-input tasks-search-input"
                placeholder="Search title, subject, or description…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search tasks"
              />
            </div>
            <select
              className="field-select tasks-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as TaskSort)}
              aria-label="Sort tasks"
            >
              <option value="default">Sort: Default</option>
              <option value="priority">Sort: Priority</option>
              <option value="due">Sort: Due date</option>
            </select>
          </div>
        ) : null}

        {showAddForm ? (
          <form className="quick-task-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
            <input
              type="text"
              className="field-input full-span"
              placeholder="Task title (e.g., Revise Graph Algorithms)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="New task title"
              autoFocus
            />
            <input
              type="text"
              className="field-input full-span"
              placeholder="Description (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              aria-label="New task description"
            />
            <input
              type="text"
              className="field-input"
              placeholder="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              aria-label="Task subject"
            />
            <select
              className="field-select"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              aria-label="Task priority"
            >
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <input
              type="number"
              min={5}
              max={480}
              step={5}
              className="field-input tabular"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              aria-label="Estimated minutes"
              title="Estimated minutes"
            />
            <select
              className="field-select"
              value={duePreset}
              onChange={(e) => setDuePreset(e.target.value as DuePreset)}
              aria-label="Task deadline"
            >
              <option value="Today">Due: Today</option>
              <option value="Tomorrow">Due: Tomorrow</option>
              <option value="This week">Due: This week</option>
              <option value="Overdue">Due: Overdue</option>
              <option value="custom">Custom date…</option>
            </select>
            <div className="quick-task-footer-row full-span">
              {duePreset === 'custom' ? (
                <input
                  type="date"
                  className="field-input tabular"
                  value={customDueDate}
                  onChange={(e) => setCustomDueDate(e.target.value)}
                  aria-label="Custom due date"
                />
              ) : null}
              <input
                type="time"
                className="field-input tabular"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                aria-label="Optional due time"
                title="Optional due time"
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm quick-task-save"
                disabled={isSaving}
              >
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
          status={moduleStates.tasks.status}
          error={moduleStates.tasks.error}
          label="tasks"
          hasExistingData={snapshot.tasks.length > 0}
          onRetry={() => retryModule('tasks')}
        />

        {filteredTasks.length === 0 ? (
          moduleStates.tasks.status === 'loading' ? null : (
            <EmptyState
              title={
                snapshot.tasks.length === 0
                  ? 'No tasks yet'
                  : 'No tasks match this filter'
              }
              description={
                snapshot.tasks.length === 0
                  ? 'Use “Add task” above to create your first task.'
                  : 'Try another filter tab or search query.'
              }
              icon={<CheckSquare size={20} aria-hidden="true" />}
            />
          )
        ) : (
          <div className="task-list">
            {filteredTasks.map((task) => {
              const isDone = task.status === 'completed'
              const isInProgress = task.status === 'in_progress'
              const deadlineInfo = !isDone
                ? evaluateTaskDeadline(task, referenceClock)
                : null

              return (
                <div key={task.id} className="task-row">
                  <div className="task-row-left">
                    <button
                      type="button"
                      className={`check-toggle ${isDone ? 'checked' : ''}`}
                      onClick={() => toggleTaskCompletion(task.id)}
                      aria-label={
                        isDone
                          ? `Mark "${task.title}" incomplete`
                          : `Mark "${task.title}" completed`
                      }
                      aria-pressed={isDone}
                    >
                      {isDone ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : null}
                    </button>
                    <div style={{ minWidth: 0 }}>
                      <div className={`task-title ${isDone ? 'done' : ''}`}>
                        {task.title}
                      </div>
                      {task.description ? (
                        <p className="task-desc">{task.description}</p>
                      ) : null}
                      <div className="task-meta-row tabular">
                        <span>{task.subject}</span>
                        <span>·</span>
                        <span>
                          {task.dueLabel}
                          {task.dueTime ? ` · ${task.dueTime}` : ''}
                        </span>
                        <span>·</span>
                        <span>{formatDuration(task.estimatedMinutes)}</span>
                        {task.isPreview ? (
                          <>
                            <span>·</span>
                            <span style={{ color: '#97a4ff' }}>Local</span>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="task-row-right">
                    {isInProgress ? (
                      <Badge tone="cyan">In progress</Badge>
                    ) : null}
                    {deadlineInfo?.isOverdue ? (
                      <Badge tone="rose">Overdue</Badge>
                    ) : null}
                    <Badge tone={priorityToTone(task.priority)}>
                      {PRIORITY_META[task.priority].label}
                    </Badge>
                    <div className="task-action-buttons">
                      <button
                        type="button"
                        className="task-action-btn"
                        onClick={() => setEditingTask(task)}
                        aria-label={`Edit task "${task.title}"`}
                        title="Edit task"
                      >
                        <Edit3 size={13} aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        className="task-action-btn danger"
                        onClick={() => setDeletingTask(task)}
                        aria-label={`Delete task "${task.title}"`}
                        title="Delete task"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {!fullView ? (
          <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
            <Link to="/tasks" className="btn btn-ghost btn-sm">
              Open Task Manager
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        ) : null}
      </Card>

      {editingTask ? (
        <TaskEditModal
          task={editingTask}
          isLiveDb={isLiveDb}
          onSave={updateTask}
          onClose={() => setEditingTask(null)}
        />
      ) : null}

      {deletingTask ? (
        <ConfirmDeleteDialog
          title="Delete Task"
          itemName={deletingTask.title}
          description={
            isLiveDb
              ? 'This permanently removes the task from your Supabase account.'
              : 'This removes the task from the current preview.'
          }
          onConfirm={() => deleteTask(deletingTask.id)}
          onClose={() => setDeletingTask(null)}
        />
      ) : null}
    </>
  )
}
