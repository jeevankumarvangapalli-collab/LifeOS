import type { SupabaseClient } from '@supabase/supabase-js'
import type { HabitLogStatus } from '@shared/types'
import {
  formatDbError,
  getSessionContext,
  requireAuthenticatedUser,
  type DbResult,
} from './helpers'
import type { HabitLogRow } from './mappers'

const HABIT_LOG_COLUMNS =
  'id,habit_id,completed_date,status,completed_at,note,created_at,updated_at'

export interface UpsertHabitLogInput {
  habitId: string
  completedDate: string // YYYY-MM-DD
  status: HabitLogStatus
  completedAt?: string | null
  note?: string | null
}

export async function listHabitLogs(
  options?: { habitId?: string; sinceDate?: string; limit?: number },
  client?: SupabaseClient,
): Promise<DbResult<HabitLogRow[]>> {
  const auth = await getSessionContext(client)
  if (!auth.ok) return auth

  let query = auth.data.client
    .from('habit_logs')
    .select(HABIT_LOG_COLUMNS)
    .order('completed_date', { ascending: false })
    .limit(options?.limit ?? 500)

  if (options?.habitId) {
    query = query.eq('habit_id', options.habitId)
  }
  if (options?.sinceDate) {
    query = query.gte('completed_date', options.sinceDate)
  }

  const { data, error } = await query
  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: (data ?? []) as HabitLogRow[] }
}

export async function upsertHabitLog(
  input: UpsertHabitLogInput,
  client?: SupabaseClient,
): Promise<DbResult<HabitLogRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const completedAt =
    input.status === 'completed'
      ? input.completedAt ?? new Date().toISOString()
      : null

  const { data, error } = await auth.data.client
    .from('habit_logs')
    .upsert(
      {
        user_id: auth.data.userId,
        habit_id: input.habitId,
        completed_date: input.completedDate,
        status: input.status,
        completed_at: completedAt,
        note: input.note?.trim() || null,
      },
      { onConflict: 'habit_id,completed_date' },
    )
    .select(HABIT_LOG_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as HabitLogRow }
}

export async function deleteHabitLog(
  id: string,
  client?: SupabaseClient,
): Promise<DbResult<void>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const { error } = await auth.data.client
    .from('habit_logs')
    .delete()
    .eq('id', id)

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: undefined }
}

export async function deleteHabitLogForDate(
  habitId: string,
  completedDate: string,
  client?: SupabaseClient,
): Promise<DbResult<void>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const { error } = await auth.data.client
    .from('habit_logs')
    .delete()
    .eq('habit_id', habitId)
    .eq('completed_date', completedDate)

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: undefined }
}
