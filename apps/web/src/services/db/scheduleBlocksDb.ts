import type { SupabaseClient } from '@supabase/supabase-js'
import type { ScheduleCategory } from '@shared/types'
import {
  formatDbError,
  getSessionContext,
  requireAuthenticatedUser,
  stripUndefined,
  type DbResult,
} from './helpers'
import type { ScheduleBlockRow } from './mappers'

const BLOCK_COLUMNS =
  'id,subject_id,linked_task_id,title,subject_label,location,block_date,start_minutes,end_minutes,category,completed,is_fixed,is_planner_generated,created_at,updated_at'

export interface CreateScheduleBlockDbInput {
  title: string
  subjectLabel?: string | null
  subjectId?: string | null
  linkedTaskId?: string | null
  location?: string | null
  blockDate: string
  startMinutes: number
  endMinutes: number
  category: ScheduleCategory
  completed?: boolean
  isFixed?: boolean
  isPlannerGenerated?: boolean
}

export interface UpdateScheduleBlockDbInput {
  title?: string
  subjectLabel?: string | null
  subjectId?: string | null
  linkedTaskId?: string | null
  location?: string | null
  blockDate?: string
  startMinutes?: number
  endMinutes?: number
  category?: ScheduleCategory
  completed?: boolean
  isFixed?: boolean
}

export async function listScheduleBlocks(
  blockDate?: string,
  limit = 100,
  client?: SupabaseClient,
): Promise<DbResult<ScheduleBlockRow[]>> {
  const auth = await getSessionContext(client)
  if (!auth.ok) return auth

  let query = auth.data.client
    .from('schedule_blocks')
    .select(BLOCK_COLUMNS)
    .order('block_date', { ascending: true })
    .order('start_minutes', { ascending: true })
    .limit(limit)

  if (blockDate) {
    query = query.eq('block_date', blockDate)
  }

  const { data, error } = await query
  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: (data ?? []) as ScheduleBlockRow[] }
}

export async function createScheduleBlock(
  input: CreateScheduleBlockDbInput,
  client?: SupabaseClient,
): Promise<DbResult<ScheduleBlockRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const cleanTitle = input.title.trim()
  if (!cleanTitle) {
    return { ok: false, error: 'Schedule block title is required.' }
  }

  const { data, error } = await auth.data.client
    .from('schedule_blocks')
    .insert({
      user_id: auth.data.userId,
      title: cleanTitle,
      subject_label: input.subjectLabel?.trim() || null,
      subject_id: input.subjectId || null,
      linked_task_id: input.linkedTaskId || null,
      location: input.location?.trim() || null,
      block_date: input.blockDate,
      start_minutes: Math.round(input.startMinutes),
      end_minutes: Math.round(input.endMinutes),
      category: input.category,
      completed: input.completed ?? false,
      is_fixed: input.isFixed ?? false,
      is_planner_generated: input.isPlannerGenerated ?? false,
    })
    .select(BLOCK_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as ScheduleBlockRow }
}

export async function updateScheduleBlock(
  id: string,
  input: UpdateScheduleBlockDbInput,
  client?: SupabaseClient,
): Promise<DbResult<ScheduleBlockRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const payload = stripUndefined({
    title: input.title?.trim(),
    subject_label: input.subjectLabel === undefined ? undefined : input.subjectLabel?.trim() || null,
    subject_id: input.subjectId === undefined ? undefined : input.subjectId || null,
    linked_task_id: input.linkedTaskId === undefined ? undefined : input.linkedTaskId || null,
    location: input.location === undefined ? undefined : input.location?.trim() || null,
    block_date: input.blockDate,
    start_minutes:
      input.startMinutes !== undefined ? Math.round(input.startMinutes) : undefined,
    end_minutes:
      input.endMinutes !== undefined ? Math.round(input.endMinutes) : undefined,
    category: input.category,
    completed: input.completed,
    is_fixed: input.isFixed,
  })

  if (Object.keys(payload).length === 0) {
    return { ok: false, error: 'No schedule block changes provided.' }
  }

  const { data, error } = await auth.data.client
    .from('schedule_blocks')
    .update(payload)
    .eq('id', id)
    .select(BLOCK_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as ScheduleBlockRow }
}

export async function deleteScheduleBlock(
  id: string,
  client?: SupabaseClient,
): Promise<DbResult<void>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const { error } = await auth.data.client
    .from('schedule_blocks')
    .delete()
    .eq('id', id)

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: undefined }
}
