import type {
  PlannerSettings,
  ScheduleBlock,
  TimeSlot,
} from '../../../../shared/types/models.ts'
import { formatRangeLabel } from './defaults.ts'

export interface MinuteInterval {
  startMinutes: number
  endMinutes: number
}

/**
 * Determines whether a block represents a fixed commitment that should not be
 * moved automatically (college classes, labs, scheduled breaks, or explicit appointments).
 */
export function isBlockFixed(block: ScheduleBlock): boolean {
  if (typeof block.isFixed === 'boolean') {
    return block.isFixed
  }
  return (
    block.category === 'lecture' ||
    block.category === 'lab' ||
    block.category === 'break' ||
    block.category === 'fitness' ||
    block.category === 'personal'
  )
}

export function isValidBlockBounds(block: ScheduleBlock): boolean {
  return (
    Number.isFinite(block.startMinutes) &&
    Number.isFinite(block.endMinutes) &&
    block.startMinutes >= 0 &&
    block.endMinutes <= 1440 &&
    block.endMinutes > block.startMinutes
  )
}

export function mergeIntervals(intervals: MinuteInterval[]): MinuteInterval[] {
  const clean = intervals
    .filter((interval) => interval.endMinutes > interval.startMinutes)
    .sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes)

  if (clean.length === 0) return []

  const merged: MinuteInterval[] = [{ ...clean[0] }]
  for (let i = 1; i < clean.length; i++) {
    const current = clean[i]
    const last = merged[merged.length - 1]
    if (current.startMinutes <= last.endMinutes) {
      last.endMinutes = Math.max(last.endMinutes, current.endMinutes)
    } else {
      merged.push({ ...current })
    }
  }
  return merged
}

export function getEffectiveWorkStart(
  settings: PlannerSettings,
  nowMinutes?: number,
): number {
  if (!settings.respectPastTime || nowMinutes === undefined) {
    return settings.workStartMinutes
  }
  // Round up to the next 5-minute increment so suggested times stay tidy.
  const roundedNow = Math.ceil(nowMinutes / 5) * 5
  return Math.max(settings.workStartMinutes, Math.min(settings.workEndMinutes, roundedNow))
}

export function computeOccupiedMinutes(
  blocks: ScheduleBlock[],
  windowStart: number,
  windowEnd: number,
): number {
  const clipped = blocks
    .filter(isValidBlockBounds)
    .map((block) => ({
      startMinutes: Math.max(windowStart, block.startMinutes),
      endMinutes: Math.min(windowEnd, block.endMinutes),
    }))
    .filter((item) => item.endMinutes > item.startMinutes)

  return mergeIntervals(clipped).reduce(
    (sum, interval) => sum + (interval.endMinutes - interval.startMinutes),
    0,
  )
}

export function computeAvailableSlots(
  blocks: ScheduleBlock[],
  settings: PlannerSettings,
  options?: {
    excludeBlockIds?: Set<string>
    nowMinutes?: number
    minDurationMinutes?: number
  },
): TimeSlot[] {
  const windowStart = getEffectiveWorkStart(settings, options?.nowMinutes)
  const windowEnd = settings.workEndMinutes
  if (windowEnd <= windowStart) return []

  const minDuration = options?.minDurationMinutes ?? settings.minSlotMinutes
  const excluded = options?.excludeBlockIds

  const clipped: MinuteInterval[] = blocks
    .filter((block) => {
      if (!isValidBlockBounds(block)) return false
      if (excluded && excluded.has(block.id)) return false
      return true
    })
    .map((block) => ({
      startMinutes: Math.max(windowStart, block.startMinutes),
      endMinutes: Math.min(windowEnd, block.endMinutes),
    }))
    .filter((item) => item.endMinutes > item.startMinutes)

  const merged = mergeIntervals(clipped)
  const slots: TimeSlot[] = []
  let cursor = windowStart

  for (const interval of merged) {
    if (interval.startMinutes - cursor >= minDuration) {
      slots.push({
        id: `slot-${cursor}-${interval.startMinutes}`,
        startMinutes: cursor,
        endMinutes: interval.startMinutes,
        durationMinutes: interval.startMinutes - cursor,
        label: formatRangeLabel(cursor, interval.startMinutes),
      })
    }
    cursor = Math.max(cursor, interval.endMinutes)
  }

  if (windowEnd - cursor >= minDuration) {
    slots.push({
      id: `slot-${cursor}-${windowEnd}`,
      startMinutes: cursor,
      endMinutes: windowEnd,
      durationMinutes: windowEnd - cursor,
      label: formatRangeLabel(cursor, windowEnd),
    })
  }

  return slots
}

export interface CandidatePlacement {
  startMinutes: number
  endMinutes: number
  slot: TimeSlot
  hasBufferBefore: boolean
  hasBufferAfter: boolean
  confidenceLabel: 'High fit' | 'Balanced' | 'Buffer slot'
  penalty: number
  reason: string
}

/**
 * Finds deterministic candidate windows for placing a task or moved block
 * inside available slots while trying to respect break buffers between blocks.
 */
export function findCandidatePlacements(
  slots: TimeSlot[],
  durationMinutes: number,
  breakBufferMinutes: number,
  settings: PlannerSettings,
  options?: {
    preferredStartMinutes?: number
    maxCandidates?: number
    occupiedIntervals?: MinuteInterval[]
  },
): CandidatePlacement[] {
  const safeDuration = Math.max(5, Math.round(durationMinutes))
  const safeBreak = Math.max(0, Math.round(breakBufferMinutes))
  const maxCandidates = options?.maxCandidates ?? 4
  const occupied = options?.occupiedIntervals ?? []

  const touchesOccupiedStart = (minute: number) =>
    occupied.some((interval) => interval.endMinutes === minute)
  const touchesOccupiedEnd = (minute: number) =>
    occupied.some((interval) => interval.startMinutes === minute)

  const candidates: CandidatePlacement[] = []
  const seenStarts = new Set<number>()

  for (const slot of slots) {
    if (slot.durationMinutes < safeDuration) continue

    const needsLeadBreak = safeBreak > 0 && touchesOccupiedStart(slot.startMinutes)
    const needsTrailBreak = safeBreak > 0 && touchesOccupiedEnd(slot.endMinutes)
    const bufferedStart = needsLeadBreak
      ? slot.startMinutes + safeBreak
      : slot.startMinutes
    const bufferedEndMax = needsTrailBreak
      ? slot.endMinutes - safeBreak
      : slot.endMinutes

    let start: number
    let hasBufferBefore: boolean
    let hasBufferAfter: boolean
    let confidenceLabel: CandidatePlacement['confidenceLabel']
    let penalty: number
    let reason: string

    if (bufferedEndMax - bufferedStart >= safeDuration) {
      start = bufferedStart
      hasBufferBefore = true
      hasBufferAfter = true
      const slack = bufferedEndMax - bufferedStart - safeDuration
      confidenceLabel = slack <= 30 ? 'High fit' : 'Balanced'
      penalty = 0
      reason = needsLeadBreak
        ? `Open window with a ${safeBreak}m recovery buffer before starting.`
        : `Clean open window inside working hours with breathing room.`
    } else if (slot.endMinutes - bufferedStart >= safeDuration) {
      start = bufferedStart
      hasBufferBefore = true
      hasBufferAfter = false
      confidenceLabel = 'Balanced'
      penalty = 15
      reason = `Fits with a ${safeBreak}m lead buffer, ending right before the next block.`
    } else {
      start = slot.startMinutes
      hasBufferBefore = !needsLeadBreak
      hasBufferAfter = !needsTrailBreak
      confidenceLabel = 'Buffer slot'
      penalty = 35
      reason = `Tight fit that uses available time directly without extra break buffer.`
    }

    const end = start + safeDuration
    if (end > settings.workEndMinutes || seenStarts.has(start)) continue
    seenStarts.add(start)

    const preferencePenalty =
      options?.preferredStartMinutes !== undefined
        ? Math.abs(start - options.preferredStartMinutes) / 15
        : 0

    candidates.push({
      startMinutes: start,
      endMinutes: end,
      slot,
      hasBufferBefore,
      hasBufferAfter,
      confidenceLabel,
      penalty: penalty + preferencePenalty,
      reason,
    })

    // Also offer a later option inside a long slot for alternative selection.
    const laterStart = start + Math.max(30, safeDuration + safeBreak)
    if (
      slot.endMinutes - (needsTrailBreak ? safeBreak : 0) - laterStart >= safeDuration &&
      laterStart + safeDuration <= settings.workEndMinutes &&
      !seenStarts.has(laterStart)
    ) {
      seenStarts.add(laterStart)
      candidates.push({
        startMinutes: laterStart,
        endMinutes: laterStart + safeDuration,
        slot,
        hasBufferBefore: true,
        hasBufferAfter: true,
        confidenceLabel: 'Balanced',
        penalty: 12 + (
          options?.preferredStartMinutes !== undefined
            ? Math.abs(laterStart - options.preferredStartMinutes) / 15
            : 0
        ),
        reason: 'Later opening inside the same free window.',
      })
    }
  }

  candidates.sort((a, b) => a.penalty - b.penalty || a.startMinutes - b.startMinutes)
  return candidates.slice(0, maxCandidates)
}
