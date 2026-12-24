import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  LayoutDashboard,
  Settings,
  Sparkles,
  Target,
  Wallet,
  type LucideProps,
} from 'lucide-react'

const ICON_MAP = {
  'layout-dashboard': LayoutDashboard,
  'calendar-days': CalendarDays,
  'check-square': CheckSquare,
  sparkles: Sparkles,
  bell: Bell,
  target: Target,
  'book-open': BookOpen,
  activity: Activity,
  wallet: Wallet,
  'bar-chart-3': BarChart3,
  settings: Settings,
} as const

export type AppIconName = keyof typeof ICON_MAP

interface IconProps extends LucideProps {
  name: string
}

export function AppIcon({ name, size = 18, strokeWidth = 1.85, ...rest }: IconProps) {
  const Component =
    ICON_MAP[name as AppIconName] ?? LayoutDashboard
  return <Component size={size} strokeWidth={strokeWidth} aria-hidden="true" {...rest} />
}
