import type { SupabaseClient } from '@supabase/supabase-js'
import {
  formatDbError,
  getSessionContext,
  requireAuthenticatedUser,
  stripUndefined,
  type DbResult,
} from './helpers'
import type { SubjectRow } from './mappers'

const SUBJECT_COLUMNS =
  'id,code,name,credits,attendance_percent,next_milestone,milestone_date,accent_color,created_at,updated_at'

export interface CreateSubjectInput {
  code: string
  name: string
  credits?: number
  attendancePercent?: number
  nextMilestone?: string | null
  milestoneDate?: string | null
  accentColor?: string
}

export interface UpdateSubjectInput {
  code?: string
  name?: string
  credits?: number
  attendancePercent?: number
  nextMilestone?: string | null
  milestoneDate?: string | null
  accentColor?: string
}

export async function listSubjects(
  limit = 100,
  client?: SupabaseClient,
): Promise<DbResult<SubjectRow[]>> {
  const auth = await getSessionContext(client)
  if (!auth.ok) return auth

  const { data, error } = await auth.data.client
    .from('subjects')
    .select(SUBJECT_COLUMNS)
    .order('code', { ascending: true })
    .limit(limit)

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: (data ?? []) as SubjectRow[] }
}

export async function createSubject(
  input: CreateSubjectInput,
  client?: SupabaseClient,
): Promise<DbResult<SubjectRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const cleanCode = input.code.trim().toUpperCase()
  const cleanName = input.name.trim()
  if (!cleanCode || !cleanName) {
    return { ok: false, error: 'Subject code and name are required.' }
  }

  const { data, error } = await auth.data.client
    .from('subjects')
    .insert({
      user_id: auth.data.userId,
      code: cleanCode,
      name: cleanName,
      credits: input.credits ?? 3,
      attendance_percent: input.attendancePercent ?? 100,
      next_milestone: input.nextMilestone?.trim() || null,
      milestone_date: input.milestoneDate?.trim() || null,
      accent_color: input.accentColor ?? '#7c8cff',
    })
    .select(SUBJECT_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as SubjectRow }
}

export async function updateSubject(
  id: string,
  input: UpdateSubjectInput,
  client?: SupabaseClient,
): Promise<DbResult<SubjectRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const payload = stripUndefined({
    code: input.code?.trim().toUpperCase(),
    name: input.name?.trim(),
    credits: input.credits,
    attendance_percent: input.attendancePercent,
    next_milestone: input.nextMilestone === undefined ? undefined : input.nextMilestone?.trim() || null,
    milestone_date: input.milestoneDate === undefined ? undefined : input.milestoneDate?.trim() || null,
    accent_color: input.accentColor,
  })

  if (Object.keys(payload).length === 0) {
    return { ok: false, error: 'No subject changes provided.' }
  }

  const { data, error } = await auth.data.client
    .from('subjects')
    .update(payload)
    .eq('id', id)
    .select(SUBJECT_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as SubjectRow }
}

export async function deleteSubject(
  id: string,
  client?: SupabaseClient,
): Promise<DbResult<void>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const { error } = await auth.data.client.from('subjects').delete().eq('id', id)
  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: undefined }
}
