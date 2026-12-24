import type {
  ConflictKind,
  ScheduleBlock,
  ScheduleConflict,
} from '../../../../shared/types/models.ts'
import { isBlockFixed, isValidBlockBounds } from './timeSlots.ts'

export interface ConflictAnalysis {
  conflicts: ScheduleConflict[]
  invalidBlocks: ScheduleBlock[]
}

function classifyConflict(
  a: ScheduleBlock,
  b: ScheduleBlock,
): {
  kind: ConflictKind
  fixedBlockId?: string
  movableBlockId?: string
  resolutionNote: string
} {
  const aFixed = isBlockFixed(a)
  const bFixed = isBlockFixed(b)

  if (aFixed && bFixed) {
    return {
      kind: 'fixed_vs_fixed',
      fixedBlockId: a.id,
      resolutionNote:
        'Both entries are fixed commitments (classes, labs, breaks, or appointments). Adjust one manually.',
    }
  }
  if (aFixed && !bFixed) {
    return {
      kind: 'fixed_vs_movable',
      fixedBlockId: a.id,
      movableBlockId: b.id,
      resolutionNote: `"${a.title}" is fixed; move "${b.title}" to an open slot.`,
    }
  }
  if (!aFixed && bFixed) {
    return {
      kind: 'fixed_vs_movable',
      fixedBlockId: b.id,
      movableBlockId: a.id,
      resolutionNote: `"${b.title}" is fixed; move "${a.title}" to an open slot.`,
    }
  }

  // Both are movable: prefer moving the block that starts later (or shorter if same start).
  const aDur = a.endMinutes - a.startMinutes
  const bDur = b.endMinutes - b.startMinutes
  const movable =
    b.startMinutes > a.startMinutes
      ? b
      : a.startMinutes > b.startMinutes
        ? a
        : bDur <= aDur
          ? b
          : a
  const anchor = movable.id === a.id ? b : a
  return {
    kind: 'movable_vs_movable',
    movableBlockId: movable.id,
    resolutionNote: `Both blocks are flexible; moving "${movable.title}" keeps "${anchor.title}" intact.`,
  }
}

export function analyzeScheduleConflicts(blocks: ScheduleBlock[]): ConflictAnalysis {
  const validBlocks: ScheduleBlock[] = []
  const invalidBlocks: ScheduleBlock[] = []

  for (const block of blocks) {
    if (isValidBlockBounds(block)) {
      validBlocks.push(block)
    } else {
      invalidBlocks.push(block)
    }
  }

  const sorted = [...validBlocks].sort(
    (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes,
  )
  const conflicts: ScheduleConflict[] = []

  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i]
      const b = sorted[j]
      if (b.startMinutes >= a.endMinutes) {
        break
      }
      const overlapMinutes =
        Math.min(a.endMinutes, b.endMinutes) - Math.max(a.startMinutes, b.startMinutes)
      if (overlapMinutes > 0) {
        const classification = classifyConflict(a, b)
        conflicts.push({
          id: `conflict-${a.id}-${b.id}`,
          blockAId: a.id,
          blockBId: b.id,
          overlapMinutes,
          description: `"${a.title}" overlaps with "${b.title}" by ${overlapMinutes} min.`,
          kind: classification.kind,
          fixedBlockId: classification.fixedBlockId,
          movableBlockId: classification.movableBlockId,
          resolutionNote: classification.resolutionNote,
        })
      }
    }
  }

  return { conflicts, invalidBlocks }
}
