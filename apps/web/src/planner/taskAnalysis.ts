import type {
  ScheduleBlock,
  TaskAnalysisItem,
  TaskItem,
  TaskPriority,
  UrgencyTier,
} from '../../../../shared/types/models.ts'
import { formatMinutesDuration, formatMinutesLabel, getLocalIsoDate } from './defaults.ts'

export interface PlanningReferenceClock {
  referenceDate: string // YYYY-MM-DD
  nowMinutes: number // 0..1439
}

const PRIORITY_WEIGHTS: Record<TaskPriority, number> = {
  urgent: 100,
  high: 70,
  medium: 42,
  low: 20,
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'this',
  'that',
  'from',
  'your',
  'deep',
  'study',
  'finish',
  'complete',
  'evening',
  'morning',
  'afternoon',
  'session',
  'work',
])

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token))
}

function tokensRoughlyMatch(a: string, b: string): boolean {
  if (a === b) return true
  if (a.length >= 5 && b.length >= 5) {
    return a.slice(0, 5) === b.slice(0, 5)
  }
  return false
}

export function parseDueTimeMinutes(dueTime?: string): number | null {
  if (!dueTime) return null
  const trimmed = dueTime.trim().toUpperCase()

  const twelveHour = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/.exec(trimmed)
  if (twelveHour) {
    let hours = Number(twelveHour[1])
    const mins = Number(twelveHour[2])
    const period = twelveHour[3]
    if (hours < 1 || hours > 12 || mins < 0 || mins > 59) return null
    if (period === 'AM' && hours === 12) hours = 0
    if (period === 'PM' && hours !== 12) hours += 12
    return hours * 60 + mins
  }

  const twentyFourHour = /^(\d{1,2}):(\d{2})$/.exec(trimmed)
  if (twentyFourHour) {
    const hours = Number(twentyFourHour[1])
    const mins = Number(twentyFourHour[2])
    if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null
    return hours * 60 + mins
  }

  return null
}

function dayDiffFromIso(targetIso: string, referenceIso: string): number | null {
  const targetMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetIso)
  const refMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(referenceIso)
  if (!targetMatch || !refMatch) return null
  const targetUtc = Date.UTC(
    Number(targetMatch[1]),
    Number(targetMatch[2]) - 1,
    Number(targetMatch[3]),
  )
  const refUtc = Date.UTC(
    Number(refMatch[1]),
    Number(refMatch[2]) - 1,
    Number(refMatch[3]),
  )
  return Math.round((targetUtc - refUtc) / 86_400_000)
}

export interface DeadlineEvaluation {
  isOverdue: boolean
  daysFromToday: number | null
  dueMinutes: number | null
  deadlineScore: number
  deadlineStatus: string
  urgencyTier: UrgencyTier
}

export function evaluateTaskDeadline(
  task: TaskItem,
  clock: PlanningReferenceClock,
): DeadlineEvaluation {
  // Canonical deadline field: `dueAt` (UTC ISO timestamptz).
  // Falls back to legacy `dueDate` / `dueTime` / `dueLabel` for local preview items.
  let effectiveDueDate = task.dueDate
  let dueMinutes = parseDueTimeMinutes(task.dueTime)

  if (task.dueAt) {
    const parsedInstant = new Date(task.dueAt)
    if (!Number.isNaN(parsedInstant.getTime())) {
      effectiveDueDate = getLocalIsoDate(parsedInstant)
      dueMinutes = parsedInstant.getHours() * 60 + parsedInstant.getMinutes()
    }
  }

  const label = (task.dueLabel ?? '').trim().toLowerCase()

  let daysFromToday: number | null = null
  if (effectiveDueDate) {
    daysFromToday = dayDiffFromIso(effectiveDueDate, clock.referenceDate)
  } else if (label.includes('overdue') || label.includes('yesterday')) {
    daysFromToday = -1
  } else if (label.includes('today')) {
    daysFromToday = 0
  } else if (label.includes('tomorrow')) {
    daysFromToday = 1
  } else if (label.includes('this week') || label.includes('week')) {
    daysFromToday = 4
  }

  const isExplicitlyOverdue = !task.dueAt && label.includes('overdue')
  const isPastDay = daysFromToday !== null && daysFromToday < 0
  const isPastTimeToday =
    daysFromToday === 0 && dueMinutes !== null && dueMinutes < clock.nowMinutes
  const isOverdue = isExplicitlyOverdue || isPastDay || isPastTimeToday

  let deadlineScore = 8
  let deadlineStatus = task.dueLabel || 'No deadline'
  let urgencyTier: UrgencyTier = 'backlog'

  if (isOverdue) {
    const overdueDays =
      daysFromToday !== null && daysFromToday < 0 ? Math.abs(daysFromToday) : 0
    const hasSpecificPastDay =
      (Boolean(effectiveDueDate) || label.includes('yesterday')) &&
      daysFromToday !== null &&
      daysFromToday < 0
    deadlineScore = 120 + Math.min(overdueDays * 8, 32)
    urgencyTier = 'overdue'
    if (hasSpecificPastDay && overdueDays >= 1) {
      deadlineStatus = `Overdue by ${overdueDays} day${overdueDays === 1 ? '' : 's'}`
    } else if (isPastTimeToday && dueMinutes !== null) {
      deadlineStatus = `Overdue (was due ${formatMinutesLabel(dueMinutes)})`
    } else {
      deadlineStatus = 'Overdue'
    }
  } else if (daysFromToday === 0) {
    if (dueMinutes !== null && dueMinutes - clock.nowMinutes <= 240) {
      deadlineScore = 72
      urgencyTier = 'urgent'
      deadlineStatus = `Due today at ${formatMinutesLabel(dueMinutes)}`
    } else {
      deadlineScore = 54
      urgencyTier = task.priority === 'urgent' ? 'urgent' : 'due_today'
      deadlineStatus = dueMinutes !== null
        ? `Due today at ${formatMinutesLabel(dueMinutes)}`
        : 'Due today'
    }
  } else if (daysFromToday === 1) {
    deadlineScore = 34
    urgencyTier = task.priority === 'urgent' ? 'urgent' : 'upcoming'
    deadlineStatus = dueMinutes !== null
      ? `Due tomorrow at ${formatMinutesLabel(dueMinutes)}`
      : 'Due tomorrow'
  } else if (daysFromToday !== null && daysFromToday <= 3) {
    deadlineScore = 24
    urgencyTier = task.priority === 'urgent' ? 'urgent' : 'upcoming'
    deadlineStatus = `Due in ${daysFromToday} days`
  } else if (daysFromToday !== null && daysFromToday <= 7) {
    deadlineScore = 14
    urgencyTier = task.priority === 'urgent' ? 'urgent' : 'upcoming'
    deadlineStatus = task.dueDate ? `Due in ${daysFromToday} days` : 'Due this week'
  } else if (task.priority === 'urgent') {
    urgencyTier = 'urgent'
  }

  return {
    isOverdue,
    daysFromToday,
    dueMinutes,
    deadlineScore,
    deadlineStatus,
    urgencyTier,
  }
}

export function findLinkedScheduleBlock(
  task: TaskItem,
  blocks: ScheduleBlock[],
): ScheduleBlock | null {
  const direct = blocks.find((block) => block.linkedTaskId === task.id)
  if (direct) return direct

  const taskSubject = task.subject.trim().toLowerCase()
  const taskTokens = tokenize(task.title)
  if (!taskSubject || taskTokens.length === 0) return null

  for (const block of blocks) {
    if (block.category === 'lecture' || block.category === 'lab' || block.category === 'break') {
      continue
    }
    const blockSubject = (block.subject ?? '').trim().toLowerCase()
    if (!blockSubject || blockSubject !== taskSubject) continue

    const blockTokens = tokenize(block.title)
    let matches = 0
    for (const token of taskTokens) {
      if (blockTokens.some((bToken) => tokensRoughlyMatch(token, bToken))) {
        matches += 1
      }
    }
    if (matches >= 2) {
      return block
    }
  }

  return null
}

export function getDefaultReferenceClock(): PlanningReferenceClock {
  const now = new Date()
  return {
    referenceDate: getLocalIsoDate(now),
    nowMinutes: now.getHours() * 60 + now.getMinutes(),
  }
}

/**
 * Deterministic rule-based analysis over unfinished tasks.
 * Never calls external APIs or AI models.
 */
export function analyzeTasks(
  tasks: TaskItem[],
  schedule: ScheduleBlock[],
  clock: PlanningReferenceClock = getDefaultReferenceClock(),
): TaskAnalysisItem[] {
  const unfinished = tasks.filter((task) => task.status !== 'completed')

  const evaluated = unfinished.map((task) => {
    const deadline = evaluateTaskDeadline(task, clock)
    const priorityScore = PRIORITY_WEIGHTS[task.priority]
    const inProgressBonus = task.status === 'in_progress' ? 12 : 0
    const quickWinBonus = task.estimatedMinutes <= 30 ? 8 : task.estimatedMinutes <= 60 ? 4 : 0

    const score = priorityScore + deadline.deadlineScore + inProgressBonus + quickWinBonus
    const linkedBlock = findLinkedScheduleBlock(task, schedule)

    const scoreBreakdown = [
      `Priority (${task.priority}): +${priorityScore}`,
      `Deadline (${deadline.deadlineStatus}): +${deadline.deadlineScore}`,
    ]
    if (inProgressBonus > 0) {
      scoreBreakdown.push(`In progress momentum: +${inProgressBonus}`)
    }
    if (quickWinBonus > 0) {
      scoreBreakdown.push(
        `Duration fit (${formatMinutesDuration(task.estimatedMinutes)}): +${quickWinBonus}`,
      )
    }

    const explanationParts = [
      `${task.priority.charAt(0).toUpperCase() + task.priority.slice(1)} priority`,
      deadline.deadlineStatus.toLowerCase(),
      `est. ${formatMinutesDuration(task.estimatedMinutes)}`,
    ]
    if (task.status === 'in_progress') {
      explanationParts.push('already started')
    }
    if (linkedBlock) {
      explanationParts.push(`already covered by "${linkedBlock.title}"`)
    }

    return {
      task,
      score,
      urgencyTier: deadline.urgencyTier,
      isOverdue: deadline.isOverdue,
      deadlineStatus: deadline.deadlineStatus,
      isAlreadyScheduled: linkedBlock !== null,
      linkedBlockId: linkedBlock?.id,
      linkedBlockTitle: linkedBlock?.title,
      scoreBreakdown,
      explanation: explanationParts.join(' · '),
      daysSort: deadline.daysFromToday ?? 999,
      dueMinsSort: deadline.dueMinutes ?? 1440,
      prioritySort: PRIORITY_RANK[task.priority],
    }
  })

  evaluated.sort((a, b) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1
    if (b.score !== a.score) return b.score - a.score
    if (a.daysSort !== b.daysSort) return a.daysSort - b.daysSort
    if (a.dueMinsSort !== b.dueMinsSort) return a.dueMinsSort - b.dueMinsSort
    if (b.prioritySort !== a.prioritySort) return b.prioritySort - a.prioritySort
    if (a.task.estimatedMinutes !== b.task.estimatedMinutes) {
      return a.task.estimatedMinutes - b.task.estimatedMinutes
    }
    return a.task.title.localeCompare(b.task.title)
  })

  return evaluated.map((entry, index) => ({
    task: entry.task,
    rank: index + 1,
    score: entry.score,
    urgencyTier: entry.urgencyTier,
    isOverdue: entry.isOverdue,
    deadlineStatus: entry.deadlineStatus,
    isAlreadyScheduled: entry.isAlreadyScheduled,
    linkedBlockId: entry.linkedBlockId,
    linkedBlockTitle: entry.linkedBlockTitle,
    scoreBreakdown: entry.scoreBreakdown,
    explanation: entry.explanation,
  }))
}
