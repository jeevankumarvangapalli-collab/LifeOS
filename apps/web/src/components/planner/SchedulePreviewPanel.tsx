import { useMemo, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react'
import type {
  PlannedScheduleItem,
  PlannerSettings,
  PlannerSuggestion,
  ScheduleBlock,
  ScheduleCategory,
  ScheduleConflict,
  TaskItem,
} from '@shared/types'
import { SCHEDULE_CATEGORY_META } from '@shared/constants'
import {
  formatMinutesDuration,
  formatMinutesLabel,
  formatRangeLabel,
  isBlockFixed,
  parseTimeInputToMinutes,
  validateProposedTimeline,
} from '@/planner'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/StateViews'
import type { AddScheduleBlockInput } from '@/context/DashboardContext'

type PreviewMode = 'diff' | 'current' | 'projected'

interface SchedulePreviewPanelProps {
  schedule: ScheduleBlock[]
  tasks: TaskItem[]
  conflicts: ScheduleConflict[]
  pendingSuggestions: PlannerSuggestion[]
  settings: PlannerSettings
  onAddBlock: (
    input: AddScheduleBlockInput,
  ) =>
    | { ok: true }
    | { ok: false; error: string }
    | Promise<{ ok: true } | { ok: false; error: string }>
  onDeleteBlock: (blockId: string) => void
  onToggleBlockFixed: (blockId: string) => void
}

function buildLivePreviewItems(
  schedule: ScheduleBlock[],
  tasks: TaskItem[],
  conflicts: ScheduleConflict[],
  pendingSuggestions: PlannerSuggestion[],
): PlannedScheduleItem[] {
  const conflictIds = new Set<string>()
  for (const conflict of conflicts) {
    conflictIds.add(conflict.blockAId)
    conflictIds.add(conflict.blockBId)
  }

  const moveByBlockId = new Map<string, PlannerSuggestion>()
  const addedSuggestions: PlannerSuggestion[] = []

  for (const sug of pendingSuggestions) {
    if (sug.status !== 'pending') continue
    if (sug.type === 'resolve_conflict' && sug.targetBlockId) {
      moveByBlockId.set(sug.targetBlockId, sug)
    } else if (sug.type === 'reschedule_task' || sug.type === 'add_break') {
      addedSuggestions.push(sug)
    }
  }

  const items: PlannedScheduleItem[] = schedule.map((block) => {
    const move = moveByBlockId.get(block.id)
    if (move) {
      return {
        id: block.id,
        title: block.title,
        subject: block.subject,
        location: block.location,
        startMinutes: move.proposedStartMinutes,
        endMinutes: move.proposedEndMinutes,
        originalStartMinutes: block.startMinutes,
        originalEndMinutes: block.endMinutes,
        category: block.category,
        completed: block.completed,
        isFixed: false,
        changeType: 'moved',
        explanation: move.modifiedByUser
          ? `Your modified preview move (${move.reason})`
          : move.reason,
        suggestionId: move.id,
        sourceBlockId: block.id,
        linkedTaskId: block.linkedTaskId,
      }
    }
    return {
      id: block.id,
      title: block.title,
      subject: block.subject,
      location: block.location,
      startMinutes: block.startMinutes,
      endMinutes: block.endMinutes,
      category: block.category,
      completed: block.completed,
      isFixed: isBlockFixed(block),
      changeType: conflictIds.has(block.id) ? 'conflict' : 'unchanged',
      explanation: conflictIds.has(block.id)
        ? 'Currently overlapping with another scheduled block.'
        : isBlockFixed(block)
          ? 'Fixed commitment kept untouched.'
          : 'Flexible existing block.',
      sourceBlockId: block.id,
      linkedTaskId: block.linkedTaskId,
    }
  })

  for (const sug of addedSuggestions) {
    const linkedTask =
      sug.type === 'reschedule_task' && sug.targetTaskId
        ? tasks.find((task) => task.id === sug.targetTaskId)
        : undefined
    items.push({
      id: `preview-${sug.id}`,
      title: linkedTask ? linkedTask.title : sug.title,
      subject: linkedTask?.subject,
      location:
        sug.type === 'add_break' ? 'Recovery buffer' : 'Proposed (not saved yet)',
      startMinutes: sug.proposedStartMinutes,
      endMinutes: sug.proposedEndMinutes,
      category: sug.type === 'add_break' ? 'break' : 'study',
      completed: false,
      isFixed: false,
      changeType: sug.type === 'add_break' ? 'added_break' : 'added_task',
      explanation: sug.modifiedByUser
        ? `Your modified proposal awaiting approval. ${sug.reason}`
        : sug.reason,
      suggestionId: sug.id,
      linkedTaskId: sug.targetTaskId,
    })
  }

  return items.sort(
    (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes,
  )
}

export function SchedulePreviewPanel({
  schedule,
  tasks,
  conflicts,
  pendingSuggestions,
  settings,
  onAddBlock,
  onDeleteBlock,
  onToggleBlockFixed,
}: SchedulePreviewPanelProps) {
  const [mode, setMode] = useState<PreviewMode>('diff')
  const [showAddForm, setShowAddForm] = useState(false)
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [category, setCategory] = useState<ScheduleCategory>('lecture')
  const [startStr, setStartStr] = useState('14:30')
  const [endStr, setEndStr] = useState('15:30')
  const [markFixed, setMarkFixed] = useState(true)
  const [formError, setFormError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const currentItems = useMemo<PlannedScheduleItem[]>(() => {
    const conflictIds = new Set<string>()
    for (const conflict of conflicts) {
      conflictIds.add(conflict.blockAId)
      conflictIds.add(conflict.blockBId)
    }
    return [...schedule]
      .sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes)
      .map((block) => ({
        id: block.id,
        title: block.title,
        subject: block.subject,
        location: block.location,
        startMinutes: block.startMinutes,
        endMinutes: block.endMinutes,
        category: block.category,
        completed: block.completed,
        isFixed: isBlockFixed(block),
        changeType: conflictIds.has(block.id) ? 'conflict' : 'unchanged',
        explanation: conflictIds.has(block.id)
          ? 'Overlap detected on your current live schedule.'
          : isBlockFixed(block)
            ? 'Fixed commitment (not moved automatically).'
            : 'Flexible block.',
        sourceBlockId: block.id,
        linkedTaskId: block.linkedTaskId,
      }))
  }, [schedule, conflicts])

  const previewItems = useMemo(
    () => buildLivePreviewItems(schedule, tasks, conflicts, pendingSuggestions),
    [schedule, tasks, conflicts, pendingSuggestions],
  )

  const previewValidation = useMemo(
    () => validateProposedTimeline(previewItems, settings),
    [previewItems, settings],
  )

  const displayItems =
    mode === 'current'
      ? currentItems
      : mode === 'projected'
        ? previewItems
        : previewItems

  const pendingChangeCount = pendingSuggestions.filter(
    (item) => item.status === 'pending',
  ).length

  const handleAddSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const startMinutes = parseTimeInputToMinutes(startStr)
    const endMinutes = parseTimeInputToMinutes(endStr)
    if (startMinutes === null || endMinutes === null) {
      setFormError('Enter valid start and end times.')
      return
    }
    setIsSaving(true)
    setFormError(null)
    try {
      const result = await onAddBlock({
        title,
        subject,
        startMinutes,
        endMinutes,
        category,
        isFixed: markFixed,
      })
      if (!result.ok) {
        setFormError(result.error)
        return
      }
      setTitle('')
      setSubject('')
      setFormError(null)
      setShowAddForm(false)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Card id="recommended-schedule">
      <CardHeader
        title="Recommended Daily Schedule"
        subtitle={
          mode === 'current'
            ? 'Your actual saved schedule (no pending proposals applied)'
            : `${pendingChangeCount} pending proposal${pendingChangeCount === 1 ? '' : 's'} previewed · nothing applied until accepted`
        }
        icon={<CalendarDays size={16} />}
        action={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <div className="filter-tabs" role="group" aria-label="Schedule preview mode">
              {(
                [
                  { id: 'diff', label: 'Preview Diff' },
                  { id: 'projected', label: 'Projected' },
                  { id: 'current', label: 'Current' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={mode === tab.id}
                  className={`filter-tab ${mode === tab.id ? 'active' : ''}`}
                  onClick={() => setMode(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setShowAddForm((prev) => !prev)
                setFormError(null)
              }}
              aria-expanded={showAddForm}
            >
              <Plus size={14} aria-hidden="true" />
              Add block
            </button>
          </div>
        }
      />

      {showAddForm ? (
        <form className="quick-block-form" onSubmit={handleAddSubmit} noValidate>
          <input
            type="text"
            className="field-input full-span"
            placeholder="Class, lab, or appointment title (e.g., Physics Lab)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Schedule block title"
          />
          <input
            type="text"
            className="field-input"
            placeholder="Subject (optional)"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            aria-label="Block subject"
          />
          <select
            className="field-select"
            value={category}
            onChange={(e) => {
              const nextCat = e.target.value as ScheduleCategory
              setCategory(nextCat)
              setMarkFixed(nextCat !== 'study')
            }}
            aria-label="Block category"
          >
            <option value="lecture">Lecture</option>
            <option value="lab">Lab</option>
            <option value="study">Deep Study</option>
            <option value="fitness">Fitness</option>
            <option value="personal">Appointment / Personal</option>
            <option value="break">Break</option>
          </select>
          <input
            type="time"
            className="field-input tabular"
            value={startStr}
            onChange={(e) => setStartStr(e.target.value)}
            aria-label="Block start time"
          />
          <input
            type="time"
            className="field-input tabular"
            value={endStr}
            onChange={(e) => setEndStr(e.target.value)}
            aria-label="Block end time"
          />
          <label className="planner-checkbox full-span">
            <input
              type="checkbox"
              checked={markFixed}
              onChange={(e) => setMarkFixed(e.target.checked)}
            />
            <span>Fixed commitment (planner will avoid moving this block)</span>
          </label>
          <div className="full-span" style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="btn btn-primary btn-sm" disabled={isSaving}>
              {isSaving ? 'Saving…' : 'Add to schedule'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowAddForm(false)}
            >
              Cancel
            </button>
          </div>
          {formError ? (
            <div className="form-error" role="alert">
              {formError}
            </div>
          ) : null}
        </form>
      ) : null}

      {mode !== 'current' && !previewValidation.isValid ? (
        <div className="info-banner error" style={{ marginBottom: 12 }} role="alert">
          <span>
            <strong>Preview validation alert:</strong> {previewValidation.errors[0]}
          </span>
        </div>
      ) : null}

      {displayItems.length === 0 ? (
        <EmptyState
          title="No scheduled blocks or proposals"
          description="Add a class or task, then click Regenerate Plan to see your daily schedule preview."
          icon={<CalendarDays size={20} aria-hidden="true" />}
        />
      ) : (
        <div className="timeline-list">
          {displayItems.map((item) => {
            const meta = SCHEDULE_CATEGORY_META[item.category]
            const duration = item.endMinutes - item.startMinutes
            const isProposal =
              item.changeType === 'added_task' || item.changeType === 'added_break'
            const isMoved = item.changeType === 'moved'
            const isConflict = item.changeType === 'conflict'

            const itemClass = [
              'timeline-item',
              isConflict ? 'conflict' : '',
              isProposal && mode === 'diff' ? 'timeline-proposal' : '',
              isMoved && mode === 'diff' ? 'timeline-moved' : '',
              item.completed ? 'completed' : '',
            ]
              .filter(Boolean)
              .join(' ')

            const barColor = isConflict
              ? '#fbbf24'
              : isProposal
                ? item.changeType === 'added_break'
                  ? '#94a3b8'
                  : '#34d399'
                : isMoved
                  ? '#38bdf8'
                  : meta.color

            return (
              <div key={item.id} className={itemClass}>
                <div className="timeline-time tabular">
                  <span>{formatMinutesLabel(item.startMinutes)}</span>
                  <span className="timeline-time-end">
                    {formatMinutesLabel(item.endMinutes)}
                  </span>
                </div>

                <div className="timeline-rail" aria-hidden="true">
                  <div className="timeline-bar" style={{ backgroundColor: barColor }} />
                </div>

                <div className="timeline-body planner-timeline-body">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="timeline-title">{item.title}</div>
                    <div className="timeline-meta tabular">
                      {item.subject ? <span>{item.subject}</span> : null}
                      <span>{formatMinutesDuration(duration)}</span>
                      {item.location ? <span>{item.location}</span> : null}
                    </div>
                    {isMoved &&
                    mode === 'diff' &&
                    item.originalStartMinutes !== undefined &&
                    item.originalEndMinutes !== undefined ? (
                      <div className="timeline-diff-row tabular">
                        <span>
                          {formatRangeLabel(
                            item.originalStartMinutes,
                            item.originalEndMinutes,
                          )}
                        </span>
                        <ArrowRight size={11} aria-hidden="true" />
                        <span style={{ color: '#7dd3fc' }}>
                          {formatRangeLabel(item.startMinutes, item.endMinutes)}
                        </span>
                      </div>
                    ) : null}
                    {mode === 'diff' && (isProposal || isMoved || isConflict) ? (
                      <p className="timeline-explanation">{item.explanation}</p>
                    ) : null}
                  </div>

                  <div className="timeline-badges planner-item-actions">
                    {isConflict ? (
                      <Badge tone="amber">
                        <AlertTriangle size={11} aria-hidden="true" />
                        Overlap
                      </Badge>
                    ) : isProposal && mode !== 'current' ? (
                      <Badge tone={item.changeType === 'added_break' ? 'neutral' : 'emerald'}>
                        {item.changeType === 'added_break' ? 'Break preview' : 'Proposed'}
                      </Badge>
                    ) : isMoved && mode !== 'current' ? (
                      <Badge tone="cyan">Moved preview</Badge>
                    ) : (
                      <Badge tone={item.completed ? 'emerald' : 'neutral'}>
                        {item.completed ? 'Done' : meta.label}
                      </Badge>
                    )}

                    {item.sourceBlockId ? (
                      <>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => onToggleBlockFixed(item.sourceBlockId!)}
                          title={
                            item.isFixed
                              ? 'Fixed commitment — click to allow planner to move'
                              : 'Flexible block — click to lock as fixed'
                          }
                          aria-label={
                            item.isFixed
                              ? `Unlock "${item.title}"`
                              : `Lock "${item.title}" as fixed`
                          }
                        >
                          {item.isFixed ? (
                            <Lock size={13} aria-hidden="true" />
                          ) : (
                            <Unlock size={13} aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          onClick={() => onDeleteBlock(item.sourceBlockId!)}
                          title="Remove block from schedule"
                          aria-label={`Remove "${item.title}" from schedule`}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}
