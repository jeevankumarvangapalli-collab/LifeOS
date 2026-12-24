import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCanonicalDueAt,
  computeHabitStreak,
  mapGoalRow,
  mapHabitLogRow,
  mapHabitRow,
  mapProfileToPlannerSettings,
  mapReminderRow,
  mapScheduleBlockRow,
  mapSubjectRow,
  mapTaskRow,
} from '../src/services/db/mappers.ts'
import { evaluateTaskDeadline } from '../src/planner/taskAnalysis.ts'

test('1. buildCanonicalDueAt produces canonical ISO UTC timestamps', () => {
  const existing = '2026-12-25T10:30:00.000Z'
  assert.equal(buildCanonicalDueAt({ dueAt: existing }), existing)

  const combined = buildCanonicalDueAt({ dueDate: '2026-12-25', dueTime: '2:30 PM' })
  assert.ok(combined && combined.endsWith('Z'))
  const parsed = new Date(combined)
  assert.equal(parsed.getFullYear(), 2026)
  assert.equal(parsed.getMonth(), 11)
  assert.equal(parsed.getDate(), 25)
  assert.equal(parsed.getHours(), 14)
  assert.equal(parsed.getMinutes(), 30)

  assert.equal(buildCanonicalDueAt({ dueDate: 'invalid' }), null)
  assert.equal(buildCanonicalDueAt({}), null)
})

test('2. mapTaskRow prefers canonical due_at and falls back to deprecated due_date/due_time', () => {
  const now = new Date(2026, 11, 24, 10, 0)
  const canonicalInstant = new Date(2026, 11, 24, 18, 0).toISOString()

  const rowWithCanonical = mapTaskRow(
    {
      id: 't1',
      subject_id: null,
      subject_label: 'CS301',
      title: 'Canonical task',
      description: null,
      priority: 'urgent',
      status: 'pending',
      due_date: '2026-12-20', // stale deprecated column — must be ignored when due_at exists
      due_time: '08:00:00',
      due_at: canonicalInstant,
      estimated_minutes: 60,
      completed_at: null,
      created_at: canonicalInstant,
      updated_at: canonicalInstant,
    },
    now,
  )
  assert.equal(rowWithCanonical.dueAt, canonicalInstant)
  assert.equal(rowWithCanonical.dueLabel, 'Today')
  assert.equal(rowWithCanonical.dueTime, '6:00 PM')

  const legacyRow = mapTaskRow(
    {
      id: 't2',
      subject_id: null,
      subject_label: 'CS304',
      title: 'Legacy task',
      description: null,
      priority: 'medium',
      status: 'pending',
      due_date: '2026-12-25',
      due_time: '09:30:00',
      due_at: null,
      estimated_minutes: 45,
      completed_at: null,
      created_at: canonicalInstant,
      updated_at: canonicalInstant,
    },
    now,
  )
  assert.equal(legacyRow.dueAt, undefined)
  assert.equal(legacyRow.dueLabel, 'Tomorrow')
  assert.equal(legacyRow.dueTime, '9:30 AM')
})

test('3. evaluateTaskDeadline prioritizes canonical dueAt over legacy dueLabel', () => {
  const pastInstant = new Date(2026, 11, 24, 7, 30).toISOString()
  const clock = { referenceDate: '2026-12-24', nowMinutes: 10 * 60 }

  const evaluation = evaluateTaskDeadline(
    {
      id: 't-canon',
      title: 'Early quiz',
      subject: 'CS301',
      priority: 'medium',
      status: 'pending',
      dueLabel: 'Tomorrow', // stale label should NOT mask canonical dueAt
      dueAt: pastInstant,
      estimatedMinutes: 30,
    },
    clock,
  )
  assert.equal(evaluation.isOverdue, true)
  assert.equal(evaluation.urgencyTier, 'overdue')
})

test('4. mapSubjectRow, mapScheduleBlockRow, mapGoalRow, mapReminderRow map DB fields accurately', () => {
  const now = new Date(2026, 11, 24, 10, 0)
  const sub = mapSubjectRow(
    {
      id: 's1',
      code: 'CS301',
      name: 'Operating Systems',
      credits: 4,
      attendance_percent: '91.60',
      next_milestone: 'Mid-Sem',
      milestone_date: '2026-12-28',
      accent_color: '#7c8cff',
      created_at: '',
      updated_at: '',
    },
    now,
  )
  assert.equal(sub.attendancePercent, 92)
  assert.equal(sub.daysUntilMilestone, 4)

  const blk = mapScheduleBlockRow({
    id: 'b1',
    subject_id: 's1',
    linked_task_id: 't1',
    title: 'OS Focus Block',
    subject_label: 'CS301',
    location: 'Library',
    block_date: '2026-12-24',
    start_minutes: 900,
    end_minutes: 960,
    category: 'study',
    completed: false,
    is_fixed: false,
    is_planner_generated: true,
    created_at: '',
    updated_at: '',
  })
  assert.equal(blk.linkedTaskId, 't1')
  assert.equal(blk.isPlannerGenerated, true)
  assert.equal(blk.isFixed, false)

  const goal = mapGoalRow(
    {
      id: 'g1',
      title: 'Solve 10 problems',
      description: null,
      scope: 'weekly',
      status: 'active',
      progress_percent: 40,
      target_label: '4 / 10',
      due_date: '2026-12-25',
      created_at: '',
      updated_at: '',
    },
    now,
  )
  assert.equal(goal.dueLabel, 'Tomorrow')
  assert.equal(goal.progressPercent, 40)

  const rem = mapReminderRow(
    {
      id: 'r1',
      title: 'Prep quiz',
      trigger_at: new Date(2026, 11, 24, 15, 0).toISOString(),
      channel: 'in_app',
      related_module: 'study',
      priority: 'high',
      status: 'scheduled',
      related_task_id: null,
      related_schedule_block_id: null,
      created_at: '',
      updated_at: '',
    },
    now,
  )
  assert.equal(rem.triggerLabel, 'Today · 3:00 PM')

  const settings = mapProfileToPlannerSettings({
    id: 'u1',
    display_name: 'Jeevan',
    semester_label: 'Sem 5',
    daily_focus_target_minutes: 240,
    monthly_budget_limit: '12000.00',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    planner_work_start_minutes: 480,
    planner_work_end_minutes: 1320,
    planner_break_duration_minutes: 20,
    planner_min_slot_minutes: 15,
    planner_auto_insert_breaks: true,
    planner_respect_past_time: false,
    created_at: '',
    updated_at: '',
  })
  assert.equal(settings.breakDurationMinutes, 20)
})

test('5. computeHabitStreak & mapHabitRow derive authoritative streaks from habit_logs', () => {
  const logs = [
    mapHabitLogRow({
      id: 'l1',
      habit_id: 'h1',
      completed_date: '2026-12-24',
      status: 'completed',
      completed_at: '2026-12-24T05:00:00Z',
      note: null,
      created_at: '',
      updated_at: '',
    }),
    mapHabitLogRow({
      id: 'l2',
      habit_id: 'h1',
      completed_date: '2026-12-23',
      status: 'completed',
      completed_at: '2026-12-23T05:00:00Z',
      note: null,
      created_at: '',
      updated_at: '',
    }),
    mapHabitLogRow({
      id: 'l3',
      habit_id: 'h1',
      completed_date: '2026-12-22',
      status: 'skipped', // breaks streak
      completed_at: null,
      note: null,
      created_at: '',
      updated_at: '',
    }),
    mapHabitLogRow({
      id: 'l4',
      habit_id: 'h1',
      completed_date: '2026-12-21',
      status: 'completed',
      completed_at: '2026-12-21T05:00:00Z',
      note: null,
      created_at: '',
      updated_at: '',
    }),
  ]

  const stats = computeHabitStreak(logs, '2026-12-24')
  assert.equal(stats.completedToday, true)
  assert.equal(stats.streakDays, 2)
  assert.equal(stats.lastCompletedDate, '2026-12-24')

  const habit = mapHabitRow(
    {
      id: 'h1',
      title: 'Workout',
      category: 'fitness',
      target_label: '45 min',
      streak_days: 99, // stale summary ignored when logs exist
      completed_today: false,
      last_completed_date: null,
      is_active: true,
      created_at: '',
      updated_at: '',
    },
    logs,
    '2026-12-24',
  )
  assert.equal(habit.completedToday, true)
  assert.equal(habit.streakDays, 2)
})
