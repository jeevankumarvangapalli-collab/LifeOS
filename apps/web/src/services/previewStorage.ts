import type { DashboardSnapshot, PlannerSuggestion } from '../../../../shared/types/models.ts'
import {
  DEFAULT_PLANNER_SETTINGS,
  isValidPlannerSettings,
} from '../planner/defaults.ts'

export type PreviewDataMode = 'sample' | 'empty'

export const STORAGE_KEY = 'lifeos.phase1.preview.v1'

export interface StoredPreviewState {
  mode: PreviewDataMode
  snapshot: DashboardSnapshot
}

export type StorageResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object'
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isValidTask(value: unknown): boolean {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.subject === 'string' &&
    (value.priority === 'urgent' ||
      value.priority === 'high' ||
      value.priority === 'medium' ||
      value.priority === 'low') &&
    (value.status === 'pending' ||
      value.status === 'in_progress' ||
      value.status === 'completed') &&
    isFiniteNonNegative(value.estimatedMinutes)
  )
}

function isValidScheduleBlock(value: unknown): boolean {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    isFiniteNonNegative(value.startMinutes) &&
    isFiniteNonNegative(value.endMinutes) &&
    value.endMinutes > value.startMinutes &&
    typeof value.completed === 'boolean'
  )
}

function isValidSuggestion(value: unknown): value is PlannerSuggestion {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    (value.type === 'resolve_conflict' ||
      value.type === 'reschedule_task' ||
      value.type === 'add_break') &&
    typeof value.title === 'string' &&
    typeof value.reason === 'string' &&
    isFiniteNonNegative(value.proposedStartMinutes) &&
    isFiniteNonNegative(value.proposedEndMinutes) &&
    value.proposedEndMinutes > value.proposedStartMinutes &&
    (value.status === 'pending' ||
      value.status === 'approved' ||
      value.status === 'dismissed')
  )
}

function isValidExpense(value: unknown): boolean {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    isFiniteNonNegative(value.amount) &&
    (value.currency === 'INR' || value.currency === 'USD')
  )
}

function isValidHabit(value: unknown): boolean {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    isFiniteNonNegative(value.streakDays) &&
    typeof value.completedToday === 'boolean'
  )
}

function isValidSnapshot(value: unknown): value is DashboardSnapshot {
  if (!isRecord(value)) return false
  const record = value
  const hasValidCurrency = record.currency === 'INR' || record.currency === 'USD'
  const hasValidBudget = isFiniteNonNegative(record.monthlyBudgetLimit)
  const hasValidFocusTarget =
    typeof record.dailyFocusTargetMinutes === 'number' &&
    Number.isFinite(record.dailyFocusTargetMinutes) &&
    record.dailyFocusTargetMinutes > 0

  return (
    typeof record.studentName === 'string' &&
    typeof record.semesterLabel === 'string' &&
    hasValidCurrency &&
    hasValidBudget &&
    hasValidFocusTarget &&
    Array.isArray(record.tasks) &&
    record.tasks.every(isValidTask) &&
    Array.isArray(record.schedule) &&
    record.schedule.every(isValidScheduleBlock) &&
    Array.isArray(record.suggestions) &&
    record.suggestions.every(isValidSuggestion) &&
    Array.isArray(record.habits) &&
    record.habits.every(isValidHabit) &&
    Array.isArray(record.goals) &&
    Array.isArray(record.subjects) &&
    Array.isArray(record.expenses) &&
    record.expenses.every(isValidExpense) &&
    Array.isArray(record.reminders) &&
    Array.isArray(record.weeklyFocus)
  )
}

interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function resolveStorage(customStorage?: StorageLike): StorageLike {
  if (customStorage) return customStorage
  return window.localStorage
}

/**
 * Loads existing local preview state from localStorage while staying backward
 * compatible with legacy Phase 1 snapshots missing optional Smart Planner fields.
 * Never overwrites stored data on load.
 */
export function loadPreviewState(
  customStorage?: StorageLike,
): StorageResult<StoredPreviewState | null> {
  try {
    const raw = resolveStorage(customStorage).getItem(STORAGE_KEY)
    if (!raw) return { ok: true, data: null }
    const parsed = JSON.parse(raw) as Partial<StoredPreviewState>
    if (
      (parsed.mode !== 'sample' && parsed.mode !== 'empty') ||
      !isValidSnapshot(parsed.snapshot)
    ) {
      return {
        ok: false,
        error:
          'Saved local data format could not be verified. Existing browser data was not overwritten.',
      }
    }

    const hydratedSettings = isValidPlannerSettings(parsed.snapshot.plannerSettings)
      ? parsed.snapshot.plannerSettings
      : { ...DEFAULT_PLANNER_SETTINGS }

    return {
      ok: true,
      data: {
        mode: parsed.mode,
        snapshot: {
          ...parsed.snapshot,
          tasks: parsed.snapshot.tasks.map((task) => ({
            ...task,
            dueLabel: typeof task.dueLabel === 'string' ? task.dueLabel : '',
          })),
          approvedLog: Array.isArray(parsed.snapshot.approvedLog)
            ? parsed.snapshot.approvedLog
            : [],
          plannerSettings: hydratedSettings,
        },
      },
    }
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Local storage unavailable: ${err.message}`
          : 'Could not read local preview state from browser storage.',
    }
  }
}

export function savePreviewState(
  state: StoredPreviewState,
  customStorage?: StorageLike,
): StorageResult<void> {
  try {
    resolveStorage(customStorage).setItem(STORAGE_KEY, JSON.stringify(state))
    return { ok: true, data: undefined }
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Changes could not be saved locally: ${err.message}`
          : 'Browser storage rejected saving preview changes.',
    }
  }
}
