import type {
  PlannedScheduleItem,
  PlannerSettings,
  PlannerSuggestion,
  ScheduleBlock,
  ScheduleValidationResult,
} from '../../../../shared/types/models.ts'
import { formatRangeLabel } from './defaults.ts'
import { isValidBlockBounds } from './timeSlots.ts'

export function validateTimeWindow(
  startMinutes: number,
  endMinutes: number,
  settings?: PlannerSettings,
  minDurationMinutes = 5,
): ScheduleValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!Number.isFinite(startMinutes) || !Number.isFinite(endMinutes)) {
    return {
      isValid: false,
      errors: ['Start and end times must be valid numbers.'],
      warnings: [],
    }
  }

  if (!Number.isInteger(startMinutes) || !Number.isInteger(endMinutes)) {
    errors.push('Start and end times must use whole minutes.')
  }

  if (startMinutes < 0 || startMinutes >= 1440) {
    errors.push('Start time must be between 12:00 AM and 11:59 PM.')
  }
  if (endMinutes <= 0 || endMinutes > 1440) {
    errors.push('End time must be between 12:01 AM and 12:00 AM.')
  }
  if (endMinutes <= startMinutes) {
    errors.push('End time must be later than start time.')
  } else if (endMinutes - startMinutes < minDurationMinutes) {
    errors.push(`Duration must be at least ${minDurationMinutes} minutes.`)
  }

  if (settings && errors.length === 0) {
    if (startMinutes < settings.workStartMinutes) {
      warnings.push(
        `Starts before your configured working hours (${formatRangeLabel(
          settings.workStartMinutes,
          settings.workEndMinutes,
        )}).`,
      )
    }
    if (endMinutes > settings.workEndMinutes) {
      warnings.push(
        `Ends after your configured working hours (${formatRangeLabel(
          settings.workStartMinutes,
          settings.workEndMinutes,
        )}).`,
      )
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  }
}

export function validateSuggestionMove(
  startMinutes: number,
  endMinutes: number,
  existingBlocks: ScheduleBlock[],
  settings: PlannerSettings,
  options?: {
    ignoreBlockId?: string
    minDurationMinutes?: number
  },
): ScheduleValidationResult {
  const base = validateTimeWindow(
    startMinutes,
    endMinutes,
    settings,
    options?.minDurationMinutes ?? 5,
  )
  const errors = [...base.errors]
  const warnings = [...base.warnings]

  if (errors.length === 0) {
    for (const block of existingBlocks) {
      if (options?.ignoreBlockId && block.id === options.ignoreBlockId) continue
      if (!isValidBlockBounds(block)) continue
      const overlap =
        Math.min(endMinutes, block.endMinutes) -
        Math.max(startMinutes, block.startMinutes)
      if (overlap > 0) {
        errors.push(
          `Overlaps with "${block.title}" (${formatRangeLabel(
            block.startMinutes,
            block.endMinutes,
          )}) by ${overlap} min.`,
        )
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  }
}

export function validateSuggestionAgainstSchedule(
  suggestion: PlannerSuggestion,
  existingBlocks: ScheduleBlock[],
  settings: PlannerSettings,
): ScheduleValidationResult {
  return validateSuggestionMove(
    suggestion.proposedStartMinutes,
    suggestion.proposedEndMinutes,
    existingBlocks,
    settings,
    {
      ignoreBlockId:
        suggestion.type === 'resolve_conflict' ? suggestion.targetBlockId : undefined,
      minDurationMinutes: 5,
    },
  )
}

export function validateProposedTimeline(
  items: PlannedScheduleItem[],
  settings: PlannerSettings,
): ScheduleValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  const sorted = [...items].sort(
    (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes,
  )

  for (const item of sorted) {
    const bounds = validateTimeWindow(item.startMinutes, item.endMinutes, settings, 5)
    for (const err of bounds.errors) {
      errors.push(`${item.title}: ${err}`)
    }
  }

  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i]
      const b = sorted[j]
      if (b.startMinutes >= a.endMinutes) break
      const overlap =
        Math.min(a.endMinutes, b.endMinutes) -
        Math.max(a.startMinutes, b.startMinutes)
      if (overlap > 0) {
        const message = `"${a.title}" overlaps "${b.title}" by ${overlap} min.`
        // Pre-existing unresolvable fixed-vs-fixed conflicts surface as warnings on
        // the proposed plan if neither item was newly added/moved by the planner.
        if (
          (a.changeType === 'unchanged' || a.changeType === 'conflict') &&
          (b.changeType === 'unchanged' || b.changeType === 'conflict')
        ) {
          warnings.push(`Unresolved existing overlap: ${message}`)
        } else {
          errors.push(`Proposed schedule overlap: ${message}`)
        }
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  }
}
