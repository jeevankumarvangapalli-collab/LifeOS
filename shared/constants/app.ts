export const APP_INFO = {
  name: 'Life OS',
  fullName: 'Life OS — Smart Student Life Management System',
  tagline: 'Your schedule, focus, habits, and finances — synchronized in one calm workspace.',
  developer: 'Jeevan Kumar',
  credit: 'Created & Developed by Jeevan Kumar',
  currentPhase: 1,
  currentPhaseLabel: 'Phase 1 · Web Foundation & Dashboard',
} as const

export const SMART_PLANNER_RULES = [
  'Analyze task priorities, durations, and upcoming deadlines.',
  'Identify open time slots around fixed classes and commitments.',
  'Surface overlapping schedule conflicts clearly.',
  'Propose new times for unfinished tasks without disrupting deep work.',
  'Never automatically modify schedules without explicit user approval.',
] as const

export const DEVELOPMENT_PHASES = [
  { number: 1, title: 'Project foundation and website', status: 'active' },
  { number: 2, title: 'Android application (Expo)', status: 'planned' },
  { number: 3, title: 'FastAPI backend', status: 'planned' },
  { number: 4, title: 'Supabase database and authentication', status: 'planned' },
  { number: 5, title: 'Tasks, schedules and reminders', status: 'planned' },
  { number: 6, title: 'Smart planner engine', status: 'planned' },
  { number: 7, title: 'Goals, study, fitness, finance and analytics', status: 'planned' },
  { number: 8, title: 'Integration, testing and APK generation', status: 'planned' },
] as const
