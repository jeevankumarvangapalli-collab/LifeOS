import type { ScheduleBlock, ScheduleConflict } from '@shared/types'
import { analyzeScheduleConflicts } from '@/planner'

/**
 * Pure overlap detection across today's schedule blocks.
 * Delegates to the deterministic Smart Planner conflict engine so both
 * Dashboard and Smart Planner report identical conflicts.
 */
export function detectScheduleConflicts(blocks: ScheduleBlock[]): ScheduleConflict[] {
  return analyzeScheduleConflicts(blocks).conflicts
}

export function sortScheduleBlocks(blocks: ScheduleBlock[]): ScheduleBlock[] {
  return [...blocks].sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes)
}

export function getTotalScheduledStudyMinutes(blocks: ScheduleBlock[]): number {
  return blocks
    .filter((block) => block.category === 'study' || block.category === 'lecture' || block.category === 'lab')
    .reduce((sum, block) => sum + Math.max(0, block.endMinutes - block.startMinutes), 0)
}
