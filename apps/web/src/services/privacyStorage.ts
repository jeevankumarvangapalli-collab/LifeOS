import type { PlannerSuggestion } from '../../../../shared/types/models.ts'

export const PLANNER_QUEUE_PREFIX = 'lifeos.planner.queue.'
export const PENDING_DISPLAY_NAME_KEY = 'lifeos.auth.pending_display_name'

export interface PlannerQueueCache {
  suggestions: PlannerSuggestion[]
  approvedLog: string[]
  lastPlanGeneratedAt?: string
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

function getDefaultLocalStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

function getDefaultSessionStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

export function getPlannerQueueStorageKey(userId: string): string {
  return `${PLANNER_QUEUE_PREFIX}${userId}.v1`
}

export function loadPlannerQueueCache(
  userId: string,
  storage?: StorageLike | null,
): PlannerQueueCache {
  const target = storage === undefined ? getDefaultLocalStorage() : storage
  if (!target || !userId) return { suggestions: [], approvedLog: [] }
  try {
    const raw = target.getItem(getPlannerQueueStorageKey(userId))
    if (!raw) return { suggestions: [], approvedLog: [] }
    const parsed = JSON.parse(raw) as Partial<PlannerQueueCache>
    return {
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
      approvedLog: Array.isArray(parsed.approvedLog) ? parsed.approvedLog : [],
      lastPlanGeneratedAt:
        typeof parsed.lastPlanGeneratedAt === 'string'
          ? parsed.lastPlanGeneratedAt
          : undefined,
    }
  } catch {
    return { suggestions: [], approvedLog: [] }
  }
}

export function savePlannerQueueCache(
  userId: string,
  cache: PlannerQueueCache,
  storage?: StorageLike | null,
): void {
  const target = storage === undefined ? getDefaultLocalStorage() : storage
  if (!target || !userId) return
  try {
    target.setItem(getPlannerQueueStorageKey(userId), JSON.stringify(cache))
  } catch {
    // Browser storage unavailable — keep working in memory.
  }
}

/**
 * Deletes ONLY the specified user's cached planner queue from browser storage.
 * Never touches Supabase database records or unrelated preview/app keys.
 */
export function clearPlannerQueueCache(
  userId: string | null | undefined,
  storage?: StorageLike | null,
): boolean {
  if (!userId) return false
  const target = storage === undefined ? getDefaultLocalStorage() : storage
  if (!target) return false
  try {
    target.removeItem(getPlannerQueueStorageKey(userId))
    return true
  } catch {
    return false
  }
}

export function clearPendingDisplayName(
  storage?: StorageLike | null,
): void {
  const target = storage === undefined ? getDefaultSessionStorage() : storage
  if (!target) return
  try {
    target.removeItem(PENDING_DISPLAY_NAME_KEY)
  } catch {
    // sessionStorage unavailable — safe to ignore
  }
}

/**
 * Shared cleanup invoked on sign-out or direct account switch.
 * Clears ONLY local browser caches and triggers in-memory state resets.
 * Never deletes any Supabase database records.
 */
export function cleanupSignedOutUserState(params: {
  previousUserId: string | null | undefined
  localStorageRef?: StorageLike | null
  sessionStorageRef?: StorageLike | null
  onClearMemory?: () => void
}): void {
  clearPlannerQueueCache(params.previousUserId, params.localStorageRef)
  clearPendingDisplayName(params.sessionStorageRef)
  params.onClearMemory?.()
}
