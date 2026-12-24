import type {
  GoalItem,
  GoalScope,
  HabitItem,
  HabitLogItem,
  HabitLogStatus,
  PlannerSettings,
  ReminderChannel,
  ReminderItem,
  ScheduleBlock,
  ScheduleCategory,
  SubjectItem,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../../../../../shared/types/models.ts'
import {
  formatMinutesLabel,
  getLocalIsoDate,
} from '../../planner/defaults.ts'

export interface ProfileRow {
  id: string
  display_name: string
  semester_label: string
  daily_focus_target_minutes: number
  monthly_budget_limit: number | string
  currency: 'INR' | 'USD'
  timezone: string
  planner_work_start_minutes: number
  planner_work_end_minutes: number
  planner_break_duration_minutes: number
  planner_min_slot_minutes: number
  planner_auto_insert_breaks: boolean
  planner_respect_past_time: boolean
  created_at: string
  updated_at: string
}

export interface SubjectRow {
  id: string
  code: string
  name: string
  credits: number
  attendance_percent: number | string
  next_milestone: string | null
  milestone_date: string | null
  accent_color: string
  created_at: string
  updated_at: string
}

export interface TaskRow {
  id: string
  subject_id: string | null
  subject_label: string
  title: string
  description: string | null
  priority: TaskPriority
  status: TaskStatus
  due_date: string | null
  due_time: string | null
  due_at: string | null
  estimated_minutes: number
  completed_at: string | null
  created_at: string
  updated_at: string
}

export interface ScheduleBlockRow {
  id: string
  subject_id: string | null
  linked_task_id: string | null
  title: string
  subject_label: string | null
  location: string | null
  block_date: string
  start_minutes: number
  end_minutes: number
  category: ScheduleCategory
  completed: boolean
  is_fixed: boolean
  is_planner_generated: boolean
  created_at: string
  updated_at: string
}

export interface GoalRow {
  id: string
  title: string
  description: string | null
  scope: GoalScope
  status: 'active' | 'completed' | 'paused' | 'archived'
  progress_percent: number
  target_label: string
  due_date: string | null
  created_at: string
  updated_at: string
}

export interface ReminderRow {
  id: string
  title: string
  trigger_at: string
  channel: ReminderChannel
  related_module: 'tasks' | 'schedule' | 'study' | 'fitness' | 'expenses'
  priority: TaskPriority
  status: 'scheduled' | 'sent' | 'snoozed' | 'dismissed'
  related_task_id: string | null
  related_schedule_block_id: string | null
  created_at: string
  updated_at: string
}

export interface HabitRow {
  id: string
  title: string
  category: 'fitness' | 'wellness' | 'learning' | 'routine'
  target_label: string
  streak_days: number
  completed_today: boolean
  last_completed_date: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface HabitLogRow {
  id: string
  habit_id: string
  completed_date: string
  status: HabitLogStatus
  completed_at: string | null
  note: string | null
  created_at: string
  updated_at: string
}

function dayDiffFromToday(isoDate: string, now: Date): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return 0
  const targetUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((targetUtc - todayUtc) / 86_400_000)
}

function formatShortDateLabel(isoDate: string, now: Date): string {
  const diff = dayDiffFromToday(isoDate, now)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  if (diff < -1) return `${Math.abs(diff)}d ago`
  if (diff <= 7) return `In ${diff}d`
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return isoDate
  const dateObj = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(dateObj)
}

/**
 * Converts local date/time inputs into a canonical UTC ISO `due_at` timestamp.
 */
export function buildCanonicalDueAt(params: {
  dueAt?: string | null
  dueDate?: string | null
  dueTime?: string | null
  now?: Date
}): string | null {
  if (params.dueAt) {
    const parsed = new Date(params.dueAt)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString()
    }
  }
  const cleanDate = params.dueDate?.trim()
  if (!cleanDate) return null
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleanDate)
  if (!dateMatch) return null

  let hours = 23
  let mins = 59
  const cleanTime = params.dueTime?.trim()
  if (cleanTime) {
    const t24 = /^(\d{1,2}):(\d{2})$/.exec(cleanTime)
    const t12 = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(cleanTime)
    if (t24) {
      hours = Number(t24[1])
      mins = Number(t24[2])
    } else if (t12) {
      hours = Number(t12[1])
      mins = Number(t12[2])
      const period = t12[3].toUpperCase()
      if (period === 'AM' && hours === 12) hours = 0
      if (period === 'PM' && hours !== 12) hours += 12
    }
  }

  const localDate = new Date(
    Number(dateMatch[1]),
    Number(dateMatch[2]) - 1,
    Number(dateMatch[3]),
    hours,
    mins,
    0,
    0,
  )
  return Number.isNaN(localDate.getTime()) ? null : localDate.toISOString()
}

export function mapProfileToPlannerSettings(row: ProfileRow): PlannerSettings {
  return {
    workStartMinutes: row.planner_work_start_minutes,
    workEndMinutes: row.planner_work_end_minutes,
    breakDurationMinutes: row.planner_break_duration_minutes,
    minSlotMinutes: row.planner_min_slot_minutes,
    autoInsertBreaks: row.planner_auto_insert_breaks,
    respectPastTime: row.planner_respect_past_time,
  }
}

export function mapSubjectRow(row: SubjectRow, now = new Date()): SubjectItem {
  const daysUntilMilestone = row.milestone_date
    ? Math.max(0, dayDiffFromToday(row.milestone_date, now))
    : 0
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    credits: Number(row.credits),
    attendancePercent: Math.round(Number(row.attendance_percent)),
    nextMilestone: row.next_milestone ?? 'No milestone',
    milestoneDate: row.milestone_date ?? undefined,
    daysUntilMilestone,
    accentColor: row.accent_color,
  }
}

export function mapTaskRow(row: TaskRow, now = new Date()): TaskItem {
  let dueLabel = 'No deadline'
  let dueDate = row.due_date ?? undefined
  let dueTime: string | undefined

  if (row.due_at) {
    const instant = new Date(row.due_at)
    if (!Number.isNaN(instant.getTime())) {
      const localIso = getLocalIsoDate(instant)
      dueDate = localIso
      dueLabel = formatShortDateLabel(localIso, now)
      dueTime = formatMinutesLabel(instant.getHours() * 60 + instant.getMinutes())
    }
  } else if (row.due_date) {
    // Fallback strictly for legacy rows created before canonical `due_at` migration.
    dueLabel = formatShortDateLabel(row.due_date, now)
    if (row.due_time) {
      const parts = row.due_time.split(':')
      if (parts.length >= 2) {
        dueTime = formatMinutesLabel(Number(parts[0]) * 60 + Number(parts[1]))
      }
    }
  }

  return {
    id: row.id,
    title: row.title,
    subject: row.subject_label || 'General',
    subjectId: row.subject_id ?? undefined,
    description: row.description ?? undefined,
    priority: row.priority,
    status: row.status,
    dueLabel,
    dueAt: row.due_at ?? undefined,
    dueDate,
    dueTime,
    estimatedMinutes: row.estimated_minutes,
    completedAt: row.completed_at ?? undefined,
  }
}

export function mapScheduleBlockRow(row: ScheduleBlockRow): ScheduleBlock {
  return {
    id: row.id,
    title: row.title,
    subject: row.subject_label ?? undefined,
    subjectId: row.subject_id ?? undefined,
    location: row.location ?? undefined,
    blockDate: row.block_date,
    startMinutes: row.start_minutes,
    endMinutes: row.end_minutes,
    category: row.category,
    completed: row.completed,
    isFixed: row.is_fixed,
    linkedTaskId: row.linked_task_id ?? undefined,
    isPlannerGenerated: row.is_planner_generated,
  }
}

export function mapGoalRow(row: GoalRow, now = new Date()): GoalItem {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? undefined,
    scope: row.scope,
    status: row.status,
    progressPercent: Number(row.progress_percent),
    targetLabel: row.target_label,
    dueLabel: row.due_date ? formatShortDateLabel(row.due_date, now) : 'No target date',
    dueDate: row.due_date ?? undefined,
  }
}

export function mapReminderRow(row: ReminderRow, now = new Date()): ReminderItem {
  const triggerDate = new Date(row.trigger_at)
  let triggerLabel = row.trigger_at
  if (!Number.isNaN(triggerDate.getTime())) {
    const localIso = getLocalIsoDate(triggerDate)
    const timeLabel = formatMinutesLabel(
      triggerDate.getHours() * 60 + triggerDate.getMinutes(),
    )
    triggerLabel = `${formatShortDateLabel(localIso, now)} · ${timeLabel}`
  }

  return {
    id: row.id,
    title: row.title,
    triggerLabel,
    triggerAt: row.trigger_at,
    channel: row.channel,
    relatedModule: row.related_module,
    priority: row.priority,
    status: row.status,
    relatedTaskId: row.related_task_id ?? undefined,
    relatedScheduleBlockId: row.related_schedule_block_id ?? undefined,
  }
}

export function mapHabitLogRow(row: HabitLogRow): HabitLogItem {
  return {
    id: row.id,
    habitId: row.habit_id,
    completedDate: row.completed_date,
    status: row.status,
    completedAt: row.completed_at ?? undefined,
    note: row.note ?? undefined,
  }
}

/**
 * Computes consecutive daily completion streak ending at today (or yesterday
 * if today is not logged yet) purely from authoritative `habit_logs`.
 */
export function computeHabitStreak(
  logs: HabitLogItem[],
  todayIso: string,
): {
  streakDays: number
  completedToday: boolean
  lastCompletedDate?: string
} {
  const completedDates = new Set(
    logs.filter((log) => log.status === 'completed').map((log) => log.completedDate),
  )
  const sortedDates = [...completedDates].sort()
  const lastCompletedDate =
    sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : undefined
  const completedToday = completedDates.has(todayIso)

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayIso)
  if (!match) {
    return { streakDays: 0, completedToday, lastCompletedDate }
  }

  const cursor = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  )
  if (!completedToday) {
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }

  let streakDays = 0
  while (true) {
    const iso = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-${String(cursor.getUTCDate()).padStart(2, '0')}`
    if (!completedDates.has(iso)) break
    streakDays += 1
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }

  return { streakDays, completedToday, lastCompletedDate }
}

export function mapHabitRow(
  row: HabitRow,
  logsForHabit: HabitLogItem[] | undefined,
  todayIso: string,
): HabitItem {
  if (logsForHabit && logsForHabit.length > 0) {
    const stats = computeHabitStreak(logsForHabit, todayIso)
    return {
      id: row.id,
      title: row.title,
      category: row.category,
      targetLabel: row.target_label,
      streakDays: stats.streakDays,
      completedToday: stats.completedToday,
      lastCompletedDate: stats.lastCompletedDate,
      isActive: row.is_active,
    }
  }

  return {
    id: row.id,
    title: row.title,
    category: row.category,
    targetLabel: row.target_label,
    streakDays: row.streak_days,
    completedToday: false,
    lastCompletedDate: row.last_completed_date ?? undefined,
    isActive: row.is_active,
  }
}
