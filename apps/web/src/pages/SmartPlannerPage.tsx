import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ListOrdered,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import type { TaskPriority } from '@shared/types'
import { PRIORITY_META } from '@shared/constants'
import { useDashboard } from '@/context/DashboardContext'
import { formatMinutesDuration } from '@/planner'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge, type BadgeTone } from '@/components/ui/Badge'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { DashboardSkeleton, EmptyState, ErrorState } from '@/components/ui/StateViews'
import { clampPercent } from '@/utils/formatters'
import { PlannerSettingsCard } from '@/components/planner/PlannerSettingsCard'
import { DaySlotVisualizer } from '@/components/planner/DaySlotVisualizer'
import { SchedulePreviewPanel } from '@/components/planner/SchedulePreviewPanel'
import { SuggestionCard } from '@/components/planner/SuggestionCard'

function priorityTone(priority: TaskPriority): BadgeTone {
  switch (priority) {
    case 'urgent':
      return 'rose'
    case 'high':
      return 'amber'
    case 'medium':
      return 'primary'
    default:
      return 'neutral'
  }
}

export function SmartPlannerPage() {
  const {
    status,
    isLiveDb,
    isSyncing,
    snapshot,
    currentPlan,
    plannerSettings,
    plannerNotice,
    loadError,
    storageError,
    retryLoad,
    dismissPlannerNotice,
    dismissStorageError,
    updatePlannerSettings,
    regeneratePlan,
    acceptSuggestion,
    rejectSuggestion,
    restoreSuggestion,
    modifySuggestion,
    addScheduleBlock,
    deleteScheduleBlock,
    toggleBlockFixed,
    toggleTaskCompletion,
  } = useDashboard()

  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null)
  const [showDismissed, setShowDismissed] = useState(false)

  if (status === 'loading' || status === 'idle') {
    return <DashboardSkeleton />
  }

  if (status === 'error' && loadError) {
    return (
      <div className="dashboard-stack">
        <ErrorState
          title="Could not load Smart Planner data"
          description={loadError}
          onRetry={retryLoad}
          retryLabel="Retry loading"
        />
      </div>
    )
  }

  const pendingSuggestions = snapshot.suggestions.filter(
    (item) => item.status === 'pending',
  )
  const dismissedSuggestions = snapshot.suggestions.filter(
    (item) => item.status === 'dismissed',
  )

  const { summary } = currentPlan
  const completionPct =
    summary.totalTasks > 0
      ? clampPercent((summary.completedTasks / summary.totalTasks) * 100)
      : 0

  const blockCompletionPct =
    summary.totalScheduledBlocks > 0
      ? clampPercent((summary.completedBlocks / summary.totalScheduledBlocks) * 100)
      : 0

  const focusPct =
    summary.focusTargetMinutes > 0
      ? clampPercent((summary.scheduledStudyMinutes / summary.focusTargetMinutes) * 100)
      : 0

  const capacityPct =
    summary.workingWindowMinutes > 0
      ? clampPercent((summary.occupiedMinutes / summary.workingWindowMinutes) * 100)
      : 0

  const totalAlerts =
    currentPlan.conflicts.length + currentPlan.unscheduledTasks.length

  const hasFreshDrift = currentPlan.suggestions.some(
    (fresh) => !snapshot.suggestions.some((live) => live.id === fresh.id),
  )

  return (
    <div className="dashboard-stack">
      {storageError ? (
        <div className="info-banner error" role="alert">
          <span>{storageError}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={dismissStorageError}
            aria-label="Dismiss storage error"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {plannerNotice ? (
        <div className="info-banner planner-notice-banner" role="status">
          <span>{plannerNotice}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={dismissPlannerNotice}
            aria-label="Dismiss planner notice"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* 1. Today's Planning Overview */}
      <Card accent className="hero-card">
        <div className="hero-copy">
          <div className="hero-eyebrow">
            <Badge tone="primary">Deterministic Rule-Based Engine</Badge>
            <Badge tone={isLiveDb ? 'emerald' : 'amber'}>
              {isLiveDb
                ? isSyncing
                  ? 'Syncing Supabase DB…'
                  : 'Connected · Supabase DB'
                : 'Local Preview · No AI/LLM'}
            </Badge>
          </div>
          <h1 className="hero-title">Smart Planner</h1>
          <p className="hero-subtitle">
            Analyzes unfinished tasks, deadlines, fixed classes, and open gaps using transparent
            scheduling rules. Every schedule change is previewed first and requires your explicit
            approval.
          </p>
          <div className="hero-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={regeneratePlan}
            >
              <RefreshCw size={14} aria-hidden="true" />
              Regenerate plan
            </button>
            <a href="#approval-queue" className="btn btn-secondary btn-sm">
              <Sparkles size={14} aria-hidden="true" />
              Review proposals ({pendingSuggestions.length})
            </a>
            <Link to="/" className="btn btn-ghost btn-sm">
              Back to Dashboard
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="hero-score-wrap">
          <ProgressRing
            value={completionPct}
            size={104}
            strokeWidth={9}
            label={`Daily task completion ${completionPct} percent`}
            sublabel="Tasks done"
          />
          <div className="hero-score-meta">
            <div className="hero-score-title">Daily Completion Summary</div>
            <p className="hero-score-detail tabular">
              {summary.completedTasks}/{summary.totalTasks} tasks done ·{' '}
              {summary.completedBlocks}/{summary.totalScheduledBlocks} blocks done ·{' '}
              {formatMinutesDuration(summary.freeMinutes)} open buffer
            </p>
          </div>
        </div>
      </Card>

      {/* KPI Planning Metrics */}
      <div className="kpi-grid" role="region" aria-label="Smart planner summary metrics">
        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Unfinished Tasks</span>
            <Badge tone={summary.overdueTasks > 0 ? 'rose' : 'primary'}>
              {summary.overdueTasks > 0
                ? `${summary.overdueTasks} overdue`
                : `${summary.urgentTasks} urgent`}
            </Badge>
          </div>
          <div className="kpi-value tabular">{summary.unfinishedTasks}</div>
          <div className="kpi-meta tabular">
            {summary.completedTasks} completed of {summary.totalTasks} total
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Available Free Time</span>
            <Clock size={16} style={{ color: '#6ee7b7' }} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular">
            {formatMinutesDuration(summary.freeMinutes)}
          </div>
          <div className="progress-track" aria-hidden="true">
            <div
              className="progress-fill"
              style={{
                width: `${capacityPct}%`,
                backgroundColor: capacityPct >= 90 ? '#fb7185' : '#38bdf8',
              }}
            />
          </div>
          <div className="kpi-meta tabular">
            {capacityPct}% of working day occupied
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Conflict &amp; Fit Alerts</span>
            <AlertTriangle
              size={16}
              style={{ color: totalAlerts > 0 ? '#fbbf24' : '#6ee7b7' }}
              aria-hidden="true"
            />
          </div>
          <div className="kpi-value tabular">{totalAlerts}</div>
          <div className="kpi-meta tabular">
            {currentPlan.conflicts.length} overlap
            {currentPlan.conflicts.length === 1 ? '' : 's'} ·{' '}
            {currentPlan.unscheduledTasks.length} unfit task
            {currentPlan.unscheduledTasks.length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Study Focus Load</span>
            <CheckCircle2 size={16} style={{ color: '#97a4ff' }} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular">
            {formatMinutesDuration(summary.scheduledStudyMinutes)}
          </div>
          <div className="progress-track" aria-hidden="true">
            <div
              className="progress-fill"
              style={{
                width: `${Math.min(100, focusPct)}%`,
                backgroundColor: '#7c8cff',
              }}
            />
          </div>
          <div className="kpi-meta tabular">
            Target {formatMinutesDuration(summary.focusTargetMinutes)} ·{' '}
            {blockCompletionPct}% blocks done
          </div>
        </div>
      </div>

      {/* Working Hours & Break Configuration */}
      <PlannerSettingsCard settings={plannerSettings} onSave={updatePlannerSettings} />

      {/* Explicit drift hint when user edited tasks/schedule after last Regenerate */}
      {hasFreshDrift ? (
        <div className="planner-rule-note" role="status">
          <RefreshCw size={14} style={{ flexShrink: 0 }} aria-hidden="true" />
          <span style={{ flex: 1 }}>
            Your tasks, schedule, or rules have changed since the approval queue was last generated.
            Click <strong>Regenerate plan</strong> to refresh proposals without altering your schedule.
          </span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={regeneratePlan}
          >
            Refresh proposals
          </button>
        </div>
      ) : null}

      {/* Conflict Alerts & Alternative Suggestions for Unfit Tasks */}
      {currentPlan.conflicts.length > 0 || currentPlan.unscheduledTasks.length > 0 ? (
        <div className="double-bento">
          <Card>
            <CardHeader
              title="Conflict Alerts"
              subtitle="Detected schedule overlaps"
              icon={<AlertTriangle size={16} />}
              action={
                <Badge tone={currentPlan.conflicts.length > 0 ? 'amber' : 'emerald'}>
                  {currentPlan.conflicts.length > 0
                    ? `${currentPlan.conflicts.length} active`
                    : 'Clear'}
                </Badge>
              }
            />
            {currentPlan.conflicts.length === 0 ? (
              <EmptyState
                title="No overlapping events"
                description="All current schedule blocks sit in clean non-overlapping windows."
                icon={<CheckCircle2 size={20} aria-hidden="true" />}
              />
            ) : (
              <div className="item-list">
                {currentPlan.conflicts.map((conflict) => (
                  <div key={conflict.id} className="alert-item-card">
                    <div className="alert-item-head">
                      <strong>{conflict.description}</strong>
                      <Badge
                        tone={conflict.kind === 'fixed_vs_fixed' ? 'rose' : 'amber'}
                      >
                        {conflict.kind === 'fixed_vs_fixed'
                          ? 'Manual fix needed'
                          : `${conflict.overlapMinutes}m overlap`}
                      </Badge>
                    </div>
                    {conflict.resolutionNote ? (
                      <p className="alert-item-desc">{conflict.resolutionNote}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Insufficient Time & Unfit Tasks"
              subtitle="Tasks that cannot fit in remaining free slots"
              icon={<Clock size={16} />}
              action={
                <Badge tone={currentPlan.unscheduledTasks.length > 0 ? 'rose' : 'emerald'}>
                  {currentPlan.unscheduledTasks.length > 0
                    ? `${currentPlan.unscheduledTasks.length} unfit`
                    : 'All fit'}
                </Badge>
              }
            />
            {currentPlan.unscheduledTasks.length === 0 ? (
              <EmptyState
                title="Every unscheduled task fits"
                description="Enough open time exists within your configured working hours to fit your unfinished tasks."
                icon={<CheckCircle2 size={20} aria-hidden="true" />}
              />
            ) : (
              <div className="item-list">
                {currentPlan.unscheduledTasks.map((notice) => (
                  <div key={notice.taskId} className="alert-item-card unfit">
                    <div className="alert-item-head">
                      <strong>{notice.title}</strong>
                      <Badge tone={notice.isOverdue ? 'rose' : priorityTone(notice.priority)}>
                        Needs {formatMinutesDuration(notice.requiredMinutes)}
                      </Badge>
                    </div>
                    <p className="alert-item-desc">{notice.reason}</p>
                    {notice.suggestions.length > 0 ? (
                      <div className="alternatives-box" style={{ marginTop: 6 }}>
                        <div className="alternatives-label">Nearest partial windows</div>
                        <div className="alternatives-chips">
                          {notice.suggestions.map((alt) => (
                            <span
                              key={`${notice.taskId}-${alt.startMinutes}`}
                              className="alt-slot-chip static tabular"
                              title={alt.reason}
                            >
                              {alt.windowLabel}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {/* Main Split: Schedule Preview & Open Slots | Approval Queue & Task Analysis */}
      <div className="main-bento">
        <div className="bento-col">
          <SchedulePreviewPanel
            schedule={snapshot.schedule}
            tasks={snapshot.tasks}
            conflicts={currentPlan.conflicts}
            pendingSuggestions={pendingSuggestions}
            settings={plannerSettings}
            onAddBlock={addScheduleBlock}
            onDeleteBlock={deleteScheduleBlock}
            onToggleBlockFixed={toggleBlockFixed}
          />

          <DaySlotVisualizer
            settings={plannerSettings}
            schedule={snapshot.schedule}
            availableSlots={currentPlan.availableSlots}
          />

          {/* Priority Tasks (Deterministic Task Analysis) */}
          <Card id="priority-analysis">
            <CardHeader
              title="Priority Tasks & Recommended Order"
              subtitle="Ranked by priority, overdue status, deadline proximity, and duration"
              icon={<ListOrdered size={16} />}
              action={
                <Badge tone="neutral">
                  {currentPlan.analyzedTasks.length} unfinished
                </Badge>
              }
            />
            {currentPlan.analyzedTasks.length === 0 ? (
              <EmptyState
                title={
                  snapshot.tasks.length === 0
                    ? 'No tasks to analyze yet'
                    : 'All tasks are completed'
                }
                description={
                  snapshot.tasks.length === 0
                    ? 'Add tasks from the Dashboard to see priority ranking and recommended scheduling.'
                    : 'Great work — nothing unfinished remains in your queue.'
                }
                icon={<CheckCircle2 size={20} aria-hidden="true" />}
              />
            ) : (
              <div className="task-list">
                {currentPlan.analyzedTasks.map((entry) => {
                  const isExpanded = expandedTaskId === entry.task.id
                  return (
                    <div
                      key={entry.task.id}
                      className={`analysis-row ${entry.isOverdue ? 'overdue' : ''}`}
                    >
                      <div className="analysis-row-top">
                        <span className="rank-badge tabular">#{entry.rank}</span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="task-title">{entry.task.title}</div>
                          <div className="task-meta-row tabular">
                            <span>{entry.task.subject}</span>
                            <span>·</span>
                            <span>{entry.deadlineStatus}</span>
                            <span>·</span>
                            <span>{formatMinutesDuration(entry.task.estimatedMinutes)}</span>
                            <span>·</span>
                            <span style={{ color: '#b7c0ff' }}>Score {entry.score}</span>
                          </div>
                        </div>
                        <div className="task-row-right">
                          {entry.isOverdue ? (
                            <Badge tone="rose">Overdue</Badge>
                          ) : (
                            <Badge tone={priorityTone(entry.task.priority)}>
                              {PRIORITY_META[entry.task.priority].label}
                            </Badge>
                          )}
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() =>
                              setExpandedTaskId(isExpanded ? null : entry.task.id)
                            }
                            aria-expanded={isExpanded}
                            aria-label={`Toggle ranking details for "${entry.task.title}"`}
                          >
                            {isExpanded ? (
                              <ChevronUp size={15} aria-hidden="true" />
                            ) : (
                              <ChevronDown size={15} aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>

                      {entry.isAlreadyScheduled ? (
                        <div className="analysis-linked-note">
                          Covered by existing block: “{entry.linkedBlockTitle}”
                        </div>
                      ) : null}

                      {isExpanded ? (
                        <div className="analysis-breakdown">
                          <div className="alternatives-label">Rule score breakdown</div>
                          <ul className="breakdown-list">
                            {entry.scoreBreakdown.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                          <div style={{ marginTop: 8 }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => toggleTaskCompletion(entry.task.id)}
                            >
                              Mark completed
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </div>

        {/* Right column: Approval Queue & Log */}
        <div className="bento-col">
          <Card accent id="approval-queue">
            <CardHeader
              title="Approval Queue"
              subtitle="Accept, modify, or reject every proposal before changes apply"
              icon={<Sparkles size={16} />}
              action={
                <Badge tone={pendingSuggestions.length > 0 ? 'primary' : 'emerald'}>
                  {pendingSuggestions.length > 0
                    ? `${pendingSuggestions.length} pending`
                    : 'Up to date'}
                </Badge>
              }
            />

            <div className="planner-rule-note">
              <ShieldCheck size={15} style={{ flexShrink: 0 }} aria-hidden="true" />
              <span>
                Strict approval gate: regenerating or editing a proposal never changes your saved
                schedule until you click <strong>Accept</strong>.
              </span>
            </div>

            {pendingSuggestions.length === 0 ? (
              <EmptyState
                title="No pending proposals"
                description={
                  currentPlan.suggestions.length > 0
                    ? 'Click “Regenerate plan” to load freshly computed suggestions for your current tasks and overlaps.'
                    : currentPlan.unscheduledTasks.length > 0
                      ? 'See “Insufficient Time & Unfit Tasks” above for tasks that did not fit today.'
                      : 'Your schedule has no unresolved movable overlaps or unscheduled tasks.'
                }
                icon={<CheckCircle2 size={20} aria-hidden="true" />}
                action={
                  currentPlan.suggestions.length > 0 ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={regeneratePlan}
                    >
                      <RefreshCw size={13} aria-hidden="true" />
                      Regenerate plan
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <div>
                {pendingSuggestions.map((suggestion) => {
                  const matchingFresh = currentPlan.suggestions.find(
                    (fresh) =>
                      (suggestion.targetTaskId &&
                        fresh.targetTaskId === suggestion.targetTaskId) ||
                      (suggestion.targetBlockId &&
                        fresh.targetBlockId === suggestion.targetBlockId),
                  )
                  return (
                    <SuggestionCard
                      key={suggestion.id}
                      suggestion={suggestion}
                      schedule={snapshot.schedule}
                      settings={plannerSettings}
                      fallbackAlternatives={matchingFresh?.alternatives}
                      onAccept={acceptSuggestion}
                      onReject={rejectSuggestion}
                      onModify={modifySuggestion}
                    />
                  )
                })}
              </div>
            )}

            {dismissedSuggestions.length > 0 ? (
              <div className="approved-log">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ alignSelf: 'flex-start', paddingLeft: 0 }}
                  onClick={() => setShowDismissed((prev) => !prev)}
                  aria-expanded={showDismissed}
                >
                  {showDismissed ? 'Hide' : 'Show'} rejected proposals (
                  {dismissedSuggestions.length})
                </button>
                {showDismissed ? (
                  <div style={{ marginTop: 6 }}>
                    {dismissedSuggestions.map((suggestion) => (
                      <SuggestionCard
                        key={suggestion.id}
                        suggestion={suggestion}
                        schedule={snapshot.schedule}
                        settings={plannerSettings}
                        onAccept={acceptSuggestion}
                        onReject={rejectSuggestion}
                        onModify={modifySuggestion}
                        onRestore={restoreSuggestion}
                        compact
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {snapshot.approvedLog.length > 0 ? (
              <div className="approved-log" aria-live="polite">
                <div className="nav-section-label" style={{ padding: 0 }}>
                  Approval history
                </div>
                {snapshot.approvedLog.map((entry, idx) => (
                  <div key={`${idx}-${entry}`} className="approved-log-item">
                    <CheckCircle2 size={13} style={{ flexShrink: 0 }} aria-hidden="true" />
                    <span>{entry}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader
              title="Daily Plan Summary"
              subtitle="Live calculation from local tasks and schedule"
            />
            <div className="config-table">
              <div className="config-row">
                <span className="config-key">Working window</span>
                <span className="config-val tabular">
                  {formatMinutesDuration(summary.workingWindowMinutes)}
                </span>
              </div>
              <div className="config-row">
                <span className="config-key">Currently occupied</span>
                <span className="config-val tabular">
                  {formatMinutesDuration(summary.occupiedMinutes)}
                </span>
              </div>
              <div className="config-row">
                <span className="config-key">Proposed task time</span>
                <span className="config-val tabular">
                  {formatMinutesDuration(summary.proposedTaskMinutes)}
                </span>
              </div>
              <div className="config-row">
                <span className="config-key">Proposed break buffers</span>
                <span className="config-val tabular">
                  {formatMinutesDuration(summary.proposedBreakMinutes)}
                </span>
              </div>
              <div className="config-row">
                <span className="config-key">Proposed schedule validation</span>
                <Badge tone={currentPlan.validation.isValid ? 'emerald' : 'rose'}>
                  {currentPlan.validation.isValid ? 'Valid' : 'Issues found'}
                </Badge>
              </div>
            </div>
            {currentPlan.validation.warnings.length > 0 ? (
              <div className="info-banner" style={{ marginTop: 12 }} role="status">
                <span>{currentPlan.validation.warnings[0]}</span>
              </div>
            ) : null}
          </Card>
        </div>
      </div>
    </div>
  )
}
