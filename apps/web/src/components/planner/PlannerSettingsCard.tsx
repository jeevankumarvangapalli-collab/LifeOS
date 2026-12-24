import { useState, type FormEvent } from 'react'
import { RotateCcw, SlidersHorizontal } from 'lucide-react'
import type { PlannerSettings } from '@shared/types'
import {
  DEFAULT_PLANNER_SETTINGS,
  formatRangeLabel,
  minutesToTimeInputValue,
  parseTimeInputToMinutes,
} from '@/planner'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'

interface PlannerSettingsCardProps {
  settings: PlannerSettings
  onSave: (
    next: PlannerSettings,
  ) =>
    | { ok: true }
    | { ok: false; error: string }
    | Promise<{ ok: true } | { ok: false; error: string }>
}

export function PlannerSettingsCard({ settings, onSave }: PlannerSettingsCardProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [startStr, setStartStr] = useState(() =>
    minutesToTimeInputValue(settings.workStartMinutes),
  )
  const [endStr, setEndStr] = useState(() =>
    minutesToTimeInputValue(settings.workEndMinutes),
  )
  const [breakMins, setBreakMins] = useState(() => String(settings.breakDurationMinutes))
  const [minSlotMins, setMinSlotMins] = useState(() => String(settings.minSlotMinutes))
  const [autoInsertBreaks, setAutoInsertBreaks] = useState(settings.autoInsertBreaks)
  const [respectPastTime, setRespectPastTime] = useState(settings.respectPastTime)
  const [error, setError] = useState<string | null>(null)
  const [savedFlag, setSavedFlag] = useState(false)

  const syncFormFromSettings = (source: PlannerSettings) => {
    setStartStr(minutesToTimeInputValue(source.workStartMinutes))
    setEndStr(minutesToTimeInputValue(source.workEndMinutes))
    setBreakMins(String(source.breakDurationMinutes))
    setMinSlotMins(String(source.minSlotMinutes))
    setAutoInsertBreaks(source.autoInsertBreaks)
    setRespectPastTime(source.respectPastTime)
    setError(null)
  }

  const handleToggle = () => {
    if (!isOpen) {
      syncFormFromSettings(settings)
      setSavedFlag(false)
    }
    setIsOpen((prev) => !prev)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSavedFlag(false)
    const parsedStart = parseTimeInputToMinutes(startStr)
    const parsedEnd = parseTimeInputToMinutes(endStr)
    if (parsedStart === null || parsedEnd === null) {
      setError('Enter valid start and end times.')
      return
    }
    if (breakMins.trim() === '' || minSlotMins.trim() === '') {
      setError('Enter numeric values for break buffer and minimum free slot.')
      return
    }
    setIsSaving(true)
    try {
      const result = await onSave({
        workStartMinutes: parsedStart,
        workEndMinutes: parsedEnd,
        breakDurationMinutes: Number(breakMins),
        minSlotMinutes: Number(minSlotMins),
        autoInsertBreaks,
        respectPastTime,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setError(null)
      setSavedFlag(true)
    } finally {
      setIsSaving(false)
    }
  }

  const handleResetDefaults = async () => {
    syncFormFromSettings(DEFAULT_PLANNER_SETTINGS)
    setIsSaving(true)
    try {
      const result = await onSave(DEFAULT_PLANNER_SETTINGS)
      if (result.ok) {
        setSavedFlag(true)
      } else {
        setError(result.error)
      }
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader
        title="Working Hours & Break Rules"
        subtitle={`${formatRangeLabel(settings.workStartMinutes, settings.workEndMinutes)} · ${settings.breakDurationMinutes}m break buffer · min ${settings.minSlotMinutes}m slot`}
        icon={<SlidersHorizontal size={16} />}
        action={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {settings.respectPastTime ? (
              <Badge tone="cyan">From now onward</Badge>
            ) : (
              <Badge tone="neutral">Full-day view</Badge>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleToggle}
              aria-expanded={isOpen}
            >
              {isOpen ? 'Close settings' : 'Configure'}
            </button>
          </div>
        }
      />

      {isOpen ? (
        <form className="planner-settings-form" onSubmit={handleSubmit} noValidate>
          <label className="planner-field">
            <span className="planner-field-label">Day start</span>
            <input
              type="time"
              className="field-input tabular"
              value={startStr}
              onChange={(e) => setStartStr(e.target.value)}
            />
          </label>
          <label className="planner-field">
            <span className="planner-field-label">Day end</span>
            <input
              type="time"
              className="field-input tabular"
              value={endStr}
              onChange={(e) => setEndStr(e.target.value)}
            />
          </label>
          <label className="planner-field">
            <span className="planner-field-label">Break buffer (min)</span>
            <input
              type="number"
              min={0}
              max={60}
              step={5}
              className="field-input tabular"
              value={breakMins}
              onChange={(e) => setBreakMins(e.target.value)}
            />
          </label>
          <label className="planner-field">
            <span className="planner-field-label">Min free slot (min)</span>
            <input
              type="number"
              min={5}
              max={120}
              step={5}
              className="field-input tabular"
              value={minSlotMins}
              onChange={(e) => setMinSlotMins(e.target.value)}
            />
          </label>

          <div className="planner-toggles-row">
            <label className="planner-checkbox">
              <input
                type="checkbox"
                checked={autoInsertBreaks}
                onChange={(e) => setAutoInsertBreaks(e.target.checked)}
              />
              <span>Suggest recovery breaks between consecutive planned task blocks</span>
            </label>
            <label className="planner-checkbox">
              <input
                type="checkbox"
                checked={respectPastTime}
                onChange={(e) => setRespectPastTime(e.target.checked)}
              />
              <span>Only suggest slots from the current clock time onward</span>
            </label>
          </div>

          {error ? (
            <div className="form-error" role="alert">
              {error}
            </div>
          ) : null}

          <div className="planner-settings-actions">
            <button type="submit" className="btn btn-primary btn-sm" disabled={isSaving}>
              {isSaving ? 'Saving…' : 'Save rules'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void handleResetDefaults()}
              disabled={isSaving}
            >
              <RotateCcw size={13} aria-hidden="true" />
              Reset defaults
            </button>
            {savedFlag ? (
              <span className="planner-saved-hint">Saved</span>
            ) : null}
          </div>
        </form>
      ) : null}
    </Card>
  )
}
