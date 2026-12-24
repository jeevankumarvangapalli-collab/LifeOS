import { Clock } from 'lucide-react'
import type { PlannerSettings, ScheduleBlock, TimeSlot } from '@shared/types'
import {
  formatMinutesDuration,
  formatMinutesLabel,
  formatRangeLabel,
  isValidBlockBounds,
} from '@/planner'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/StateViews'

interface DaySlotVisualizerProps {
  settings: PlannerSettings
  schedule: ScheduleBlock[]
  availableSlots: TimeSlot[]
}

export function DaySlotVisualizer({
  settings,
  schedule,
  availableSlots,
}: DaySlotVisualizerProps) {
  const windowStart = settings.workStartMinutes
  const windowEnd = settings.workEndMinutes
  const totalWindow = Math.max(1, windowEnd - windowStart)

  const totalFreeMinutes = availableSlots.reduce(
    (sum, slot) => sum + slot.durationMinutes,
    0,
  )

  const clippedBlocks = schedule
    .filter(isValidBlockBounds)
    .map((block) => ({
      ...block,
      drawStart: Math.max(windowStart, block.startMinutes),
      drawEnd: Math.min(windowEnd, block.endMinutes),
    }))
    .filter((block) => block.drawEnd > block.drawStart)

  return (
    <Card>
      <CardHeader
        title="Available Time Slots"
        subtitle={`${availableSlots.length} open window${availableSlots.length === 1 ? '' : 's'} · ${formatMinutesDuration(totalFreeMinutes)} free inside ${formatRangeLabel(windowStart, windowEnd)}`}
        icon={<Clock size={16} />}
        action={
          <Badge tone={totalFreeMinutes > 0 ? 'emerald' : 'rose'}>
            {totalFreeMinutes > 0 ? `${formatMinutesDuration(totalFreeMinutes)} open` : 'Full day'}
          </Badge>
        }
      />

      <div className="slot-bar-wrap" aria-label="Proportional day capacity bar">
        <div className="slot-bar-track">
          {availableSlots.map((slot) => {
            const left = ((slot.startMinutes - windowStart) / totalWindow) * 100
            const width = (slot.durationMinutes / totalWindow) * 100
            return (
              <div
                key={slot.id}
                className="slot-bar-seg free"
                style={{ left: `${left}%`, width: `${Math.max(width, 0.8)}%` }}
                title={`Free: ${slot.label} (${formatMinutesDuration(slot.durationMinutes)})`}
              />
            )
          })}
          {clippedBlocks.map((block) => {
            const left = ((block.drawStart - windowStart) / totalWindow) * 100
            const width = ((block.drawEnd - block.drawStart) / totalWindow) * 100
            return (
              <div
                key={block.id}
                className={`slot-bar-seg occupied ${block.category === 'break' ? 'break-seg' : ''}`}
                style={{ left: `${left}%`, width: `${Math.max(width, 0.8)}%` }}
                title={`${block.title}: ${formatRangeLabel(block.startMinutes, block.endMinutes)}`}
              />
            )
          })}
        </div>
        <div className="slot-bar-ticks tabular">
          <span>{formatMinutesLabel(windowStart)}</span>
          <span>{formatMinutesLabel(Math.round((windowStart + windowEnd) / 2))}</span>
          <span>{formatMinutesLabel(windowEnd)}</span>
        </div>
        <div className="slot-legend">
          <span>
            <i className="slot-legend-swatch occupied" /> Scheduled blocks
          </span>
          <span>
            <i className="slot-legend-swatch break-seg" /> Breaks
          </span>
          <span>
            <i className="slot-legend-swatch free" /> Open slots
          </span>
        </div>
      </div>

      {availableSlots.length === 0 ? (
        <EmptyState
          title="No available slots left today"
          description="Your configured working hours are completely booked. Expand working hours or remove/shorten flexible blocks."
          icon={<Clock size={20} aria-hidden="true" />}
        />
      ) : (
        <div className="free-slots-grid">
          {availableSlots.map((slot) => (
            <div key={slot.id} className="free-slot-pill">
              <span className="free-slot-range tabular">{slot.label}</span>
              <span className="free-slot-dur tabular">
                {formatMinutesDuration(slot.durationMinutes)}
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
