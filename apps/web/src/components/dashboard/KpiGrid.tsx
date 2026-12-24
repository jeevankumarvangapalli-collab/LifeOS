import { Activity, CheckCircle2, Clock, Wallet } from 'lucide-react'
import { useDashboard } from '@/context/DashboardContext'
import { clampPercent, formatCurrency, formatDuration } from '@/utils/formatters'
import { getTotalScheduledStudyMinutes } from '@/utils/schedule'

export function KpiGrid() {
  const { snapshot, conflicts } = useDashboard()

  const totalTasks = snapshot.tasks.length
  const completedTasks = snapshot.tasks.filter((task) => task.status === 'completed').length
  const taskPct = totalTasks > 0 ? clampPercent((completedTasks / totalTasks) * 100) : 0

  const plannedStudyMinutes = getTotalScheduledStudyMinutes(snapshot.schedule)
  const focusPct =
    snapshot.dailyFocusTargetMinutes > 0
      ? clampPercent((plannedStudyMinutes / snapshot.dailyFocusTargetMinutes) * 100)
      : 0

  const totalHabits = snapshot.habits.length
  const doneHabits = snapshot.habits.filter((habit) => habit.completedToday).length
  const bestStreak = snapshot.habits.reduce(
    (max, habit) => Math.max(max, habit.streakDays),
    0,
  )
  const habitPct = totalHabits > 0 ? clampPercent((doneHabits / totalHabits) * 100) : 0

  const totalSpent = snapshot.expenses.reduce((sum, item) => sum + item.amount, 0)
  const budgetLimit = snapshot.monthlyBudgetLimit
  const budgetPct = budgetLimit > 0 ? clampPercent((totalSpent / budgetLimit) * 100) : 0
  const remaining = Math.max(0, budgetLimit - totalSpent)

  const cards = [
    {
      label: 'Tasks Completed',
      value: `${completedTasks} / ${totalTasks}`,
      meta: totalTasks === 0 ? 'No tasks added' : `${taskPct}% complete today`,
      progress: taskPct,
      barColor: '#7c8cff',
      iconBg: 'rgba(124, 140, 255, 0.14)',
      iconColor: '#97a4ff',
      icon: <CheckCircle2 size={17} aria-hidden="true" />,
    },
    {
      label: 'Academic & Focus Time',
      value: formatDuration(plannedStudyMinutes),
      meta:
        conflicts.length > 0
          ? `${conflicts.length} overlap detected`
          : `Target ${formatDuration(snapshot.dailyFocusTargetMinutes)}`,
      progress: focusPct,
      barColor: conflicts.length > 0 ? '#fbbf24' : '#38bdf8',
      iconBg: 'rgba(56, 189, 248, 0.13)',
      iconColor: '#7dd3fc',
      icon: <Clock size={17} aria-hidden="true" />,
    },
    {
      label: 'Daily Habits',
      value: `${doneHabits} / ${totalHabits}`,
      meta: totalHabits === 0 ? 'No habits tracked' : `Best streak: ${bestStreak} days`,
      progress: habitPct,
      barColor: '#34d399',
      iconBg: 'rgba(52, 211, 153, 0.13)',
      iconColor: '#6ee7b7',
      icon: <Activity size={17} aria-hidden="true" />,
    },
    {
      label: 'Monthly Spending',
      value: formatCurrency(totalSpent, snapshot.currency),
      meta: `${formatCurrency(remaining, snapshot.currency)} remaining`,
      progress: budgetPct,
      barColor: budgetPct >= 90 ? '#fb7185' : budgetPct >= 75 ? '#fbbf24' : '#a78bfa',
      iconBg: 'rgba(167, 139, 250, 0.14)',
      iconColor: '#c4b5fd',
      icon: <Wallet size={17} aria-hidden="true" />,
    },
  ]

  return (
    <div className="kpi-grid" role="region" aria-label="Key daily metrics">
      {cards.map((card) => (
        <div key={card.label} className="card kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">{card.label}</span>
            <span
              className="kpi-icon"
              style={{ backgroundColor: card.iconBg, color: card.iconColor }}
            >
              {card.icon}
            </span>
          </div>
          <div className="kpi-value-row">
            <span className="kpi-value tabular">{card.value}</span>
          </div>
          <div className="progress-track" aria-hidden="true">
            <div
              className="progress-fill"
              style={{
                width: `${card.progress}%`,
                backgroundColor: card.barColor,
              }}
            />
          </div>
          <div className="kpi-meta tabular">{card.meta}</div>
        </div>
      ))}
    </div>
  )
}
