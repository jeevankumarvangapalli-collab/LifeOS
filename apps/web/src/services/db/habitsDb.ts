import type { SupabaseClient } from '@supabase/supabase-js'
import {
  formatDbError,
  getSessionContext,
  requireAuthenticatedUser,
  stripUndefined,
  type DbResult,
} from './helpers'
import type { HabitRow } from './mappers'

const HABIT_COLUMNS =
  'id,title,category,target_label,streak_days,completed_today,last_completed_date,is_active,created_at,updated_at'

export interface CreateHabitInput {
  title: string
  category?: 'fitness' | 'wellness' | 'learning' | 'routine'
  targetLabel?: string
}

export interface UpdateHabitInput {
  title?: string
  category?: 'fitness' | 'wellness' | 'learning' | 'routine'
  targetLabel?: string
  streakDays?: number
  completedToday?: boolean
  lastCompletedDate?: string | null
  isActive?: boolean
}

export async function listHabits(
  limit = 100,
  client?: SupabaseClient,
): Promise<DbResult<HabitRow[]>> {
  const auth = await getSessionContext(client)
  if (!auth.ok) return auth

  const { data, error } = await auth.data.client
    .from('habits')
    .select(HABIT_COLUMNS)
    .order('created_at', { ascending: true })
    .limit(limit)

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: (data ?? []) as HabitRow[] }
}

export async function createHabit(
  input: CreateHabitInput,
  client?: SupabaseClient,
): Promise<DbResult<HabitRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const cleanTitle = input.title.trim()
  if (!cleanTitle) {
    return { ok: false, error: 'Habit title is required.' }
  }

  const { data, error } = await auth.data.client
    .from('habits')
    .insert({
      user_id: auth.data.userId,
      title: cleanTitle,
      category: input.category ?? 'routine',
      target_label: input.targetLabel?.trim() || 'Daily',
      streak_days: 0,
      completed_today: false,
      is_active: true,
    })
    .select(HABIT_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as HabitRow }
}

export async function updateHabit(
  id: string,
  input: UpdateHabitInput,
  client?: SupabaseClient,
): Promise<DbResult<HabitRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const payload = stripUndefined({
    title: input.title?.trim(),
    category: input.category,
    target_label: input.targetLabel?.trim(),
    streak_days: input.streakDays,
    completed_today: input.completedToday,
    last_completed_date: input.lastCompletedDate,
    is_active: input.isActive,
  })

  if (Object.keys(payload).length === 0) {
    return { ok: false, error: 'No habit changes provided.' }
  }

  const { data, error } = await auth.data.client
    .from('habits')
    .update(payload)
    .eq('id', id)
    .select(HABIT_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as HabitRow }
}

export async function deleteHabit(
  id: string,
  client?: SupabaseClient,
): Promise<DbResult<void>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const { error } = await auth.data.client.from('habits').delete().eq('id', id)
  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: undefined }
}
