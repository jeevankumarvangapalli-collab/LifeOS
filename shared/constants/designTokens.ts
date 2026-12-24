/**
 * Shared design tokens referenced conceptually by the Web CSS custom properties
 * and ready to be imported directly by the React Native / Expo app in Phase 2.
 */
export const DARK_THEME_COLORS = {
  bgCanvas: '#07090e',
  bgSurface: '#0d111a',
  bgElevated: '#121723',
  bgInteractive: '#181f2e',
  borderSubtle: 'rgba(148, 163, 184, 0.12)',
  borderDefault: 'rgba(148, 163, 184, 0.2)',
  borderStrong: 'rgba(148, 163, 184, 0.34)',
  textPrimary: '#f1f5f9',
  textSecondary: '#9aa7bc',
  textMuted: '#64748b',
  accentPrimary: '#7c8cff',
  accentPrimaryHover: '#94a2ff',
  accentCyan: '#38bdf8',
  accentEmerald: '#34d399',
  accentAmber: '#fbbf24',
  accentRose: '#fb7185',
} as const

export const PRIORITY_META = {
  urgent: { label: 'Urgent', color: '#fb7185' },
  high: { label: 'High', color: '#fbbf24' },
  medium: { label: 'Medium', color: '#7c8cff' },
  low: { label: 'Low', color: '#9aa7bc' },
} as const

export const SCHEDULE_CATEGORY_META = {
  lecture: { label: 'Lecture', color: '#7c8cff' },
  study: { label: 'Deep Study', color: '#38bdf8' },
  lab: { label: 'Lab', color: '#a78bfa' },
  fitness: { label: 'Fitness', color: '#34d399' },
  personal: { label: 'Personal', color: '#fbbf24' },
  break: { label: 'Break', color: '#64748b' },
} as const

export const EXPENSE_CATEGORY_META = {
  food: { label: 'Food & Dining', color: '#fbbf24' },
  transport: { label: 'Transport', color: '#38bdf8' },
  study: { label: 'Books & Study', color: '#7c8cff' },
  subscriptions: { label: 'Subscriptions', color: '#a78bfa' },
  fitness: { label: 'Health & Gym', color: '#34d399' },
  other: { label: 'Other', color: '#64748b' },
} as const
