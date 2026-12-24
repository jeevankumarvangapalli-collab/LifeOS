import type { SupabaseClient } from '@supabase/supabase-js'
import {
  formatDbError,
  getSessionContext,
  requireAuthenticatedUser,
  stripUndefined,
  type DbResult,
} from './helpers'
import type { ProfileRow } from './mappers'

const PROFILE_COLUMNS =
  'id,display_name,semester_label,daily_focus_target_minutes,monthly_budget_limit,currency,timezone,planner_work_start_minutes,planner_work_end_minutes,planner_break_duration_minutes,planner_min_slot_minutes,planner_auto_insert_breaks,planner_respect_past_time,created_at,updated_at'

export interface UpdateProfileInput {
  display_name?: string
  semester_label?: string
  daily_focus_target_minutes?: number
  monthly_budget_limit?: number
  currency?: 'INR' | 'USD'
  timezone?: string
  planner_work_start_minutes?: number
  planner_work_end_minutes?: number
  planner_break_duration_minutes?: number
  planner_min_slot_minutes?: number
  planner_auto_insert_breaks?: boolean
  planner_respect_past_time?: boolean
}

export async function ensureProfileRpc(
  displayName?: string | null,
  client?: SupabaseClient,
): Promise<DbResult<ProfileRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const cleanName = displayName?.trim() ? displayName.trim().slice(0, 80) : null
  const { data, error } = await auth.data.client.rpc('ensure_profile', {
    p_display_name: cleanName,
  })
  if (error) return { ok: false, ...formatDbError(error) }
  const row = Array.isArray(data) ? data[0] : data
  if (!row) {
    return { ok: false, error: 'Profile RPC returned an empty response.' }
  }
  return { ok: true, data: row as ProfileRow }
}

export async function getMyProfile(
  client?: SupabaseClient,
): Promise<DbResult<ProfileRow | null>> {
  const auth = await getSessionContext(client)
  if (!auth.ok) return auth

  const { data, error } = await auth.data.client
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', auth.data.userId)
    .maybeSingle()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: (data as ProfileRow | null) ?? null }
}

export async function updateMyProfile(
  input: UpdateProfileInput,
  client?: SupabaseClient,
): Promise<DbResult<ProfileRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  // Allowlist writable columns — never allow modifying `id` or timestamps.
  const payload = stripUndefined({
    display_name: input.display_name?.trim().slice(0, 80),
    semester_label: input.semester_label?.trim(),
    daily_focus_target_minutes: input.daily_focus_target_minutes,
    monthly_budget_limit: input.monthly_budget_limit,
    currency: input.currency,
    timezone: input.timezone?.trim(),
    planner_work_start_minutes: input.planner_work_start_minutes,
    planner_work_end_minutes: input.planner_work_end_minutes,
    planner_break_duration_minutes: input.planner_break_duration_minutes,
    planner_min_slot_minutes: input.planner_min_slot_minutes,
    planner_auto_insert_breaks: input.planner_auto_insert_breaks,
    planner_respect_past_time: input.planner_respect_past_time,
  })

  if (Object.keys(payload).length === 0) {
    return { ok: false, error: 'No profile fields provided to update.' }
  }

  const { data, error } = await auth.data.client
    .from('profiles')
    .update(payload)
    .eq('id', auth.data.userId)
    .select(PROFILE_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as ProfileRow }
}
