import type { SupabaseClient } from '@supabase/supabase-js'
import type { ReminderChannel, TaskPriority } from '@shared/types'
import {
  formatDbError,
  getSessionContext,
  requireAuthenticatedUser,
  stripUndefined,
  type DbResult,
} from './helpers'
import type { ReminderRow } from './mappers'

const REMINDER_COLUMNS =
  'id,title,trigger_at,channel,related_module,priority,status,related_task_id,related_schedule_block_id,created_at,updated_at'

export interface CreateReminderInput {
  title: string
  triggerAt: string // ISO UTC timestamptz
  channel?: ReminderChannel
  relatedModule?: 'tasks' | 'schedule' | 'study' | 'fitness' | 'expenses'
  priority?: TaskPriority
  relatedTaskId?: string | null
  relatedScheduleBlockId?: string | null
}

export interface UpdateReminderInput {
  title?: string
  triggerAt?: string
  channel?: ReminderChannel
  relatedModule?: 'tasks' | 'schedule' | 'study' | 'fitness' | 'expenses'
  priority?: TaskPriority
  status?: 'scheduled' | 'sent' | 'snoozed' | 'dismissed'
}

export async function listReminders(
  limit = 100,
  client?: SupabaseClient,
): Promise<DbResult<ReminderRow[]>> {
  const auth = await getSessionContext(client)
  if (!auth.ok) return auth

  const { data, error } = await auth.data.client
    .from('reminders')
    .select(REMINDER_COLUMNS)
    .order('trigger_at', { ascending: true })
    .limit(limit)

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: (data ?? []) as ReminderRow[] }
}

export async function createReminder(
  input: CreateReminderInput,
  client?: SupabaseClient,
): Promise<DbResult<ReminderRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const cleanTitle = input.title.trim()
  if (!cleanTitle) {
    return { ok: false, error: 'Reminder title is required.' }
  }

  const parsed = new Date(input.triggerAt)
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, error: 'Enter a valid reminder date and time.' }
  }

  const { data, error } = await auth.data.client
    .from('reminders')
    .insert({
      user_id: auth.data.userId,
      title: cleanTitle,
      trigger_at: parsed.toISOString(),
      channel: input.channel ?? 'in_app',
      related_module: input.relatedModule ?? 'tasks',
      priority: input.priority ?? 'medium',
      status: 'scheduled',
      related_task_id: input.relatedTaskId || null,
      related_schedule_block_id: input.relatedScheduleBlockId || null,
    })
    .select(REMINDER_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as ReminderRow }
}

export async function updateReminder(
  id: string,
  input: UpdateReminderInput,
  client?: SupabaseClient,
): Promise<DbResult<ReminderRow>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  let isoTrigger: string | undefined
  if (input.triggerAt !== undefined) {
    const parsed = new Date(input.triggerAt)
    if (Number.isNaN(parsed.getTime())) {
      return { ok: false, error: 'Enter a valid reminder date and time.' }
    }
    isoTrigger = parsed.toISOString()
  }

  const payload = stripUndefined({
    title: input.title?.trim(),
    trigger_at: isoTrigger,
    channel: input.channel,
    related_module: input.relatedModule,
    priority: input.priority,
    status: input.status,
  })

  if (Object.keys(payload).length === 0) {
    return { ok: false, error: 'No reminder changes provided.' }
  }

  const { data, error } = await auth.data.client
    .from('reminders')
    .update(payload)
    .eq('id', id)
    .select(REMINDER_COLUMNS)
    .single()

  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: data as ReminderRow }
}

export async function deleteReminder(
  id: string,
  client?: SupabaseClient,
): Promise<DbResult<void>> {
  const auth = await requireAuthenticatedUser(client)
  if (!auth.ok) return auth

  const { error } = await auth.data.client.from('reminders').delete().eq('id', id)
  if (error) return { ok: false, ...formatDbError(error) }
  return { ok: true, data: undefined }
}
