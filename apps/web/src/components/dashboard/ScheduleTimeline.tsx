import { AlertTriangle, CalendarDays, MapPin } from 'lucide-react'
import { SCHEDULE_CATEGORY_META } from '@shared/constants'
import { useDashboard } from '@/context/DashboardContext'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { EmptyState, ModuleInlineStatus } from '@/components/ui/StateViews'
import { formatDuration, formatMinutesToTime } from '@/utils/formatters'
import { sortScheduleBlocks } from '@/utils/schedule'

export function ScheduleTimeline() {
  const { snapshot, conflicts, moduleStates, retryModule } = useDashboard()
  const orderedBlocks = sortScheduleBlocks(snapshot.schedule)

  const conflictedBlockIds = new Set<string>()
  for (const conflict of conflicts) {
    conflictedBlockIds.add(conflict.blockAId)
    conflictedBlockIds.add(conflict.blockBId)
  }

  return (
    <Card id="schedule-section">
      <CardHeader
        title="Today’s Schedule"
        subtitle={
          conflicts.length > 0
            ? `${orderedBlocks.length} blocks · ${conflicts.length} conflict needs review`
            : `${orderedBlocks.length} blocks · No time overlaps`
        }
        icon={<CalendarDays size={16} />}
        action={
          conflicts.length > 0 ? (
            <Badge tone="amber">
              <AlertTriangle size={11} aria-hidden="true" />
              Conflict
            </Badge>
          ) : (
            <Badge tone="emerald">Clear</Badge>
          )
        }
      />

      <ModuleInlineStatus
        status={moduleStates.schedule.status}
        error={moduleStates.schedule.error}
        label="schedule"
        hasExistingData={orderedBlocks.length > 0}
        onRetry={() => retryModule('schedule')}
      />

      {orderedBlocks.length === 0 ? (
        moduleStates.schedule.status === 'loading' ? null : (
        <EmptyState
          title="Your day has no scheduled blocks"
          description="Switch to Sample data above to preview a full student day. Full recurring timetable management arrives in Phase 5."
          icon={<CalendarDays size={20} aria-hidden="true" />}
        />
        )
      ) : (
        <div className="timeline-list">
          {orderedBlocks.map((block) => {
            const meta = SCHEDULE_CATEGORY_META[block.category]
            const hasConflict = conflictedBlockIds.has(block.id)
            const duration = block.endMinutes - block.startMinutes

            return (
              <div
                key={block.id}
                className={`timeline-item ${hasConflict ? 'conflict' : ''} ${
                  block.completed ? 'completed' : ''
                }`}
              >
                <div className="timeline-time tabular">
                  <span>{formatMinutesToTime(block.startMinutes)}</span>
                  <span className="timeline-time-end">
                    {formatMinutesToTime(block.endMinutes)}
                  </span>
                </div>

                <div className="timeline-rail" aria-hidden="true">
                  <div
                    className="timeline-bar"
                    style={{ backgroundColor: hasConflict ? '#fbbf24' : meta.color }}
                  />
                </div>

                <div className="timeline-body">
                  <div style={{ minWidth: 0 }}>
                    <div className="timeline-title">{block.title}</div>
                    <div className="timeline-meta tabular">
                      {block.subject ? <span>{block.subject}</span> : null}
                      <span>{formatDuration(duration)}</span>
                      {block.location ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <MapPin size={11} aria-hidden="true" />
                          {block.location}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="timeline-badges">
                    {hasConflict ? <Badge tone="amber">Overlap</Badge> : null}
                    <Badge tone={block.completed ? 'emerald' : 'neutral'}>
                      {block.completed ? 'Done' : meta.label}
                    </Badge>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}
