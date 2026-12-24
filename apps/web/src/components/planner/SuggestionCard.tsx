import { useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Edit3,
  RotateCcw,
  X,
} from 'lucide-react'
import type {
  PlannerAlternativeSlot,
  PlannerSettings,
  PlannerSuggestion,
  ScheduleBlock,
} from '@shared/types'
import {
  formatMinutesDuration,
  formatRangeLabel,
  minutesToTimeInputValue,
  parseTimeInputToMinutes,
  validateSuggestionAgainstSchedule,
  validateSuggestionMove,
} from '@/planner'
import { Badge } from '@/components/ui/Badge'

interface SuggestionCardProps {
  suggestion: PlannerSuggestion
  schedule: ScheduleBlock[]
  settings: PlannerSettings
  fallbackAlternatives?: PlannerAlternativeSlot[]
  onAccept: (
    id: string,
  ) =>
    | { ok: true }
    | { ok: false; error: string }
    | Promise<{ ok: true } | { ok: false; error: string }>
  onReject: (id: string) => void
  onModify: (
    id: string,
    startMinutes: number,
    endMinutes: number,
  ) => { ok: true } | { ok: false; error: string }
  onRestore?: (id: string) => void
  compact?: boolean
}

export function SuggestionCard({
  suggestion,
  schedule,
  settings,
  fallbackAlternatives,
  onAccept,
  onReject,
  onModify,
  onRestore,
  compact = false,
}: SuggestionCardProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [isAccepting, setIsAccepting] = useState(false)
  const [startStr, setStartStr] = useState(() =>
    minutesToTimeInputValue(suggestion.proposedStartMinutes),
  )
  const [endStr, setEndStr] = useState(() =>
    minutesToTimeInputValue(suggestion.proposedEndMinutes),
  )
  const [actionError, setActionError] = useState<string | null>(null)

  const liveValidation = validateSuggestionAgainstSchedule(
    suggestion,
    schedule,
    settings,
  )

  const alternatives =
    suggestion.alternatives && suggestion.alternatives.length > 0
      ? suggestion.alternatives
      : fallbackAlternatives ?? []

  const openEditor = () => {
    setStartStr(minutesToTimeInputValue(suggestion.proposedStartMinutes))
    setEndStr(minutesToTimeInputValue(suggestion.proposedEndMinutes))
    setActionError(null)
    setIsEditing(true)
  }

  const draftStart = parseTimeInputToMinutes(startStr)
  const draftEnd = parseTimeInputToMinutes(endStr)
  const draftValidation =
    isEditing && draftStart !== null && draftEnd !== null
      ? validateSuggestionMove(draftStart, draftEnd, schedule, settings, {
          ignoreBlockId:
            suggestion.type === 'resolve_conflict'
              ? suggestion.targetBlockId
              : undefined,
          minDurationMinutes: 5,
        })
      : null

  const handleSaveModify = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (draftStart === null || draftEnd === null) {
      setActionError('Enter valid start and end times.')
      return
    }
    const result = onModify(suggestion.id, draftStart, draftEnd)
    if (!result.ok) {
      setActionError(result.error)
      return
    }
    setActionError(null)
    setIsEditing(false)
  }

  const handlePickAlternative = (alt: PlannerAlternativeSlot) => {
    setActionError(null)
    const result = onModify(suggestion.id, alt.startMinutes, alt.endMinutes)
    if (!result.ok) {
      setActionError(result.error)
      return
    }
    setStartStr(minutesToTimeInputValue(alt.startMinutes))
    setEndStr(minutesToTimeInputValue(alt.endMinutes))
    setIsEditing(false)
  }

  const handleAccept = async () => {
    setActionError(null)
    setIsAccepting(true)
    try {
      const result = await onAccept(suggestion.id)
      if (!result.ok) {
        setActionError(result.error)
      }
    } finally {
      setIsAccepting(false)
    }
  }

  const durationMinutes = Math.max(
    0,
    suggestion.proposedEndMinutes - suggestion.proposedStartMinutes,
  )

  return (
    <div
      className={`suggestion-card ${
        suggestion.status === 'dismissed' ? 'suggestion-dismissed' : ''
      } ${!liveValidation.isValid && suggestion.status === 'pending' ? 'suggestion-invalid' : ''}`}
    >
      <div className="suggestion-head">
        <div style={{ minWidth: 0 }}>
          <div className="suggestion-title">{suggestion.title}</div>
          {!compact && suggestion.ruleTags && suggestion.ruleTags.length > 0 ? (
            <div className="suggestion-tags">
              {suggestion.ruleTags.map((tag) => (
                <span key={tag} className="rule-tag">
                  {tag}
                </span>
              ))}
              {suggestion.modifiedByUser ? (
                <span className="rule-tag modified">Modified by you</span>
              ) : null}
            </div>
          ) : suggestion.modifiedByUser ? (
            <div className="suggestion-tags">
              <span className="rule-tag modified">Modified by you</span>
            </div>
          ) : null}
        </div>
        <div className="suggestion-badges">
          {suggestion.status === 'approved' ? (
            <Badge tone="emerald">Accepted</Badge>
          ) : suggestion.status === 'dismissed' ? (
            <Badge tone="neutral">Rejected</Badge>
          ) : (
            <Badge
              tone={
                suggestion.type === 'resolve_conflict'
                  ? 'amber'
                  : suggestion.type === 'add_break'
                    ? 'neutral'
                    : 'cyan'
              }
            >
              {suggestion.confidenceLabel}
            </Badge>
          )}
        </div>
      </div>

      <p className="suggestion-reason">{suggestion.reason}</p>

      <div className="suggestion-shift tabular">
        <span>{suggestion.currentWindowLabel}</span>
        <ArrowRight size={13} aria-hidden="true" />
        <span
          style={{
            color: liveValidation.isValid ? '#6ee7b7' : '#fda4af',
            fontWeight: 600,
          }}
        >
          {formatRangeLabel(
            suggestion.proposedStartMinutes,
            suggestion.proposedEndMinutes,
          )}
        </span>
        <span className="suggestion-dur">({formatMinutesDuration(durationMinutes)})</span>
      </div>

      {suggestion.modifiedByUser &&
      suggestion.originalProposedStartMinutes !== undefined &&
      suggestion.originalProposedEndMinutes !== undefined ? (
        <div className="suggestion-orig-note tabular">
          Original planner proposal:{' '}
          {formatRangeLabel(
            suggestion.originalProposedStartMinutes,
            suggestion.originalProposedEndMinutes,
          )}
        </div>
      ) : null}

      {suggestion.status === 'pending' && !liveValidation.isValid ? (
        <div className="suggestion-validation error" role="alert">
          <AlertTriangle size={13} aria-hidden="true" />
          <span>{liveValidation.errors[0]}</span>
        </div>
      ) : suggestion.status === 'pending' && liveValidation.warnings.length > 0 ? (
        <div className="suggestion-validation warn" role="status">
          <AlertTriangle size={13} aria-hidden="true" />
          <span>{liveValidation.warnings[0]}</span>
        </div>
      ) : suggestion.status === 'pending' && !compact ? (
        <div className="suggestion-validation ok">
          <CheckCircle2 size={13} aria-hidden="true" />
          <span>Validated · No overlap with your current schedule</span>
        </div>
      ) : null}

      {actionError ? (
        <div className="form-error" role="alert">
          {actionError}
        </div>
      ) : null}

      {suggestion.status === 'pending' && isEditing ? (
        <form className="suggestion-edit-form" onSubmit={handleSaveModify} noValidate>
          <div className="suggestion-edit-grid">
            <label className="planner-field">
              <span className="planner-field-label">New start</span>
              <input
                type="time"
                className="field-input tabular"
                value={startStr}
                onChange={(e) => {
                  setStartStr(e.target.value)
                  setActionError(null)
                }}
              />
            </label>
            <label className="planner-field">
              <span className="planner-field-label">New end</span>
              <input
                type="time"
                className="field-input tabular"
                value={endStr}
                onChange={(e) => {
                  setEndStr(e.target.value)
                  setActionError(null)
                }}
              />
            </label>
          </div>

          {draftValidation ? (
            <div
              className={`suggestion-validation ${
                draftValidation.isValid ? 'ok' : 'error'
              }`}
            >
              {draftValidation.isValid ? (
                <CheckCircle2 size={13} aria-hidden="true" />
              ) : (
                <AlertTriangle size={13} aria-hidden="true" />
              )}
              <span>
                {draftValidation.isValid
                  ? `Preview valid: ${formatRangeLabel(draftStart!, draftEnd!)} (${formatMinutesDuration(draftEnd! - draftStart!)})`
                  : draftValidation.errors[0]}
              </span>
            </div>
          ) : null}

          <div className="suggestion-actions">
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={
                draftStart === null ||
                draftEnd === null ||
                Boolean(draftValidation && !draftValidation.isValid)
              }
            >
              Save preview
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setIsEditing(false)
                setActionError(null)
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {suggestion.status === 'pending' && !compact && alternatives.length > 0 ? (
        <div className="alternatives-box">
          <div className="alternatives-label">Alternative open slots</div>
          <div className="alternatives-chips">
            {alternatives.map((alt) => (
              <button
                key={`${alt.startMinutes}-${alt.endMinutes}`}
                type="button"
                className="alt-slot-chip tabular"
                onClick={() => handlePickAlternative(alt)}
                title={alt.reason}
              >
                {alt.windowLabel}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {suggestion.status === 'pending' ? (
        <div className="suggestion-actions">
          <button
            type="button"
            className="btn btn-approve btn-sm"
            onClick={() => void handleAccept()}
            disabled={!liveValidation.isValid || isAccepting}
          >
            <Check size={13} aria-hidden="true" />
            {isAccepting ? 'Saving…' : 'Accept'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => (isEditing ? setIsEditing(false) : openEditor())}
          >
            <Edit3 size={13} aria-hidden="true" />
            Modify
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onReject(suggestion.id)}
          >
            <X size={13} aria-hidden="true" />
            Reject
          </button>
        </div>
      ) : suggestion.status === 'dismissed' && onRestore ? (
        <div className="suggestion-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onRestore(suggestion.id)}
          >
            <RotateCcw size={13} aria-hidden="true" />
            Restore to pending
          </button>
        </div>
      ) : null}
    </div>
  )
}
