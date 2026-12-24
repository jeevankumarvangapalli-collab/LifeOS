import { Wallet } from 'lucide-react'
import { EXPENSE_CATEGORY_META } from '@shared/constants'
import type { ExpenseCategory } from '@shared/types'
import { useDashboard } from '@/context/DashboardContext'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/StateViews'
import { clampPercent, formatCurrency } from '@/utils/formatters'

export function ExpensesSnapshot() {
  const { isLiveDb, snapshot } = useDashboard()
  const totalSpent = snapshot.expenses.reduce((sum, exp) => sum + exp.amount, 0)
  const usedPct =
    snapshot.monthlyBudgetLimit > 0
      ? clampPercent((totalSpent / snapshot.monthlyBudgetLimit) * 100)
      : 0

  const byCategory = new Map<ExpenseCategory, number>()
  for (const item of snapshot.expenses) {
    byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + item.amount)
  }
  const orderedCategories = [...byCategory.entries()].sort((a, b) => b[1] - a[1])

  return (
    <Card>
      <CardHeader
        title="Personal Expenses"
        subtitle={
          isLiveDb
            ? 'Expenses table not added to schema yet'
            : 'Preview monthly student budget'
        }
        icon={<Wallet size={16} />}
        action={
          <Badge tone={usedPct >= 85 ? 'amber' : 'neutral'} className="tabular">
            {usedPct}% used
          </Badge>
        }
      />

      {snapshot.expenses.length === 0 ? (
        <EmptyState
          title="No expenses recorded"
          description={
            isLiveDb
              ? 'An expenses table is not included in migration 001_initial_schema.sql yet. Switch to Sample data to preview budget visuals.'
              : 'Expense entry, categories, and budget alerts arrive in Phase 7.'
          }
          icon={<Wallet size={20} aria-hidden="true" />}
        />
      ) : (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
            <div>
              <div className="chart-stat-value tabular">
                {formatCurrency(totalSpent, snapshot.currency)}
              </div>
              <div className="kpi-meta tabular">
                of {formatCurrency(snapshot.monthlyBudgetLimit, snapshot.currency)} monthly budget
              </div>
            </div>
          </div>

          <div
            className="segmented-bar"
            role="img"
            aria-label={`Budget allocation totaling ${formatCurrency(totalSpent, snapshot.currency)}`}
          >
            {orderedCategories.map(([category, amount]) => {
              const pct = totalSpent > 0 ? (amount / totalSpent) * 100 : 0
              const meta = EXPENSE_CATEGORY_META[category]
              return (
                <div
                  key={category}
                  style={{
                    width: `${pct}%`,
                    backgroundColor: meta.color,
                  }}
                  title={`${meta.label}: ${formatCurrency(amount, snapshot.currency)}`}
                />
              )
            })}
          </div>

          <div className="expense-legend">
            {orderedCategories.map(([category, amount]) => {
              const meta = EXPENSE_CATEGORY_META[category]
              return (
                <div key={category} className="expense-row">
                  <div className="expense-row-left">
                    <span className="legend-dot" style={{ backgroundColor: meta.color }} aria-hidden="true" />
                    <span>{meta.label}</span>
                  </div>
                  <span className="tabular" style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                    {formatCurrency(amount, snapshot.currency)}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </Card>
  )
}
