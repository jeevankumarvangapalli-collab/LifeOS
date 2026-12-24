import type { SupabaseClient } from '@supabase/supabase-js'
import type { GoalScope } from '@shared/types'
import {
  formatDbError,
  getSessionContext,
  requireAuthenticatedUser,
  stripUndefined,
  type DbResult,
} from './helpers'
import type { GoalRow } from './mappers'

const GOAL_COLUMNS =
  'id,title,description,scope,status,progress_percent,target_label,due_date,created_at,updated_at'

export interface CreateGoalInput {
  title: string
  description?: string | null
  scope: GoalScope
  status?: 'active' | 'completed' | 'paused' | 'archived'
  progressPercent?: number
  targetLabel?: string
  dueDate?: string | null
}

export interface UpdateGoalInput {
  title?: string
  description?: string | null
  scope?: GoalScope
  status?: 'active' | 'completed' | 'paused' | 'archived'
  progressPercent?: number
  targetLabel?: string
  dueDate?: string | null
}

export async function listGoals(
  limit = 100,
  client?: SupabaseClient,
): Promise<DbResult<GoalRow[]>> {
  const auth = await getSessionContext(client)
  if (!auth.ok) return auth

  const { data, error } = await auth.data.client
    .from('goals')
    .select(GOAL_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: (data ?? []) as GoalRow[] }
}

export async function createGoal(
  input: CreateGoalInput,
  client?: SupabaseClient,
): Promise<DbResult<GoalRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const cleanTitle = input.title.trim()
  if (!cleanTitle) {
    return { ok: false, error: 'Goal title is required.' }
  }

  const pct = Math.max(0, Math.min(100, Math.round(input.progressPercent ?? 0)))
  const { data, error } = await auth.data.client
    .from('goals')
    .insert({
      user_id: auth.data.userId,
      title: cleanTitle,
      description: input.description?.trim() || null,
      scope: input.scope,
      status: input.status ?? (pct >= 100 ? 'completed' : 'active'),
      progress_percent: pct,
      target_label: input.targetLabel?.trim() ?? '',
      due_date: input.dueDate?.trim() || null,
    })
    .select(GOAL_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as GoalRow }
}

export async function updateGoal(
  id: string,
  input: UpdateGoalInput,
  client?: SupabaseClient,
): Promise<DbResult<GoalRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const pct =
    input.progressPercent !== undefined
      ? Math.max(0, Math.min(100, Math.round(input.progressPercent)))
      : undefined

  const payload = stripUndefined({
    title: input.title?.trim(),
    description: input.description === undefined ? undefined : input.description?.trim() || null,
    scope: input.scope,
    status: input.status,
    progress_percent: pct,
    target_label: input.targetLabel?.trim(),
    due_date: input.dueDate === undefined ? undefined : input.dueDate?.trim() || null,
  })

  if (Object.keys(payload).length === 0) {
    return { ok: false, error: 'No goal changes provided.' }
  }

  const { data, error } = await auth.data.client
    .from('goals')
    .update(payload)
    .eq('id', id)
    .select(GOAL_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as GoalRow }
}

export async function deleteGoal(
  id: string,
  client?: SupabaseClient,
): Promise<DbResult<void>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const { error } = await auth.data.client.from('goals').delete().eq('id', id)
  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: undefined }
}
