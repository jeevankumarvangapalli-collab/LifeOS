import { RotateCcw, Sparkles, X } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useDashboard } from '@/context/DashboardContext'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { WeeklyFocusChart } from '@/components/ui/WeeklyFocusChart'
import { DashboardSkeleton, ErrorState } from '@/components/ui/StateViews'
import { KpiGrid } from '@/components/dashboard/KpiGrid'
import { ScheduleTimeline } from '@/components/dashboard/ScheduleTimeline'
import { TaskQueue } from '@/components/dashboard/TaskQueue'
import { SmartPlannerPanel } from '@/components/dashboard/SmartPlannerPanel'
import { HabitsPanel } from '@/components/dashboard/HabitsPanel'
import { GoalsPanel } from '@/components/dashboard/GoalsPanel'
import { ExpensesSnapshot } from '@/components/dashboard/ExpensesSnapshot'
import { SubjectsAndReminders } from '@/components/dashboard/SubjectsAndReminders'
import { clampPercent, formatHeaderDate, getGreeting } from '@/utils/formatters'

export function DashboardPage() {
  const {
    profile,
    profileError,
    dismissProfileError,
    refreshProfile,
    isEnsuringProfile,
  } = useAuth()
  const {
    status,
    dataMode,
    isLiveDb,
    isSyncing,
    snapshot,
    conflicts,
    loadError,
    storageError,
    dismissStorageError,
    retryLoad,
    resetSampleData,
    switchDataMode,
  } = useDashboard()

  if (status === 'loading' || status === 'idle') {
    return <DashboardSkeleton />
  }

  if (status === 'error' && loadError) {
    return (
      <div className="dashboard-stack">
        <ErrorState
          title="Could not load your Life OS data"
          description={loadError}
          onRetry={retryLoad}
          retryLabel="Retry loading"
        />
      </div>
    )
  }

  const greetingName = profile?.display_name || snapshot.studentName

  const now = new Date()
  const taskRatio =
    snapshot.tasks.length > 0
      ? snapshot.tasks.filter((task) => task.status === 'completed').length /
        snapshot.tasks.length
      : 0
  const habitRatio =
    snapshot.habits.length > 0
      ? snapshot.habits.filter((habit) => habit.completedToday).length /
        snapshot.habits.length
      : 0
  const scheduleRatio =
    snapshot.schedule.length > 0
      ? snapshot.schedule.filter((block) => block.completed).length /
        snapshot.schedule.length
      : 0

  const hasAnyItems =
    snapshot.tasks.length > 0 ||
    snapshot.habits.length > 0 ||
    snapshot.schedule.length > 0
  const dailyScore = hasAnyItems
    ? clampPercent((taskRatio * 0.45 + habitRatio * 0.35 + scheduleRatio * 0.2) * 100)
    : 0

  const pendingProposals = snapshot.suggestions.filter(
    (item) => item.status === 'pending',
  ).length

  return (
    <div className="dashboard-stack">
      {storageError ? (
        <div className="info-banner error" role="alert">
          <span>{storageError}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={dismissStorageError}
            aria-label="Dismiss storage warning"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {profileError ? (
        <div className="info-banner error" role="alert">
          <span>
            <strong>Profile sync notice:</strong> {profileError}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void refreshProfile()}
              disabled={isEnsuringProfile}
            >
              {isEnsuringProfile ? 'Retrying…' : 'Retry'}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={dismissProfileError}
              aria-label="Dismiss profile warning"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      <Card accent className="hero-card">
        <div className="hero-copy">
          <div className="hero-eyebrow">
            <Badge tone={isLiveDb ? 'emerald' : 'amber'}>
              {isLiveDb
                ? isSyncing
                  ? 'Live · Syncing…'
                  : 'Live · Supabase PostgreSQL'
                : dataMode === 'sample'
                  ? 'Sample Data Preview'
                  : 'Empty State Preview'}
            </Badge>
            <span>{formatHeaderDate(now)}</span>
            {snapshot.semesterLabel ? (
              <>
                <span>·</span>
                <span>{snapshot.semesterLabel}</span>
              </>
            ) : null}
          </div>
          <h1 className="hero-title">
            {getGreeting(now)}, {greetingName}
          </h1>
          <p className="hero-subtitle">
            {hasAnyItems
              ? conflicts.length > 0
                ? `You have ${conflicts.length} schedule overlap${conflicts.length === 1 ? '' : 's'} and ${pendingProposals} planner proposal${pendingProposals === 1 ? '' : 's'} waiting for your approval.`
                : isLiveDb
                  ? 'Your Supabase schedule is conflict-free. Tasks, habits, goals, subjects, reminders, and approved planner changes save directly to your account.'
                  : 'Your preview timeline is conflict-free. Switch to Live DB anytime to work with your real Supabase records.'
              : isLiveDb
                ? 'Your account starts with a clean slate. Add a task, habit, goal, or subject below — or switch to Sample data to explore the dashboard.'
                : 'Showing an honest empty slate. Add a local task below or switch back to Sample data to inspect the populated dashboard.'}
          </p>
          <div className="hero-actions">
            <a href="#planner-section" className="btn btn-primary btn-sm">
              <Sparkles size={14} aria-hidden="true" />
              Review planner proposals ({pendingProposals})
            </a>
            {isLiveDb ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={retryLoad}
              >
                <RotateCcw size={13} aria-hidden="true" />
                Refresh from DB
              </button>
            ) : dataMode === 'sample' ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={resetSampleData}
              >
                <RotateCcw size={13} aria-hidden="true" />
                Reset sample data
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => switchDataMode('sample')}
              >
                Load sample student day
              </button>
            )}
          </div>
        </div>

        <div className="hero-score-wrap">
          <ProgressRing
            value={dailyScore}
            size={104}
            strokeWidth={9}
            label={`Daily focus score ${dailyScore} percent`}
            sublabel="Day score"
          />
          <div className="hero-score-meta">
            <div className="hero-score-title">Daily Progress Score</div>
            <p className="hero-score-detail">
              Calculated live from tasks (45%), habits (35%), and completed blocks (20%).
            </p>
          </div>
        </div>
      </Card>

      <KpiGrid />

      <div className="main-bento">
        <div className="bento-col">
          <ScheduleTimeline />
          <TaskQueue />
        </div>
        <div className="bento-col">
          <SmartPlannerPanel />
          <WeeklyFocusChart data={snapshot.weeklyFocus} />
        </div>
      </div>

      <div className="triple-bento">
        <HabitsPanel />
        <GoalsPanel />
        <ExpensesSnapshot />
      </div>

      <SubjectsAndReminders />
    </div>
  )
}
