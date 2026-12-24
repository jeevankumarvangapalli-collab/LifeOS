import type { SupabaseClient } from '@supabase/supabase-js'
import type { TaskPriority, TaskStatus } from '@shared/types'
import {
  formatDbError,
  getSessionContext,
  requireAuthenticatedUser,
  stripUndefined,
  type DbResult,
} from './helpers'
import type { TaskRow } from './mappers'

const TASK_COLUMNS =
  'id,subject_id,subject_label,title,description,priority,status,due_date,due_time,due_at,estimated_minutes,completed_at,created_at,updated_at'

export interface CreateTaskInput {
  title: string
  subjectLabel?: string
  subjectId?: string | null
  description?: string | null
  priority: TaskPriority
  status?: TaskStatus
  dueAt?: string | null // Canonical deadline (ISO UTC timestamptz)
  estimatedMinutes: number
}

export interface UpdateTaskInput {
  title?: string
  subjectLabel?: string
  subjectId?: string | null
  description?: string | null
  priority?: TaskPriority
  status?: TaskStatus
  dueAt?: string | null
  estimatedMinutes?: number
  completedAt?: string | null
}

export async function listTasks(
  limit = 250,
  client?: SupabaseClient,
): Promise<DbResult<TaskRow[]>> {
  const auth = await getSessionContext(client)
  if (!auth.ok) return auth

  const { data, error } = await auth.data.client
    .from('tasks')
    .select(TASK_COLUMNS)
    .order('due_at', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: (data ?? []) as TaskRow[] }
}

export async function createTask(
  input: CreateTaskInput,
  client?: SupabaseClient,
): Promise<DbResult<TaskRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const cleanTitle = input.title.trim()
  if (cleanTitle.length < 1) {
    return { ok: false, error: 'Task title is required.' }
  }

  const nextStatus = input.status ?? 'pending'
  const { data, error } = await auth.data.client
    .from('tasks')
    .insert({
      user_id: auth.data.userId,
      title: cleanTitle,
      subject_label: input.subjectLabel?.trim() || 'General',
      subject_id: input.subjectId || null,
      description: input.description?.trim() || null,
      priority: input.priority,
      status: nextStatus,
      // Canonical deadline only — deprecated `due_date`/`due_time` stay null on new writes.
      due_at: input.dueAt ?? null,
      estimated_minutes: Math.round(input.estimatedMinutes),
      completed_at: nextStatus === 'completed' ? new Date().toISOString() : null,
    })
    .select(TASK_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as TaskRow }
}

export async function updateTask(
  id: string,
  input: UpdateTaskInput,
  client?: SupabaseClient,
): Promise<DbResult<TaskRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const payload = stripUndefined({
    title: input.title?.trim(),
    subject_label: input.subjectLabel?.trim(),
    subject_id: input.subjectId === undefined ? undefined : input.subjectId || null,
    description: input.description === undefined ? undefined : input.description?.trim() || null,
    priority: input.priority,
    status: input.status,
    due_at: input.dueAt,
    estimated_minutes:
      input.estimatedMinutes !== undefined ? Math.round(input.estimatedMinutes) : undefined,
    completed_at:
      input.completedAt !== undefined
        ? input.completedAt
        : input.status === 'completed'
          ? new Date().toISOString()
          : input.status === 'pending' || input.status === 'in_progress'
            ? null
            : undefined,
  })

  if (Object.keys(payload).length === 0) {
    return { ok: false, error: 'No task changes provided.' }
  }

  const { data, error } = await auth.data.client
    .from('tasks')
    .update(payload)
    .eq('id', id)
    .select(TASK_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as TaskRow }
}

export async function deleteTask(
  id: string,
  client?: SupabaseClient,
): Promise<DbResult<void>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const { error } = await auth.data.client.from('tasks').delete().eq('id', id)
  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: undefined }
}
