import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useDashboard } from '@/context/DashboardContext'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/StateViews'
import { SuggestionCard } from '@/components/planner/SuggestionCard'

export function SmartPlannerPanel() {
  const {
    snapshot,
    conflicts,
    currentPlan,
    plannerSettings,
    regeneratePlan,
    acceptSuggestion,
    rejectSuggestion,
    modifySuggestion,
  } = useDashboard()

  const pendingSuggestions = snapshot.suggestions.filter(
    (item) => item.status === 'pending',
  )

  return (
    <Card accent id="planner-section">
      <CardHeader
        title="Smart Planner Proposals"
        subtitle="Deterministic rules · explicit approval required"
        icon={<Sparkles size={16} />}
        action={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={regeneratePlan}
              title="Recompute suggestions from your latest tasks and schedule"
            >
              <RefreshCw size={13} aria-hidden="true" />
              Regenerate
            </button>
            <Badge tone={pendingSuggestions.length > 0 ? 'primary' : 'emerald'}>
              {pendingSuggestions.length > 0
                ? `${pendingSuggestions.length} pending`
                : 'Reviewed'}
            </Badge>
          </div>
        }
      />

      <div className="planner-rule-note">
        <ShieldCheck size={15} style={{ flexShrink: 0 }} aria-hidden="true" />
        <span>
          Life OS never modifies your schedule automatically. Accept, modify, or reject each
          proposal below.
        </span>
      </div>

      {conflicts.length > 0 ? (
        <div className="info-banner" style={{ marginBottom: 12 }} role="status">
          <span>
            <strong>Conflict detected:</strong> {conflicts[0].description}
          </span>
        </div>
      ) : null}

      {currentPlan.unscheduledTasks.length > 0 ? (
        <div className="info-banner error" style={{ marginBottom: 12 }} role="status">
          <span>
            <strong>Time limit alert:</strong> {currentPlan.unscheduledTasks.length} unfinished
            task{currentPlan.unscheduledTasks.length === 1 ? '' : 's'} cannot fit into today’s
            open slots.
          </span>
        </div>
      ) : null}

      {pendingSuggestions.length === 0 ? (
        <EmptyState
          title="No pending planner proposals"
          description={
            currentPlan.suggestions.length > 0
              ? 'Click Regenerate to compute fresh proposals for your current tasks and schedule.'
              : conflicts.length === 0
                ? 'Your current local schedule has no detected overlaps or unscheduled tasks.'
                : 'Rejected proposals will not alter your timeline.'
          }
          icon={<CheckCircle2 size={20} aria-hidden="true" />}
        />
      ) : (
        <div>
          {pendingSuggestions.slice(0, 3).map((suggestion) => {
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
                compact
              />
            )
          })}
          {pendingSuggestions.length > 3 ? (
            <p className="planner-more-note">
              +{pendingSuggestions.length - 3} more proposal
              {pendingSuggestions.length - 3 === 1 ? '' : 's'} in the full Smart Planner.
            </p>
          ) : null}
        </div>
      )}

      <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
        <Link to="/planner" className="btn btn-primary btn-sm">
          Open full Smart Planner
          <ArrowRight size={13} aria-hidden="true" />
        </Link>
      </div>

      {snapshot.approvedLog.length > 0 ? (
        <div className="approved-log" aria-live="polite">
          <div className="nav-section-label" style={{ padding: 0 }}>
            Approved in this preview
          </div>
          {snapshot.approvedLog.slice(0, 4).map((entry, idx) => (
            <div key={`${idx}-${entry}`} className="approved-log-item">
              <CheckCircle2 size={13} style={{ flexShrink: 0 }} aria-hidden="true" />
              <span>{entry}</span>
            </div>
          ))}
        </div>
      ) : null}
    </Card>
  )
}
