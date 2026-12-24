import type { ModuleRoadmapInfo } from '../types/models.ts'

export const APP_NAVIGATION: readonly ModuleRoadmapInfo[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    shortLabel: 'Home',
    path: '/',
    section: 'workspace',
    iconName: 'layout-dashboard',
    phaseNumber: 1,
    phaseLabel: 'Phase 1',
    isImplemented: true,
    summary:
      'Command center unifying today’s schedule, priority tasks, smart planner proposals, habits, goals, study load, and expenses.',
    plannedFeatures: [
      'Real-time backend sync across web and Android (Phase 3–4)',
      'Personalized student snapshot scoped by authenticated account',
      'Live daily focus score and conflict alerts',
    ],
    architectureNote:
      'Currently running in local preview mode with browser storage so you can test interactions before backend integration.',
  },
  {
    id: 'schedule',
    label: 'Schedule',
    shortLabel: 'Schedule',
    path: '/schedule',
    section: 'workspace',
    iconName: 'calendar-days',
    phaseNumber: 5,
    phaseLabel: 'Phase 5',
    isImplemented: false,
    summary:
      'Full daily and weekly calendar with recurring lectures, labs, personal blocks, and live conflict detection.',
    plannedFeatures: [
      'Interactive day and week grid views',
      'Recurring timetable import for college classes',
      'Overlap detection linked to the Smart Planner',
      'Color-coded categories and drag-to-adjust timing',
    ],
    architectureNote:
      'Time blocks will persist in Supabase PostgreSQL through FastAPI endpoints shared by web and Android.',
  },
  {
    id: 'tasks',
    label: 'Tasks',
    shortLabel: 'Tasks',
    path: '/tasks',
    section: 'workspace',
    iconName: 'check-square',
    phaseNumber: 5,
    phaseLabel: 'Supabase DB',
    isImplemented: true,
    summary:
      'Full task manager with create, edit, status tracking, priorities, deadlines, search, sorting, and confirmation-gated deletion backed by Supabase RLS.',
    plannedFeatures: [
      'Priority matrix (urgent, high, medium, low)',
      'Canonical due_at deadlines and overdue detection',
      'Estimated duration feeding the Smart Planner engine',
      'Search, filter, sort, edit modal, and delete confirmation',
    ],
    architectureNote:
      'Connected to public.tasks in Supabase PostgreSQL via tasksDb with Row Level Security enforcing authenticated user isolation.',
  },
  {
    id: 'planner',
    label: 'Smart Planner',
    shortLabel: 'Planner',
    path: '/planner',
    section: 'workspace',
    iconName: 'sparkles',
    phaseNumber: 6,
    phaseLabel: 'Local Rule Engine',
    isImplemented: true,
    summary:
      'Deterministic rule-based daily planning engine that analyzes deadlines, finds open slots, detects conflicts, and proposes changes for your approval.',
    plannedFeatures: [
      'Priority + deadline scoring across unfinished tasks',
      'Automatic gap discovery between fixed classes and labs',
      'Schedule overlap & conflict detection',
      'Explicit accept, modify, and reject workflow — zero silent edits',
    ],
    architectureNote:
      'Runs a deterministic rule-based scheduler locally in browser storage with no external LLM or AI provider. Multi-device sync ships in Phases 3–4.',
  },
  {
    id: 'reminders',
    label: 'Reminders',
    shortLabel: 'Reminders',
    path: '/reminders',
    section: 'workspace',
    iconName: 'bell',
    phaseNumber: 5,
    phaseLabel: 'Phase 5',
    isImplemented: false,
    summary:
      'Smart lead-time reminders for deadlines, exams, classes, workouts, and recurring bills.',
    plannedFeatures: [
      'Lead-time scheduling before classes and deadlines',
      'Snooze and quiet-hours controls',
      'Android push notifications via Expo Notifications',
      'Unified notification center across devices',
    ],
    architectureNote:
      'Browser/push delivery requires the FastAPI scheduler and Expo notification tokens planned for Phases 2, 3, and 5.',
  },
  {
    id: 'goals',
    label: 'Goals',
    shortLabel: 'Goals',
    path: '/goals',
    section: 'growth',
    iconName: 'target',
    phaseNumber: 7,
    phaseLabel: 'Phase 7',
    isImplemented: false,
    summary:
      'Track daily targets, weekly milestones, and semester/long-term ambitions linked to real habits and tasks.',
    plannedFeatures: [
      'Daily, weekly, and long-term goal hierarchies',
      'Milestone breakdowns with measurable completion',
      'Progress rollups from completed tasks and study hours',
    ],
    architectureNote:
      'Schema and API endpoints will be added alongside Study, Fitness, Finance, and Analytics in Phase 7.',
  },
  {
    id: 'study',
    label: 'Study & Subjects',
    shortLabel: 'Study',
    path: '/study',
    section: 'growth',
    iconName: 'book-open',
    phaseNumber: 7,
    phaseLabel: 'Phase 7',
    isImplemented: false,
    summary:
      'Organize enrolled courses, attendance, exam timelines, syllabus progress, and focused study sessions.',
    plannedFeatures: [
      'Subject cards with credits, attendance %, and exam dates',
      'Pomodoro / deep-work session timer logging',
      'Assignment and lab deadline tracking per subject',
    ],
    architectureNote:
      'Subject records will serve as foreign keys connecting tasks, lectures, and study analytics across both clients.',
  },
  {
    id: 'fitness',
    label: 'Fitness & Habits',
    shortLabel: 'Habits',
    path: '/fitness',
    section: 'growth',
    iconName: 'activity',
    phaseNumber: 7,
    phaseLabel: 'Phase 7',
    isImplemented: false,
    summary:
      'Daily habit streaks, workout logs, hydration, sleep consistency, and energy tracking built for busy semesters.',
    plannedFeatures: [
      'Daily habit check-ins and streak calendars',
      'Workout templates and weekly volume tracking',
      'Sleep & recovery correlation with study focus',
    ],
    architectureNote:
      'Interactive daily habit check-ins are available on the Dashboard preview; historical logs ship in Phase 7.',
  },
  {
    id: 'expenses',
    label: 'Expenses',
    shortLabel: 'Expenses',
    path: '/expenses',
    section: 'growth',
    iconName: 'wallet',
    phaseNumber: 7,
    phaseLabel: 'Phase 7',
    isImplemented: false,
    summary:
      'Student-friendly budgeting across food, transport, study materials, subscriptions, and monthly spending limits.',
    plannedFeatures: [
      'Fast expense capture with category tags',
      'Monthly budget threshold warnings',
      'Category breakdown charts and CSV export',
    ],
    architectureNote:
      'Expense records will be strictly isolated per user account via Supabase Row-Level Security policies.',
  },
  {
    id: 'analytics',
    label: 'Analytics',
    shortLabel: 'Analytics',
    path: '/analytics',
    section: 'insights',
    iconName: 'bar-chart-3',
    phaseNumber: 7,
    phaseLabel: 'Phase 7',
    isImplemented: false,
    summary:
      'Weekly and monthly productivity analytics combining task throughput, deep focus time, habits, and spending trends.',
    plannedFeatures: [
      'Focus hour trends vs personal weekly target',
      'Task completion velocity and overdue patterns',
      'Subject-wise study balance and habit consistency',
    ],
    architectureNote:
      'Aggregations will be computed server-side in FastAPI so web and Android charts always report identical metrics.',
  },
  {
    id: 'settings',
    label: 'System & Account',
    shortLabel: 'Settings',
    path: '/settings',
    section: 'insights',
    iconName: 'settings',
    phaseNumber: 4,
    phaseLabel: 'Phase 4',
    isImplemented: false,
    summary:
      'Inspect Phase 1 runtime configuration, environment readiness, and upcoming account, authentication, and sync controls.',
    plannedFeatures: [
      'Email/password and Google login (Phase 4)',
      'Per-user currency, timezone, and daily study target',
      'Notification quiet hours and APK download link (Phase 8)',
    ],
    architectureNote:
      'Authentication and Supabase PostgreSQL are intentionally unconfigured in Phase 1. No secrets are stored in the client bundle.',
  },
]

export const NAVIGATION_SECTIONS = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'growth', label: 'Academics & Growth' },
  { id: 'insights', label: 'Insights & System' },
] as const
