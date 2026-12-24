import type {
  DailyPlanSummary,
  PlannedScheduleItem,
  PlannerAlternativeSlot,
  PlannerSettings,
  PlannerSuggestion,
  ScheduleBlock,
  SmartPlanResult,
  TaskItem,
  UnscheduledTaskNotice,
} from '../../../../shared/types/models.ts'
import { analyzeScheduleConflicts } from './conflictEngine.ts'
import {
  formatMinutesDuration,
  formatRangeLabel,
  normalizePlannerSettings,
} from './defaults.ts'
import {
  analyzeTasks,
  getDefaultReferenceClock,
  type PlanningReferenceClock,
} from './taskAnalysis.ts'
import {
  computeAvailableSlots,
  computeOccupiedMinutes,
  findCandidatePlacements,
  getEffectiveWorkStart,
  isBlockFixed,
  isValidBlockBounds,
  mergeIntervals,
  type MinuteInterval,
} from './timeSlots.ts'
import { validateProposedTimeline, validateSuggestionAgainstSchedule } from './validator.ts'

export interface GenerateSmartPlanInput {
  tasks: TaskItem[]
  schedule: ScheduleBlock[]
  settings?: Partial<PlannerSettings>
  focusTargetMinutes?: number
  clock?: PlanningReferenceClock
  generatedAtIso?: string
}

function getStudyMinutes(blocks: ScheduleBlock[]): number {
  return blocks
    .filter(
      (block) =>
        isValidBlockBounds(block) &&
        (block.category === 'study' ||
          block.category === 'lecture' ||
          block.category === 'lab'),
    )
    .reduce((sum, block) => sum + (block.endMinutes - block.startMinutes), 0)
}

function toAlternatives(
  candidates: ReturnType<typeof findCandidatePlacements>,
  chosenStart: number,
  maxAlternatives = 3,
): PlannerAlternativeSlot[] {
  return candidates
    .filter((candidate) => candidate.startMinutes !== chosenStart)
    .slice(0, maxAlternatives)
    .map((candidate) => ({
      startMinutes: candidate.startMinutes,
      endMinutes: candidate.endMinutes,
      windowLabel: formatRangeLabel(candidate.startMinutes, candidate.endMinutes),
      confidenceLabel: candidate.confidenceLabel,
      reason: candidate.reason,
    }))
}

/**
 * Generates a deterministic, approval-gated daily schedule plan.
 * Pure function: NEVER mutates input arrays or blocks.
 */
export function generateSmartPlan(input: GenerateSmartPlanInput): SmartPlanResult {
  const settings = normalizePlannerSettings(input.settings)
  const clock = input.clock ?? getDefaultReferenceClock()
  const generatedAtIso = input.generatedAtIso ?? new Date().toISOString()
  const focusTargetMinutes = input.focusTargetMinutes ?? 240

  // 1. Analyze existing schedule conflicts & invalid windows
  const { conflicts, invalidBlocks } = analyzeScheduleConflicts(input.schedule)
  const unresolvableConflictIds = new Set(
    conflicts
      .filter((conflict) => conflict.kind === 'fixed_vs_fixed')
      .map((conflict) => conflict.id),
  )

  // 2. Analyze unfinished tasks (priority + deadline + overdue + duration)
  const analyzedTasks = analyzeTasks(input.tasks, input.schedule, clock)

  // 3. Initial available slots based on current live schedule
  const effectiveStart = getEffectiveWorkStart(settings, clock.nowMinutes)
  const availableSlots = computeAvailableSlots(input.schedule, settings, {
    nowMinutes: clock.nowMinutes,
  })

  // 4. Maintain a working virtual copy of blocks ONLY to compute proposed moves.
  //    Original input.schedule is NEVER mutated.
  let virtualBlocks: ScheduleBlock[] = input.schedule
    .filter(isValidBlockBounds)
    .map((block) => ({ ...block }))

  const suggestions: PlannerSuggestion[] = []
  const movedBlockIds = new Set<string>()
  const movedMetaByBlockId = new Map<
    string,
    {
      originalStart: number
      originalEnd: number
      reason: string
      suggestionId: string
    }
  >()
  const addedProposedItems: PlannedScheduleItem[] = []
  const unscheduledTasks: UnscheduledTaskNotice[] = []

  // Step A: Resolve overlapping movable blocks first.
  for (const conflict of conflicts) {
    if (conflict.kind === 'fixed_vs_fixed' || !conflict.movableBlockId) {
      continue
    }
    const targetId = conflict.movableBlockId
    // Re-check if a prior move already resolved this overlap.
    const currentA = virtualBlocks.find((block) => block.id === conflict.blockAId)
    const currentB = virtualBlocks.find((block) => block.id === conflict.blockBId)
    if (!currentA || !currentB) continue
    const remainingOverlap =
      Math.min(currentA.endMinutes, currentB.endMinutes) -
      Math.max(currentA.startMinutes, currentB.startMinutes)
    if (remainingOverlap <= 0) continue

    const targetBlock = virtualBlocks.find((block) => block.id === targetId)
    const otherBlock = targetId === currentA.id ? currentB : currentA
    if (!targetBlock || isBlockFixed(targetBlock)) continue

    const duration = targetBlock.endMinutes - targetBlock.startMinutes
    const excludeIds = new Set([targetBlock.id])
    const openSlotsForMove = computeAvailableSlots(virtualBlocks, settings, {
      excludeBlockIds: excludeIds,
      nowMinutes: clock.nowMinutes,
      minDurationMinutes: Math.min(settings.minSlotMinutes, duration),
    })

    const occupiedIntervals: MinuteInterval[] = virtualBlocks
      .filter((block) => block.id !== targetBlock.id)
      .map((block) => ({
        startMinutes: block.startMinutes,
        endMinutes: block.endMinutes,
      }))

    const candidates = findCandidatePlacements(
      openSlotsForMove,
      duration,
      settings.breakDurationMinutes,
      settings,
      {
        preferredStartMinutes: otherBlock.endMinutes + settings.breakDurationMinutes,
        maxCandidates: 4,
        occupiedIntervals,
      },
    )

    if (candidates.length === 0) {
      continue
    }

    const best = candidates[0]
    const suggestionId = `plan-conflict-${targetBlock.id}-${best.startMinutes}`
    const originalWindowLabel = formatRangeLabel(
      targetBlock.startMinutes,
      targetBlock.endMinutes,
    )
    const proposedWindowLabel = formatRangeLabel(best.startMinutes, best.endMinutes)
    const reason =
      `"${targetBlock.title}" overlaps with "${otherBlock.title}" by ${conflict.overlapMinutes} min. ` +
      `Moving it to ${proposedWindowLabel} clears the conflict while keeping its full ${formatMinutesDuration(duration)} duration.`

    suggestions.push({
      id: suggestionId,
      type: 'resolve_conflict',
      title: `Move "${targetBlock.title}" to clear ${conflict.overlapMinutes}m overlap`,
      reason,
      targetBlockId: targetBlock.id,
      currentWindowLabel: originalWindowLabel,
      proposedStartMinutes: best.startMinutes,
      proposedEndMinutes: best.endMinutes,
      proposedWindowLabel,
      confidenceLabel: best.confidenceLabel,
      status: 'pending',
      alternatives: toAlternatives(candidates, best.startMinutes, 3),
      originalProposedStartMinutes: best.startMinutes,
      originalProposedEndMinutes: best.endMinutes,
      ruleTags: ['Conflict resolution', 'Preserves duration'],
    })

    movedBlockIds.add(targetBlock.id)
    movedMetaByBlockId.set(targetBlock.id, {
      originalStart: targetBlock.startMinutes,
      originalEnd: targetBlock.endMinutes,
      reason,
      suggestionId,
    })

    virtualBlocks = virtualBlocks.map((block) =>
      block.id === targetBlock.id
        ? {
            ...block,
            startMinutes: best.startMinutes,
            endMinutes: best.endMinutes,
          }
        : block,
    )
  }

  // Step B: Place unfinished, unscheduled tasks in deterministic priority order.
  let previousPlannedTaskEnd: number | null = null

  for (const analysis of analyzedTasks) {
    if (analysis.isAlreadyScheduled) {
      continue
    }
    const { task } = analysis
    const duration = Math.max(5, Math.round(task.estimatedMinutes))

    const openSlots = computeAvailableSlots(virtualBlocks, settings, {
      nowMinutes: clock.nowMinutes,
      minDurationMinutes: Math.min(settings.minSlotMinutes, duration),
    })

    const occupiedIntervals: MinuteInterval[] = mergeIntervals(
      virtualBlocks.map((block) => ({
        startMinutes: block.startMinutes,
        endMinutes: block.endMinutes,
      })),
    )

    const candidates = findCandidatePlacements(
      openSlots,
      duration,
      settings.breakDurationMinutes,
      settings,
      {
        maxCandidates: 4,
        occupiedIntervals,
      },
    )

    if (candidates.length === 0) {
      const largestSlot = openSlots.reduce(
        (max, slot) => Math.max(max, slot.durationMinutes),
        0,
      )
      const fallbackAlternatives: PlannerAlternativeSlot[] = openSlots
        .slice()
        .sort((a, b) => b.durationMinutes - a.durationMinutes)
        .slice(0, 2)
        .map((slot) => ({
          startMinutes: slot.startMinutes,
          endMinutes: slot.endMinutes,
          windowLabel: slot.label,
          confidenceLabel: 'Buffer slot',
          reason: `Partial window (${formatMinutesDuration(slot.durationMinutes)}) — split the task or shorten duration to fit.`,
        }))

      const dayFull = largestSlot === 0
      const windowEnded = effectiveStart >= settings.workEndMinutes
      unscheduledTasks.push({
        taskId: task.id,
        title: task.title,
        subject: task.subject,
        priority: task.priority,
        requiredMinutes: duration,
        largestFreeSlotMinutes: largestSlot,
        isOverdue: analysis.isOverdue,
        reason: windowEnded
          ? `Your remaining working window for today has ended (day ends at ${formatRangeLabel(settings.workEndMinutes, settings.workEndMinutes).split(' – ')[0]}). Turn off "Only suggest slots from the current clock time onward" or extend working hours.`
          : dayFull
            ? `No available time slots left within ${formatRangeLabel(effectiveStart, settings.workEndMinutes)}.`
            : `Requires ${formatMinutesDuration(duration)} continuously, but the largest free window is ${formatMinutesDuration(largestSlot)}.`,
        suggestions: fallbackAlternatives,
      })
      continue
    }

    const best = candidates[0]
    const suggestionId = `plan-task-${task.id}-${best.startMinutes}`
    const proposedWindowLabel = formatRangeLabel(best.startMinutes, best.endMinutes)

    // Optionally propose a short break block between consecutive planned task blocks.
    let breakInsertedMinutes = 0
    if (
      settings.autoInsertBreaks &&
      settings.breakDurationMinutes >= 5 &&
      previousPlannedTaskEnd !== null &&
      best.startMinutes - previousPlannedTaskEnd === settings.breakDurationMinutes
    ) {
      const breakStart = previousPlannedTaskEnd
      const breakEnd = best.startMinutes
      const breakId = `plan-break-${breakStart}-${breakEnd}`
      const alreadyHasBreak = addedProposedItems.some(
        (item) => item.category === 'break' && item.startMinutes === breakStart,
      )
      if (!alreadyHasBreak) {
        const breakSuggestionId = `plan-break-${breakStart}-${breakEnd}`
        const breakReason = `Scheduled ${settings.breakDurationMinutes} min buffer between consecutive focus blocks to reduce fatigue.`
        suggestions.push({
          id: breakSuggestionId,
          type: 'add_break',
          title: `Recovery Break (${settings.breakDurationMinutes}m)`,
          reason: breakReason,
          currentWindowLabel: 'Unscheduled',
          proposedStartMinutes: breakStart,
          proposedEndMinutes: breakEnd,
          proposedWindowLabel: formatRangeLabel(breakStart, breakEnd),
          confidenceLabel: 'Buffer slot',
          status: 'pending',
          originalProposedStartMinutes: breakStart,
          originalProposedEndMinutes: breakEnd,
          ruleTags: ['Break buffer', 'Auto-inserted rule'],
        })
        addedProposedItems.push({
          id: breakId,
          title: `Recovery Break (${settings.breakDurationMinutes}m)`,
          startMinutes: breakStart,
          endMinutes: breakEnd,
          category: 'break',
          completed: false,
          isFixed: false,
          changeType: 'added_break',
          explanation: breakReason,
          suggestionId: breakSuggestionId,
        })
        virtualBlocks.push({
          id: breakId,
          title: `Recovery Break (${settings.breakDurationMinutes}m)`,
          startMinutes: breakStart,
          endMinutes: breakEnd,
          category: 'break',
          completed: false,
          isFixed: false,
          isPlannerGenerated: true,
        })
        breakInsertedMinutes = settings.breakDurationMinutes
      }
    }

    const ruleTags = [
      analysis.isOverdue ? 'Overdue first' : `Rank #${analysis.rank}`,
      `${task.priority.charAt(0).toUpperCase() + task.priority.slice(1)} priority`,
      best.confidenceLabel,
    ]
    if (breakInsertedMinutes > 0) {
      ruleTags.push(`+${breakInsertedMinutes}m break before`)
    }

    const reason =
      `Ranked #${analysis.rank} (score ${analysis.score}: ${analysis.explanation}). ` +
      `Placed in ${proposedWindowLabel}. ${best.reason}`

    suggestions.push({
      id: suggestionId,
      type: 'reschedule_task',
      title: `Schedule "${task.title}" (${formatMinutesDuration(duration)})`,
      reason,
      targetTaskId: task.id,
      currentWindowLabel: 'Unscheduled',
      proposedStartMinutes: best.startMinutes,
      proposedEndMinutes: best.endMinutes,
      proposedWindowLabel,
      confidenceLabel: best.confidenceLabel,
      status: 'pending',
      alternatives: toAlternatives(candidates, best.startMinutes, 3),
      originalProposedStartMinutes: best.startMinutes,
      originalProposedEndMinutes: best.endMinutes,
      breakMinutesAfter: settings.autoInsertBreaks ? settings.breakDurationMinutes : 0,
      score: analysis.score,
      ruleTags,
    })

    addedProposedItems.push({
      id: `preview-${suggestionId}`,
      title: task.title,
      subject: task.subject,
      location: 'Proposed focus block',
      startMinutes: best.startMinutes,
      endMinutes: best.endMinutes,
      category: 'study',
      completed: false,
      isFixed: false,
      changeType: 'added_task',
      explanation: reason,
      suggestionId,
      linkedTaskId: task.id,
    })

    virtualBlocks.push({
      id: `virtual-task-${task.id}`,
      title: task.title,
      subject: task.subject,
      location: 'Proposed focus block',
      startMinutes: best.startMinutes,
      endMinutes: best.endMinutes,
      category: 'study',
      completed: false,
      isFixed: false,
      linkedTaskId: task.id,
      isPlannerGenerated: true,
    })

    previousPlannedTaskEnd = best.endMinutes
  }

  // Step C: Build current & proposed timelines for side-by-side preview diff.
  const conflictedIds = new Set<string>()
  for (const conflict of conflicts) {
    conflictedIds.add(conflict.blockAId)
    conflictedIds.add(conflict.blockBId)
  }

  const currentTimeline: PlannedScheduleItem[] = input.schedule
    .filter(isValidBlockBounds)
    .map((block): PlannedScheduleItem => ({
      id: block.id,
      title: block.title,
      subject: block.subject,
      location: block.location,
      startMinutes: block.startMinutes,
      endMinutes: block.endMinutes,
      category: block.category,
      completed: block.completed,
      isFixed: isBlockFixed(block),
      changeType: conflictedIds.has(block.id) ? 'conflict' : 'unchanged',
      explanation: conflictedIds.has(block.id)
        ? 'Currently overlapping with another scheduled block.'
        : isBlockFixed(block)
          ? 'Fixed commitment respected by the planner.'
          : 'Existing flexible schedule block.',
      sourceBlockId: block.id,
      linkedTaskId: block.linkedTaskId,
    }))
    .sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes)

  const proposedTimeline: PlannedScheduleItem[] = [
    ...virtualBlocks
      .filter((block) => !block.id.startsWith('virtual-task-') && !block.id.startsWith('plan-break-'))
      .map((block): PlannedScheduleItem => {
        const moveMeta = movedMetaByBlockId.get(block.id)
        const isStillUnresolvable = conflicts.some(
          (conflict) =>
            conflict.kind === 'fixed_vs_fixed' &&
            (conflict.blockAId === block.id || conflict.blockBId === block.id),
        )
        if (moveMeta) {
          return {
            id: block.id,
            title: block.title,
            subject: block.subject,
            location: block.location,
            startMinutes: block.startMinutes,
            endMinutes: block.endMinutes,
            originalStartMinutes: moveMeta.originalStart,
            originalEndMinutes: moveMeta.originalEnd,
            category: block.category,
            completed: block.completed,
            isFixed: false,
            changeType: 'moved',
            explanation: moveMeta.reason,
            suggestionId: moveMeta.suggestionId,
            sourceBlockId: block.id,
            linkedTaskId: block.linkedTaskId,
          }
        }
        return {
          id: block.id,
          title: block.title,
          subject: block.subject,
          location: block.location,
          startMinutes: block.startMinutes,
          endMinutes: block.endMinutes,
          category: block.category,
          completed: block.completed,
          isFixed: isBlockFixed(block),
          changeType: isStillUnresolvable ? 'conflict' : 'unchanged',
          explanation: isStillUnresolvable
            ? 'Unresolved fixed-vs-fixed overlap — adjust manually.'
            : isBlockFixed(block)
              ? 'Fixed commitment kept untouched.'
              : 'Existing flexible block kept untouched.',
          sourceBlockId: block.id,
          linkedTaskId: block.linkedTaskId,
        }
      }),
    ...addedProposedItems,
  ].sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes)

  // Step D: Validate the proposed timeline deterministically.
  const validation = validateProposedTimeline(proposedTimeline, settings)
  for (const invalid of invalidBlocks) {
    validation.isValid = false
    validation.errors.push(
      `Existing block "${invalid.title}" has invalid start/end times.`,
    )
  }

  // Step E: Compute daily completion & planning summary.
  const completedTasks = input.tasks.filter((task) => task.status === 'completed').length
  const completedBlocks = input.schedule.filter((block) => block.completed).length
  const workingWindowMinutes = Math.max(0, settings.workEndMinutes - effectiveStart)
  const occupiedMinutes = computeOccupiedMinutes(
    input.schedule,
    effectiveStart,
    settings.workEndMinutes,
  )
  const freeMinutes = Math.max(0, workingWindowMinutes - occupiedMinutes)
  const proposedTaskMinutes = addedProposedItems
    .filter((item) => item.changeType === 'added_task')
    .reduce((sum, item) => sum + (item.endMinutes - item.startMinutes), 0)
  const proposedBreakMinutes = addedProposedItems
    .filter((item) => item.changeType === 'added_break')
    .reduce((sum, item) => sum + (item.endMinutes - item.startMinutes), 0)

  const summary: DailyPlanSummary = {
    totalTasks: input.tasks.length,
    completedTasks,
    unfinishedTasks: analyzedTasks.length,
    overdueTasks: analyzedTasks.filter((item) => item.isOverdue).length,
    urgentTasks: analyzedTasks.filter(
      (item) => item.urgencyTier === 'urgent' || item.task.priority === 'urgent',
    ).length,
    totalScheduledBlocks: input.schedule.length,
    completedBlocks,
    scheduledStudyMinutes: getStudyMinutes(input.schedule),
    focusTargetMinutes,
    workingWindowMinutes,
    occupiedMinutes,
    freeMinutes,
    proposedTaskMinutes,
    proposedBreakMinutes,
    conflictCount: conflicts.length,
    unresolvableConflictCount: unresolvableConflictIds.size,
    scheduledSuggestionCount: suggestions.length,
    unscheduledTaskCount: unscheduledTasks.length,
  }

  return {
    settings,
    analyzedTasks,
    availableSlots,
    conflicts,
    suggestions,
    unscheduledTasks,
    currentTimeline,
    proposedTimeline,
    summary,
    validation,
    generatedAtIso,
  }
}

export type ApplySuggestionResult =
  | {
      ok: true
      nextSchedule: ScheduleBlock[]
      logEntry: string
    }
  | {
      ok: false
      error: string
    }

/**
 * Pure, validated application of ONE explicitly approved suggestion onto the live schedule.
 * Blocks invalid or overlapping edits rather than silently corrupting the schedule.
 */
export function applyApprovedSuggestionToSchedule(
  suggestion: PlannerSuggestion,
  schedule: ScheduleBlock[],
  tasks: TaskItem[],
  settings: PlannerSettings,
): ApplySuggestionResult {
  if (suggestion.status !== 'pending') {
    return {
      ok: false,
      error: 'Only pending suggestions can be approved.',
    }
  }

  const validation = validateSuggestionAgainstSchedule(suggestion, schedule, settings)
  if (!validation.isValid) {
    return {
      ok: false,
      error: validation.errors[0] ?? 'Proposed time conflicts with your current schedule.',
    }
  }

  const windowLabel = formatRangeLabel(
    suggestion.proposedStartMinutes,
    suggestion.proposedEndMinutes,
  )

  if (suggestion.type === 'resolve_conflict') {
    if (!suggestion.targetBlockId) {
      return { ok: false, error: 'Missing target schedule block for conflict move.' }
    }
    const targetExists = schedule.some((block) => block.id === suggestion.targetBlockId)
    if (!targetExists) {
      return { ok: false, error: 'The target schedule block no longer exists.' }
    }
    const nextSchedule = schedule
      .map((block) =>
        block.id === suggestion.targetBlockId
          ? {
              ...block,
              startMinutes: suggestion.proposedStartMinutes,
              endMinutes: suggestion.proposedEndMinutes,
            }
          : block,
      )
      .sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes)

    return {
      ok: true,
      nextSchedule,
      logEntry: `Approved: ${suggestion.title} → ${windowLabel}`,
    }
  }

  if (suggestion.type === 'reschedule_task') {
    if (!suggestion.targetTaskId) {
      return { ok: false, error: 'Missing linked task for schedule placement.' }
    }
    const linkedTask = tasks.find((task) => task.id === suggestion.targetTaskId)
    if (!linkedTask) {
      return { ok: false, error: 'The linked task no longer exists.' }
    }
    const alreadyAdded = schedule.some(
      (block) => block.linkedTaskId === linkedTask.id,
    )
    if (alreadyAdded) {
      return {
        ok: false,
        error: `"${linkedTask.title}" already has a scheduled block.`,
      }
    }

    const newBlock: ScheduleBlock = {
      id: `blk-sug-${suggestion.id}`,
      title: linkedTask.title,
      subject: linkedTask.subject,
      location: 'Planned focus block',
      startMinutes: suggestion.proposedStartMinutes,
      endMinutes: suggestion.proposedEndMinutes,
      category: 'study',
      completed: false,
      isFixed: false,
      linkedTaskId: linkedTask.id,
      isPlannerGenerated: true,
    }

    const nextSchedule = [...schedule, newBlock].sort(
      (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes,
    )

    return {
      ok: true,
      nextSchedule,
      logEntry: `Approved: ${suggestion.title} → ${windowLabel}`,
    }
  }

  const breakBlock: ScheduleBlock = {
    id: `blk-sug-${suggestion.id}`,
    title: suggestion.title,
    startMinutes: suggestion.proposedStartMinutes,
    endMinutes: suggestion.proposedEndMinutes,
    category: 'break',
    completed: false,
    isFixed: false,
    isPlannerGenerated: true,
  }

  const nextSchedule = [...schedule, breakBlock].sort(
    (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes,
  )

  return {
    ok: true,
    nextSchedule,
    logEntry: `Approved: ${suggestion.title} → ${windowLabel}`,
  }
}
