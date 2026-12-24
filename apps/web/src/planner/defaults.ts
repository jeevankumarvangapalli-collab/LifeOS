import type { PlannerSettings } from '../../../../shared/types/models.ts'

export const DEFAULT_PLANNER_SETTINGS: PlannerSettings = {
  workStartMinutes: 8 * 60, // 8:00 AM
  workEndMinutes: 22 * 60, // 10:00 PM
  breakDurationMinutes: 15,
  minSlotMinutes: 15,
  autoInsertBreaks: true,
  respectPastTime: false,
}

export function formatMinutesLabel(minutesSinceMidnight: number): string {
  const clamped = ((Math.round(minutesSinceMidnight) % 1440) + 1440) % 1440
  if (minutesSinceMidnight === 1440) {
    return '12:00 AM'
  }
  const hours24 = Math.floor(clamped / 60)
  const mins = clamped % 60
  const period = hours24 >= 12 ? 'PM' : 'AM'
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12
  return `${hours12}:${mins.toString().padStart(2, '0')} ${period}`
}

export function formatRangeLabel(startMinutes: number, endMinutes: number): string {
  return `${formatMinutesLabel(startMinutes)} – ${formatMinutesLabel(endMinutes)}`
}

export function formatMinutesDuration(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes))
  if (rounded === 0) return '0m'
  const hours = Math.floor(rounded / 60)
  const mins = rounded % 60
  if (hours === 0) return `${mins}m`
  if (mins === 0) return `${hours}h`
  return `${hours}h ${mins}m`
}

export function getLocalIsoDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseTimeInputToMinutes(value: string): number | null {
  const trimmed = value.trim()
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed)
  if (!match) return null
  const hours = Number(match[1])
  const mins = Number(match[2])
  if (!Number.isInteger(hours) || !Number.isInteger(mins)) return null
  if (hours === 24 && mins === 0) return 1440
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null
  return hours * 60 + mins
}

export function minutesToTimeInputValue(minutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(minutes)))
  const hours = Math.floor(clamped / 60)
  const mins = clamped % 60
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}

export function isValidPlannerSettings(
  value: unknown,
): value is PlannerSettings {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record.workStartMinutes === 'number' &&
    Number.isFinite(record.workStartMinutes) &&
    record.workStartMinutes >= 0 &&
    record.workStartMinutes < 1440 &&
    typeof record.workEndMinutes === 'number' &&
    Number.isFinite(record.workEndMinutes) &&
    record.workEndMinutes > record.workStartMinutes &&
    record.workEndMinutes <= 1440 &&
    typeof record.breakDurationMinutes === 'number' &&
    Number.isFinite(record.breakDurationMinutes) &&
    record.breakDurationMinutes >= 0 &&
    record.breakDurationMinutes <= 60 &&
    typeof record.minSlotMinutes === 'number' &&
    Number.isFinite(record.minSlotMinutes) &&
    record.minSlotMinutes >= 5 &&
    record.minSlotMinutes <= 120 &&
    typeof record.autoInsertBreaks === 'boolean' &&
    typeof record.respectPastTime === 'boolean'
  )
}

export function validatePlannerSettings(
  settings: PlannerSettings,
): { ok: true; settings: PlannerSettings } | { ok: false; error: string } {
  const start = Math.round(settings.workStartMinutes)
  const end = Math.round(settings.workEndMinutes)
  const brk = Math.round(settings.breakDurationMinutes)
  const minSlot = Math.round(settings.minSlotMinutes)

  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return { ok: false, error: 'Working hours must be valid times.' }
  }
  if (start < 0 || start >= 1440 || end <= 0 || end > 1440) {
    return { ok: false, error: 'Working hours must stay within 12:00 AM to 12:00 AM.' }
  }
  if (end - start < 60) {
    return { ok: false, error: 'Working window must be at least 60 minutes long.' }
  }
  if (!Number.isFinite(brk) || brk < 0 || brk > 60) {
    return { ok: false, error: 'Break duration must be between 0 and 60 minutes.' }
  }
  if (!Number.isFinite(minSlot) || minSlot < 5 || minSlot > 120) {
    return { ok: false, error: 'Minimum usable slot must be between 5 and 120 minutes.' }
  }

  return {
    ok: true,
    settings: {
      workStartMinutes: start,
      workEndMinutes: end,
      breakDurationMinutes: brk,
      minSlotMinutes: minSlot,
      autoInsertBreaks: Boolean(settings.autoInsertBreaks),
      respectPastTime: Boolean(settings.respectPastTime),
    },
  }
}

export function normalizePlannerSettings(
  settings?: Partial<PlannerSettings> | null,
): PlannerSettings {
  if (!settings) return { ...DEFAULT_PLANNER_SETTINGS }
  const merged: PlannerSettings = {
    workStartMinutes:
      settings.workStartMinutes ?? DEFAULT_PLANNER_SETTINGS.workStartMinutes,
    workEndMinutes:
      settings.workEndMinutes ?? DEFAULT_PLANNER_SETTINGS.workEndMinutes,
    breakDurationMinutes:
      settings.breakDurationMinutes ??
      DEFAULT_PLANNER_SETTINGS.breakDurationMinutes,
    minSlotMinutes:
      settings.minSlotMinutes ?? DEFAULT_PLANNER_SETTINGS.minSlotMinutes,
    autoInsertBreaks:
      settings.autoInsertBreaks ?? DEFAULT_PLANNER_SETTINGS.autoInsertBreaks,
    respectPastTime:
      settings.respectPastTime ?? DEFAULT_PLANNER_SETTINGS.respectPastTime,
  }
  const check = validatePlannerSettings(merged)
  return check.ok ? check.settings : { ...DEFAULT_PLANNER_SETTINGS }
}
