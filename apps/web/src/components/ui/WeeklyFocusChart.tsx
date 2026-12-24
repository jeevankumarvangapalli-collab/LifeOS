import { useState } from 'react'
import { BarChart3 } from 'lucide-react'
import type { DailyMetricPoint } from '@shared/types'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'

interface WeeklyFocusChartProps {
  data: DailyMetricPoint[]
}

export function WeeklyFocusChart({ data }: WeeklyFocusChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const totalHours = data.reduce((sum, pt) => sum + pt.focusHours, 0)
  const avgHours = data.length > 0 ? totalHours / data.length : 0
  const maxValue = Math.max(
    6,
    ...data.map((pt) => Math.max(pt.focusHours, pt.targetHours)),
  )

  const targetHours = data[0]?.targetHours ?? 4.5
  const activePoint = activeIndex !== null ? data[activeIndex] : null

  const chartWidth = 420
  const chartHeight = 166
  const topPad = 14
  const bottomPad = 28
  const leftPad = 28
  const plotWidth = chartWidth - leftPad - 8
  const plotHeight = chartHeight - topPad - bottomPad
  const barSlot = data.length > 0 ? plotWidth / data.length : plotWidth
  const barWidth = Math.min(34, barSlot * 0.56)

  const yForValue = (val: number) => topPad + plotHeight - (val / maxValue) * plotHeight
  const targetY = yForValue(targetHours)

  return (
    <Card>
      <CardHeader
        title="Weekly Focus Analytics"
        subtitle="Preview trend · deep study & lecture hours"
        icon={<BarChart3 size={16} />}
        action={<Badge tone="cyan">7 days</Badge>}
      />

      <div className="chart-wrap">
        <div className="chart-summary-row">
          <div>
            <div className="chart-stat-value tabular">{totalHours.toFixed(1)}h</div>
            <div className="kpi-meta tabular">
              Avg {avgHours.toFixed(1)}h / day · Target {targetHours.toFixed(1)}h
            </div>
          </div>
          <div className="chart-tooltip-box tabular" aria-live="polite">
            {activePoint
              ? `${activePoint.dayLabel}: ${activePoint.focusHours.toFixed(1)}h focus · ${activePoint.tasksCompleted} tasks`
              : 'Hover or focus a day bar'}
          </div>
        </div>

        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="chart-svg"
          role="img"
          aria-label={`Weekly focus hours totaling ${totalHours.toFixed(1)} hours across ${data.length} days`}
        >
          <defs>
            <linearGradient id="focus-bar-hit" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7c8cff" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.55" />
            </linearGradient>
            <linearGradient id="focus-bar-under" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#475569" />
              <stop offset="100%" stopColor="#1e293b" />
            </linearGradient>
          </defs>

          {[0, maxValue / 2, maxValue].map((tick) => {
            const y = yForValue(tick)
            return (
              <g key={tick}>
                <line
                  x1={leftPad}
                  x2={chartWidth - 8}
                  y1={y}
                  y2={y}
                  stroke="rgba(148,163,184,0.1)"
                  strokeWidth="1"
                />
                <text
                  x={leftPad - 6}
                  y={y + 4}
                  textAnchor="end"
                  fill="#7c8aa1"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {Math.round(tick)}h
                </text>
              </g>
            )
          })}

          <line
            x1={leftPad}
            x2={chartWidth - 8}
            y1={targetY}
            y2={targetY}
            stroke="rgba(52, 211, 153, 0.55)"
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />

          {data.map((point, index) => {
            const xCenter = leftPad + barSlot * index + barSlot / 2
            const barHeight = Math.max(
              point.focusHours > 0 ? 4 : 2,
              (point.focusHours / maxValue) * plotHeight,
            )
            const y = topPad + plotHeight - barHeight
            const metTarget = point.focusHours >= point.targetHours
            const isActive = activeIndex === index

            return (
              <g
                key={point.dayLabel}
                className="chart-bar-hit"
                tabIndex={0}
                role="button"
                aria-label={`${point.dayLabel}: ${point.focusHours} focus hours, ${point.tasksCompleted} tasks completed`}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseLeave={() => setActiveIndex(null)}
                onFocus={() => setActiveIndex(index)}
                onBlur={() => setActiveIndex(null)}
              >
                <rect
                  x={xCenter - barSlot / 2}
                  y={topPad}
                  width={barSlot}
                  height={plotHeight + bottomPad}
                  fill="transparent"
                />
                <rect
                  className="chart-bar-visual"
                  x={xCenter - barWidth / 2}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx="6"
                  fill={
                    point.focusHours === 0
                      ? 'rgba(148,163,184,0.12)'
                      : metTarget
                        ? 'url(#focus-bar-hit)'
                        : 'url(#focus-bar-under)'
                  }
                  opacity={activeIndex === null || isActive ? 1 : 0.45}
                />
                <text
                  x={xCenter}
                  y={chartHeight - 8}
                  textAnchor="middle"
                  fill={isActive ? '#f1f5f9' : '#7c8aa1'}
                  fontSize="11"
                  fontWeight={isActive ? '600' : '500'}
                >
                  {point.dayLabel}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    </Card>
  )
}
