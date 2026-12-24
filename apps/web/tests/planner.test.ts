import test from 'node:test'
import assert from 'node:assert/strict'
import type {
  DashboardSnapshot,
  PlannerSettings,
  ScheduleBlock,
  TaskItem,
} from '../../../shared/types/models.ts'
import { createSampleSnapshot } from '../src/data/previewDataset.ts'
import {
  DEFAULT_PLANNER_SETTINGS,
  applyApprovedSuggestionToSchedule,
  computeAvailableSlots,
  evaluateTaskDeadline,
  generateSmartPlan,
  validatePlannerSettings,
  validateSuggestionAgainstSchedule,
  validateSuggestionMove,
} from '../src/planner/index.ts'
import {
  STORAGE_KEY,
  loadPreviewState,
  savePreviewState,
} from '../src/services/previewStorage.ts'

const FIXED_CLOCK = {
  referenceDate: '2026-12-24',
  nowMinutes: 9 * 60, // 9:00 AM
}

function makeTask(overrides: Partial<TaskItem> & { id: string; title: string }): TaskItem {
  return {
    subject: 'CS301',
    priority: 'medium',
    status: 'pending',
    dueLabel: 'Today',
    estimatedMinutes: 45,
    ...overrides,
  }
}

function makeBlock(
  overrides: Partial<ScheduleBlock> & {
    id: string
    title: string
    startMinutes: number
    endMinutes: number
  },
): ScheduleBlock {
  return {
    category: 'lecture',
    completed: false,
    ...overrides,
  }
}

function createMemoryStorage() {
  const store = new Map<string, string>()
  return {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null
    },
    setItem(key: string, value: string) {
      store.set(key, value)
    },
    raw: store,
  }
}

test('1. Empty task list produces valid empty plan with zero errors', () => {
  const plan = generateSmartPlan({
    tasks: [],
    schedule: [],
    settings: DEFAULT_PLANNER_SETTINGS,
    clock: FIXED_CLOCK,
    generatedAtIso: '2026-12-24T03:30:00.000Z',
  })

  assert.equal(plan.analyzedTasks.length, 0)
  assert.equal(plan.suggestions.length, 0)
  assert.equal(plan.conflicts.length, 0)
  assert.equal(plan.unscheduledTasks.length, 0)
  assert.equal(plan.validation.isValid, true)
  assert.equal(plan.availableSlots.length, 1)
  assert.equal(plan.summary.freeMinutes, 14 * 60)
})

test('2. Single task gets placed in a valid open slot with explanation', () => {
  const tasks = [
    makeTask({ id: 't1', title: 'Read Chapter 4 Notes', priority: 'high', estimatedMinutes: 60 }),
  ]
  const schedule = [
    makeBlock({
      id: 'b1',
      title: 'Operating Systems Lecture',
      startMinutes: 9 * 60,
      endMinutes: 10 * 60,
      category: 'lecture',
    }),
  ]

  const plan = generateSmartPlan({
    tasks,
    schedule,
    settings: DEFAULT_PLANNER_SETTINGS,
    clock: FIXED_CLOCK,
    generatedAtIso: '2026-12-24T03:30:00.000Z',
  })

  assert.equal(plan.analyzedTasks.length, 1)
  assert.equal(plan.suggestions.length, 1)
  assert.equal(plan.suggestions[0].type, 'reschedule_task')
  assert.equal(
    plan.suggestions[0].proposedEndMinutes - plan.suggestions[0].proposedStartMinutes,
    60,
  )
  assert.ok(plan.suggestions[0].reason.includes('Ranked #1'))
  assert.equal(plan.validation.isValid, true)
  // Original schedule must remain completely untouched
  assert.equal(schedule.length, 1)
})

test('3. Multiple tasks are scheduled deterministically without overlap and include break buffer', () => {
  const tasks = [
    makeTask({ id: 't1', title: 'Algorithms Assignment', priority: 'high', estimatedMinutes: 60 }),
    makeTask({ id: 't2', title: 'DBMS SQL Exercises', subject: 'CS304', priority: 'medium', estimatedMinutes: 45 }),
    makeTask({ id: 't3', title: 'Networks Summary', subject: 'CS307', priority: 'low', estimatedMinutes: 30 }),
  ]

  const settings: PlannerSettings = {
    workStartMinutes: 9 * 60,
    workEndMinutes: 14 * 60,
    breakDurationMinutes: 15,
    minSlotMinutes: 15,
    autoInsertBreaks: true,
    respectPastTime: false,
  }

  const firstRun = generateSmartPlan({
    tasks,
    schedule: [],
    settings,
    clock: FIXED_CLOCK,
    generatedAtIso: '2026-12-24T03:30:00.000Z',
  })
  const secondRun = generateSmartPlan({
    tasks,
    schedule: [],
    settings,
    clock: FIXED_CLOCK,
    generatedAtIso: '2026-12-24T03:30:00.000Z',
  })

  // Deterministic equality
  assert.deepEqual(firstRun.suggestions, secondRun.suggestions)
  assert.equal(firstRun.validation.isValid, true)
  assert.equal(firstRun.unscheduledTasks.length, 0)

  const taskSuggestions = firstRun.suggestions.filter((s) => s.type === 'reschedule_task')
  assert.equal(taskSuggestions.length, 3)

  const breakSuggestions = firstRun.suggestions.filter((s) => s.type === 'add_break')
  assert.ok(breakSuggestions.length >= 1, 'Should suggest recovery breaks between consecutive tasks')

  // Verify zero pairwise overlap across proposedTimeline
  const sorted = [...firstRun.proposedTimeline].sort((a, b) => a.startMinutes - b.startMinutes)
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(
      sorted[i].startMinutes >= sorted[i - 1].endMinutes,
      `Overlap detected between "${sorted[i - 1].title}" and "${sorted[i].title}"`,
    )
  }
})

test('4. Different priorities rank urgent > high > medium > low when deadlines match', () => {
  const tasks = [
    makeTask({ id: 'low', title: 'Low task', priority: 'low', dueLabel: 'Tomorrow', estimatedMinutes: 45 }),
    makeTask({ id: 'med', title: 'Medium task', priority: 'medium', dueLabel: 'Tomorrow', estimatedMinutes: 45 }),
    makeTask({ id: 'urgent', title: 'Urgent task', priority: 'urgent', dueLabel: 'Tomorrow', estimatedMinutes: 45 }),
    makeTask({ id: 'high', title: 'High task', priority: 'high', dueLabel: 'Tomorrow', estimatedMinutes: 45 }),
  ]

  const plan = generateSmartPlan({
    tasks,
    schedule: [],
    clock: FIXED_CLOCK,
  })

  assert.deepEqual(
    plan.analyzedTasks.map((item) => item.task.id),
    ['urgent', 'high', 'med', 'low'],
  )
})

test('5. Overdue deadlines are flagged overdue and ranked ahead of non-overdue tasks', () => {
  const tasks = [
    makeTask({
      id: 'upcoming-urgent',
      title: 'Upcoming urgent report',
      priority: 'urgent',
      dueLabel: 'Tomorrow',
      dueDate: '2026-12-25',
      estimatedMinutes: 30,
    }),
    makeTask({
      id: 'overdue-medium',
      title: 'Past due lab sheet',
      priority: 'medium',
      dueLabel: 'Yesterday',
      dueDate: '2026-12-22',
      estimatedMinutes: 30,
    }),
    makeTask({
      id: 'overdue-time-today',
      title: 'Morning quiz submission',
      priority: 'low',
      dueLabel: 'Today',
      dueTime: '8:00 AM', // before FIXED_CLOCK 9:00 AM
      estimatedMinutes: 15,
    }),
  ]

  const plan = generateSmartPlan({
    tasks,
    schedule: [],
    clock: FIXED_CLOCK,
  })

  const overdueIds = plan.analyzedTasks.filter((t) => t.isOverdue).map((t) => t.task.id)
  assert.equal(overdueIds.length, 2)
  assert.ok(overdueIds.includes('overdue-medium'))
  assert.ok(overdueIds.includes('overdue-time-today'))
  assert.equal(plan.analyzedTasks[0].task.id, 'overdue-medium')
  assert.equal(plan.analyzedTasks[2].task.id, 'upcoming-urgent')
  assert.equal(plan.summary.overdueTasks, 2)
})

test('6. Schedule conflicts: resolves fixed-vs-movable overlap and flags fixed-vs-fixed overlap', () => {
  // Case A: fixed lecture overlaps movable study block
  const scheduleMovable = [
    makeBlock({
      id: 'lec-1',
      title: 'CN Seminar',
      startMinutes: 14 * 60,
      endMinutes: 15 * 60 + 15,
      category: 'lecture',
    }),
    makeBlock({
      id: 'sty-1',
      title: 'Deep Study: OS Worksheet',
      subject: 'CS301',
      startMinutes: 14 * 60 + 45,
      endMinutes: 16 * 60,
      category: 'study',
    }),
  ]

  const planA = generateSmartPlan({
    tasks: [],
    schedule: scheduleMovable,
    clock: FIXED_CLOCK,
  })

  assert.equal(planA.conflicts.length, 1)
  assert.equal(planA.conflicts[0].kind, 'fixed_vs_movable')
  assert.equal(planA.suggestions.length, 1)
  assert.equal(planA.suggestions[0].type, 'resolve_conflict')
  assert.equal(planA.suggestions[0].targetBlockId, 'sty-1')
  assert.equal(planA.validation.isValid, true)

  // Case B: two fixed classes overlap — never moved silently
  const scheduleFixedFixed = [
    makeBlock({
      id: 'lec-a',
      title: 'OS Lecture',
      startMinutes: 10 * 60,
      endMinutes: 11 * 60,
      category: 'lecture',
      isFixed: true,
    }),
    makeBlock({
      id: 'lab-b',
      title: 'DBMS Lab',
      startMinutes: 10 * 60 + 30,
      endMinutes: 12 * 60,
      category: 'lab',
      isFixed: true,
    }),
  ]

  const planB = generateSmartPlan({
    tasks: [],
    schedule: scheduleFixedFixed,
    clock: FIXED_CLOCK,
  })

  assert.equal(planB.conflicts.length, 1)
  assert.equal(planB.conflicts[0].kind, 'fixed_vs_fixed')
  assert.equal(planB.summary.unresolvableConflictCount, 1)
  assert.equal(planB.suggestions.length, 0)
})

test('7. Insufficient available time flags unfit tasks and provides alternative info', () => {
  const schedule = [
    makeBlock({
      id: 'busy-1',
      title: 'All-day Hackathon',
      startMinutes: 9 * 60,
      endMinutes: 12 * 60,
      category: 'lecture',
      isFixed: true,
    }),
    makeBlock({
      id: 'busy-2',
      title: 'Afternoon Workshop',
      startMinutes: 12 * 60 + 30,
      endMinutes: 17 * 60,
      category: 'lab',
      isFixed: true,
    }),
  ]

  const settings: PlannerSettings = {
    workStartMinutes: 9 * 60,
    workEndMinutes: 17 * 60,
    breakDurationMinutes: 15,
    minSlotMinutes: 15,
    autoInsertBreaks: true,
    respectPastTime: false,
  }

  const tasks = [
    makeTask({
      id: 'big-task',
      title: 'Build Full Project Prototype',
      priority: 'urgent',
      estimatedMinutes: 120,
    }),
  ]

  const plan = generateSmartPlan({
    tasks,
    schedule,
    settings,
    clock: FIXED_CLOCK,
  })

  assert.equal(plan.suggestions.length, 0)
  assert.equal(plan.unscheduledTasks.length, 1)
  assert.equal(plan.unscheduledTasks[0].taskId, 'big-task')
  assert.equal(plan.unscheduledTasks[0].largestFreeSlotMinutes, 30)
  assert.ok(plan.unscheduledTasks[0].suggestions.length >= 1)
})

test('8. Accepting a suggestion updates schedule safely and blocks overlapping/duplicate apply', () => {
  const schedule = [
    makeBlock({
      id: 'lec-1',
      title: 'Lecture',
      startMinutes: 9 * 60,
      endMinutes: 10 * 60,
      category: 'lecture',
    }),
  ]
  const tasks = [
    makeTask({ id: 't1', title: 'Write Summary', estimatedMinutes: 45 }),
  ]

  const plan = generateSmartPlan({ tasks, schedule, clock: FIXED_CLOCK })
  const sug = plan.suggestions[0]

  const applied = applyApprovedSuggestionToSchedule(
    sug,
    schedule,
    tasks,
    DEFAULT_PLANNER_SETTINGS,
  )
  assert.equal(applied.ok, true)
  if (!applied.ok) return
  assert.equal(applied.nextSchedule.length, 2)
  assert.ok(applied.logEntry.includes('Approved:'))

  // Attempting to re-apply the same task suggestion must be rejected (no duplicate block)
  const duplicate = applyApprovedSuggestionToSchedule(
    sug,
    applied.nextSchedule,
    tasks,
    DEFAULT_PLANNER_SETTINGS,
  )
  assert.equal(duplicate.ok, false)

  // Attempting to apply a stale suggestion onto a now-overlapping schedule must be rejected
  const nowConflictedSchedule = [
    ...schedule,
    makeBlock({
      id: 'manual-1',
      title: 'Sudden Appointment',
      startMinutes: sug.proposedStartMinutes,
      endMinutes: sug.proposedEndMinutes,
      category: 'personal',
    }),
  ]
  const stale = applyApprovedSuggestionToSchedule(
    sug,
    nowConflictedSchedule,
    tasks,
    DEFAULT_PLANNER_SETTINGS,
  )
  assert.equal(stale.ok, false)
})

test('9. Rejecting a suggestion leaves schedule unchanged', () => {
  const schedule = [
    makeBlock({
      id: 'lec-1',
      title: 'Lecture',
      startMinutes: 9 * 60,
      endMinutes: 10 * 60,
      category: 'lecture',
    }),
  ]
  const tasks = [makeTask({ id: 't1', title: 'Practice DSA', estimatedMinutes: 60 })]
  const originalCopy = structuredClone(schedule)

  const plan = generateSmartPlan({ tasks, schedule, clock: FIXED_CLOCK })
  const rejected = plan.suggestions.map((s, idx) =>
    idx === 0 ? { ...s, status: 'dismissed' as const } : s,
  )

  const rejectAttempt = applyApprovedSuggestionToSchedule(
    rejected[0],
    schedule,
    tasks,
    DEFAULT_PLANNER_SETTINGS,
  )
  assert.equal(rejectAttempt.ok, false)
  assert.deepEqual(schedule, originalCopy)
})

test('10. Modifying a suggestion validates bounds and overlaps cleanly', () => {
  const schedule = [
    makeBlock({
      id: 'lec-1',
      title: 'Math Lecture',
      startMinutes: 10 * 60,
      endMinutes: 11 * 60,
      category: 'lecture',
    }),
  ]

  // Valid non-overlapping modification
  const validEdit = validateSuggestionMove(
    11 * 60 + 15,
    12 * 60,
    schedule,
    DEFAULT_PLANNER_SETTINGS,
  )
  assert.equal(validEdit.isValid, true)

  // Overlapping modification rejected
  const overlapEdit = validateSuggestionMove(
    10 * 60 + 30,
    11 * 60 + 30,
    schedule,
    DEFAULT_PLANNER_SETTINGS,
  )
  assert.equal(overlapEdit.isValid, false)
  assert.ok(overlapEdit.errors[0].includes('Math Lecture'))

  // Reversed start/end rejected
  const reversedEdit = validateSuggestionMove(
    13 * 60,
    12 * 60,
    schedule,
    DEFAULT_PLANNER_SETTINGS,
  )
  assert.equal(reversedEdit.isValid, false)
})

test('11. Data persistence round-trips cleanly and preserves legacy v1 localStorage snapshots', () => {
  const storage = createMemoryStorage()

  // Simulate an older Phase 1 localStorage snapshot WITHOUT plannerSettings / dueDate / isFixed
  const legacySnapshot: DashboardSnapshot = {
    studentName: 'Jeevan',
    semesterLabel: 'Semester 5',
    dailyFocusTargetMinutes: 240,
    tasks: [
      {
        id: 'legacy-task-1',
        title: 'Existing user task',
        subject: 'CS301',
        priority: 'high',
        status: 'pending',
        dueLabel: 'Today',
        estimatedMinutes: 60,
      },
    ],
    schedule: [
      {
        id: 'legacy-blk-1',
        title: 'Existing lecture',
        startMinutes: 540,
        endMinutes: 600,
        category: 'lecture',
        completed: false,
      },
    ],
    suggestions: [
      {
        id: 'legacy-sug-1',
        type: 'reschedule_task',
        title: 'Existing suggestion',
        reason: 'Legacy reason',
        targetTaskId: 'legacy-task-1',
        currentWindowLabel: 'Unscheduled',
        proposedStartMinutes: 660,
        proposedEndMinutes: 720,
        proposedWindowLabel: '11:00 AM – 12:00 PM',
        confidenceLabel: 'High fit',
        status: 'pending',
      },
    ],
    habits: [],
    goals: [],
    subjects: [],
    expenses: [],
    monthlyBudgetLimit: 12000,
    currency: 'INR',
    reminders: [],
    weeklyFocus: [],
    approvedLog: ['Approved legacy entry'],
  }

  storage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'sample', snapshot: legacySnapshot }))

  const loadedLegacy = loadPreviewState(storage)
  assert.equal(loadedLegacy.ok, true)
  assert.ok(loadedLegacy.ok && loadedLegacy.data)
  assert.equal(loadedLegacy.data.snapshot.tasks[0].title, 'Existing user task')
  assert.deepEqual(loadedLegacy.data.snapshot.plannerSettings, DEFAULT_PLANNER_SETTINGS)
  assert.deepEqual(loadedLegacy.data.snapshot.approvedLog, ['Approved legacy entry'])

  // Save updated planner settings and reload (simulating browser refresh)
  const updatedState = {
    mode: loadedLegacy.data.mode,
    snapshot: {
      ...loadedLegacy.data.snapshot,
      plannerSettings: {
        ...DEFAULT_PLANNER_SETTINGS,
        workStartMinutes: 7 * 60 + 30,
        breakDurationMinutes: 20,
      },
      lastPlanGeneratedAt: '2026-12-24T04:00:00.000Z',
    },
  }
  const saved = savePreviewState(updatedState, storage)
  assert.equal(saved.ok, true)

  const reloaded = loadPreviewState(storage)
  assert.equal(reloaded.ok, true)
  assert.ok(reloaded.ok && reloaded.data)
  assert.equal(reloaded.data.snapshot.plannerSettings?.workStartMinutes, 7 * 60 + 30)
  assert.equal(reloaded.data.snapshot.plannerSettings?.breakDurationMinutes, 20)
  assert.equal(reloaded.data.snapshot.lastPlanGeneratedAt, '2026-12-24T04:00:00.000Z')

  // Corrupted storage must report error without overwriting raw stored content
  const corruptRaw = '{"mode":"broken"'
  storage.setItem(STORAGE_KEY, corruptRaw)
  const corruptResult = loadPreviewState(storage)
  assert.equal(corruptResult.ok, false)
  assert.equal(storage.getItem(STORAGE_KEY), corruptRaw)
})

test('12. Available time-slot detection merges overlaps and honors minSlotMinutes', () => {
  const schedule = [
    makeBlock({
      id: 'c1',
      title: 'Morning Class',
      startMinutes: 9 * 60,
      endMinutes: 10 * 60 + 30,
      category: 'lecture',
    }),
    makeBlock({
      id: 'c2',
      title: 'Overlapping Lab',
      startMinutes: 10 * 60,
      endMinutes: 11 * 60 + 30,
      category: 'lab',
    }),
    makeBlock({
      id: 'brk',
      title: 'Lunch Break',
      startMinutes: 11 * 60 + 40, // only 10m gap from 11:30 -> below minSlotMinutes (15)
      endMinutes: 12 * 60 + 30,
      category: 'break',
    }),
  ]

  const settings: PlannerSettings = {
    workStartMinutes: 8 * 60,
    workEndMinutes: 14 * 60,
    breakDurationMinutes: 15,
    minSlotMinutes: 15,
    autoInsertBreaks: true,
    respectPastTime: false,
  }

  const slots = computeAvailableSlots(schedule, settings)
  assert.equal(slots.length, 2)
  assert.deepEqual(
    slots.map((s) => [s.startMinutes, s.endMinutes, s.durationMinutes]),
    [
      [8 * 60, 9 * 60, 60],
      [12 * 60 + 30, 14 * 60, 90],
    ],
  )
})

test('13. Alternative time suggestions are distinct and valid against the live schedule', () => {
  const schedule = [
    makeBlock({
      id: 'lec-1',
      title: 'Systems Lecture',
      startMinutes: 10 * 60,
      endMinutes: 11 * 60,
      category: 'lecture',
    }),
    makeBlock({
      id: 'lab-1',
      title: 'Networks Lab',
      startMinutes: 14 * 60,
      endMinutes: 15 * 60,
      category: 'lab',
    }),
  ]
  const tasks = [
    makeTask({ id: 't1', title: 'Write Notes', priority: 'high', estimatedMinutes: 45 }),
  ]

  const plan = generateSmartPlan({
    tasks,
    schedule,
    settings: DEFAULT_PLANNER_SETTINGS,
    clock: FIXED_CLOCK,
  })

  const primary = plan.suggestions[0]
  assert.ok(primary.alternatives && primary.alternatives.length >= 1)
  for (const alt of primary.alternatives) {
    assert.notEqual(alt.startMinutes, primary.proposedStartMinutes)
    const check = validateSuggestionMove(
      alt.startMinutes,
      alt.endMinutes,
      schedule,
      DEFAULT_PLANNER_SETTINGS,
    )
    assert.equal(check.isValid, true, `Alternative slot ${alt.windowLabel} should be valid`)
  }
})

test('14. Movable-vs-movable conflict resolves cleanly while preserving anchor block', () => {
  const schedule = [
    makeBlock({
      id: 'sty-a',
      title: 'Study Block A',
      startMinutes: 10 * 60,
      endMinutes: 11 * 60,
      category: 'study',
      isFixed: false,
    }),
    makeBlock({
      id: 'sty-b',
      title: 'Study Block B',
      startMinutes: 10 * 60 + 30,
      endMinutes: 11 * 60 + 30,
      category: 'study',
      isFixed: false,
    }),
  ]

  const plan = generateSmartPlan({ tasks: [], schedule, clock: FIXED_CLOCK })
  assert.equal(plan.conflicts.length, 1)
  assert.equal(plan.conflicts[0].kind, 'movable_vs_movable')
  assert.equal(plan.suggestions.length, 1)
  assert.equal(plan.suggestions[0].targetBlockId, 'sty-b')
  assert.equal(plan.validation.isValid, true)
})

test('15. Auto-inserted add_break suggestions validate and apply cleanly onto schedule', () => {
  const tasks = [
    makeTask({ id: 't1', title: 'Task Alpha', priority: 'urgent', estimatedMinutes: 60 }),
    makeTask({ id: 't2', title: 'Task Beta', priority: 'high', estimatedMinutes: 45 }),
  ]

  const settings: PlannerSettings = {
    workStartMinutes: 9 * 60,
    workEndMinutes: 14 * 60,
    breakDurationMinutes: 15,
    minSlotMinutes: 15,
    autoInsertBreaks: true,
    respectPastTime: false,
  }

  const plan = generateSmartPlan({ tasks, schedule: [], settings, clock: FIXED_CLOCK })
  const taskSugs = plan.suggestions.filter((s) => s.type === 'reschedule_task')
  const breakSug = plan.suggestions.find((s) => s.type === 'add_break')
  assert.ok(breakSug, 'Expected an add_break suggestion between consecutive tasks')

  let liveSchedule: ScheduleBlock[] = []
  for (const sug of [...taskSugs, breakSug]) {
    const valid = validateSuggestionAgainstSchedule(sug, liveSchedule, settings)
    assert.equal(valid.isValid, true)
    const applied = applyApprovedSuggestionToSchedule(sug, liveSchedule, tasks, settings)
    assert.equal(applied.ok, true)
    if (applied.ok) {
      liveSchedule = applied.nextSchedule
    }
  }
  assert.equal(liveSchedule.length, 3)
  assert.ok(liveSchedule.some((b) => b.category === 'break'))
})

test('16. Settings validation rejects invalid values and late-night respectPastTime handles ended day gracefully', () => {
  assert.equal(
    validatePlannerSettings({ ...DEFAULT_PLANNER_SETTINGS, breakDurationMinutes: 90 }).ok,
    false,
  )
  assert.equal(
    validatePlannerSettings({
      ...DEFAULT_PLANNER_SETTINGS,
      workStartMinutes: 18 * 60,
      workEndMinutes: 17 * 60,
    }).ok,
    false,
  )
  assert.equal(
    validatePlannerSettings({ ...DEFAULT_PLANNER_SETTINGS, minSlotMinutes: 2 }).ok,
    false,
  )

  const plan = generateSmartPlan({
    tasks: [makeTask({ id: 't-late', title: 'Late revision', estimatedMinutes: 45 })],
    schedule: [],
    settings: { ...DEFAULT_PLANNER_SETTINGS, respectPastTime: true },
    clock: { referenceDate: '2026-12-24', nowMinutes: 23 * 60 + 30 },
  })
  assert.equal(plan.availableSlots.length, 0)
  assert.equal(plan.unscheduledTasks.length, 1)
  assert.ok(plan.unscheduledTasks[0].reason.includes('working window for today has ended'))
})

test('17. Legacy task missing dueLabel hydrates safely without throwing', () => {
  const storage = createMemoryStorage()
  const badLegacy = {
    mode: 'sample',
    snapshot: {
      studentName: 'Jeevan',
      semesterLabel: 'Sem 5',
      dailyFocusTargetMinutes: 240,
      tasks: [
        {
          id: 'old-t1',
          title: 'Legacy task missing dueLabel',
          subject: 'CS301',
          priority: 'high',
          status: 'pending',
          estimatedMinutes: 30,
        },
      ],
      schedule: [],
      suggestions: [],
      habits: [],
      goals: [],
      subjects: [],
      expenses: [],
      monthlyBudgetLimit: 12000,
      currency: 'INR',
      reminders: [],
      weeklyFocus: [],
      approvedLog: [],
    },
  }
  storage.setItem(STORAGE_KEY, JSON.stringify(badLegacy))

  const loaded = loadPreviewState(storage)
  assert.equal(loaded.ok, true)
  assert.ok(loaded.ok && loaded.data)
  assert.equal(loaded.data.snapshot.tasks[0].dueLabel, '')

  const plan = generateSmartPlan({
    tasks: loaded.data.snapshot.tasks,
    schedule: loaded.data.snapshot.schedule,
    clock: FIXED_CLOCK,
  })
  assert.equal(plan.analyzedTasks.length, 1)
  assert.equal(plan.validation.isValid, true)
})

test('18. Strict approval invariant: generating plan never mutates input tasks or schedule', () => {
  const tasks = [
    makeTask({ id: 't1', title: 'Overdue Task', priority: 'high', dueLabel: 'Overdue', estimatedMinutes: 45 }),
    makeTask({ id: 't2', title: 'Today Task', priority: 'medium', dueLabel: 'Today', estimatedMinutes: 60 }),
  ]
  const schedule = [
    makeBlock({
      id: 'b1',
      title: 'Lecture',
      startMinutes: 9 * 60,
      endMinutes: 10 * 60,
      category: 'lecture',
    }),
    makeBlock({
      id: 'b2',
      title: 'Study Overlap',
      startMinutes: 9 * 60 + 30,
      endMinutes: 10 * 60 + 30,
      category: 'study',
    }),
  ]
  const tasksSnapshot = structuredClone(tasks)
  const scheduleSnapshot = structuredClone(schedule)

  const plan = generateSmartPlan({ tasks, schedule, clock: FIXED_CLOCK })
  assert.ok(plan.suggestions.length >= 2)
  assert.deepEqual(tasks, tasksSnapshot)
  assert.deepEqual(schedule, scheduleSnapshot)
})

test('19. Generic "Overdue" preset displays "Overdue" (not "Overdue by 1 day")', () => {
  const generic = evaluateTaskDeadline(
    makeTask({ id: 'g1', title: 'Generic Overdue', dueLabel: 'Overdue' }),
    FIXED_CLOCK,
  )
  assert.equal(generic.isOverdue, true)
  assert.equal(generic.deadlineStatus, 'Overdue')

  const dated = evaluateTaskDeadline(
    makeTask({
      id: 'd1',
      title: 'Dated Overdue',
      dueLabel: '2026-12-22',
      dueDate: '2026-12-22',
    }),
    FIXED_CLOCK,
  )
  assert.equal(dated.isOverdue, true)
  assert.equal(dated.deadlineStatus, 'Overdue by 2 days')
})

test('20. Sample dataset suggestions match deterministic planner IDs and full task durations', () => {
  const sample = createSampleSnapshot()
  const plan = generateSmartPlan({
    tasks: sample.tasks,
    schedule: sample.schedule,
    settings: DEFAULT_PLANNER_SETTINGS,
    clock: { referenceDate: '2026-12-24', nowMinutes: 9 * 60 },
  })

  // Sample suggestion IDs match deterministic engine IDs (zero initial drift banner)
  assert.deepEqual(
    sample.suggestions.map((s) => s.id),
    plan.suggestions.map((s) => s.id),
  )

  // Sample suggestion for task-4 matches task-4's full 60-minute estimate
  const task4 = sample.tasks.find((t) => t.id === 'task-4')!
  const sug4 = sample.suggestions.find((s) => s.targetTaskId === 'task-4')!
  assert.equal(sug4.proposedEndMinutes - sug4.proposedStartMinutes, task4.estimatedMinutes)

  // Deduplicating retained historical items against fresh IDs keeps IDs strictly unique
  const rejected = sample.suggestions.map((s) => ({ ...s, status: 'dismissed' as const }))
  const freshIds = new Set(plan.suggestions.map((item) => item.id))
  const merged = [
    ...plan.suggestions,
    ...rejected.filter((item) => item.status !== 'pending' && !freshIds.has(item.id)),
  ]
  assert.equal(new Set(merged.map((item) => item.id)).size, merged.length)
})
