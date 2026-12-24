export type TaskPriority = 'urgent' | 'high' | 'medium' | 'low'

export type TaskStatus = 'pending' | 'in_progress' | 'completed'

export type ScheduleCategory =
  | 'lecture'
  | 'study'
  | 'lab'
  | 'fitness'
  | 'personal'
  | 'break'

export type GoalScope = 'daily' | 'weekly' | 'long_term'

export type ExpenseCategory =
  | 'food'
  | 'transport'
  | 'study'
  | 'subscriptions'
  | 'fitness'
  | 'other'

export type ReminderChannel = 'in_app' | 'push' | 'email'

export type AppModuleId =
  | 'dashboard'
  | 'schedule'
  | 'tasks'
  | 'planner'
  | 'reminders'
  | 'goals'
  | 'study'
  | 'fitness'
  | 'expenses'
  | 'analytics'
  | 'settings'

export type NavigationSection = 'workspace' | 'growth' | 'insights'

export type AsyncStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface TaskItem {
  id: string
  title: string
  subject: string
  subjectId?: string
  description?: string
  priority: TaskPriority
  status: TaskStatus
  dueLabel: string
  dueAt?: string // Canonical deadline timestamp (ISO UTC timestamptz)
  dueDate?: string // Optional deprecated legacy ISO date string (YYYY-MM-DD)
  dueTime?: string // Optional deprecated legacy wall-clock time string
  estimatedMinutes: number
  completedAt?: string
  isPreview?: boolean
}

export interface ScheduleBlock {
  id: string
  title: string
  subject?: string
  subjectId?: string
  location?: string
  blockDate?: string // ISO calendar date (YYYY-MM-DD)
  startMinutes: number // Minutes since midnight (0..1439)
  endMinutes: number // Minutes since midnight (1..1440)
  category: ScheduleCategory
  completed: boolean
  isFixed?: boolean // Fixed classes, labs, or non-movable appointments
  linkedTaskId?: string // Task linked when approved from Smart Planner
  isPlannerGenerated?: boolean
}

export type ConflictKind =
  | 'fixed_vs_movable'
  | 'movable_vs_movable'
  | 'fixed_vs_fixed'

export interface ScheduleConflict {
  id: string
  blockAId: string
  blockBId: string
  overlapMinutes: number
  description: string
  kind?: ConflictKind
  fixedBlockId?: string
  movableBlockId?: string
  resolutionNote?: string
}

export interface PlannerSettings {
  workStartMinutes: number // Start of daily planning window (0..1424)
  workEndMinutes: number // End of daily planning window (15..1440)
  breakDurationMinutes: number // Recovery break gap between blocks (0..60)
  minSlotMinutes: number // Minimum open window considered usable (5..120)
  autoInsertBreaks: boolean // Suggest explicit break blocks between study blocks
  respectPastTime: boolean // If true, avoid proposing slots earlier than current time
}

export interface TimeSlot {
  id: string
  startMinutes: number
  endMinutes: number
  durationMinutes: number
  label: string
}

export type UrgencyTier =
  | 'overdue'
  | 'urgent'
  | 'due_today'
  | 'upcoming'
  | 'backlog'

export interface TaskAnalysisItem {
  task: TaskItem
  rank: number
  score: number
  urgencyTier: UrgencyTier
  isOverdue: boolean
  deadlineStatus: string
  isAlreadyScheduled: boolean
  linkedBlockId?: string
  linkedBlockTitle?: string
  scoreBreakdown: string[]
  explanation: string
}

export interface PlannerAlternativeSlot {
  startMinutes: number
  endMinutes: number
  windowLabel: string
  confidenceLabel: 'High fit' | 'Balanced' | 'Buffer slot'
  reason: string
}

export interface PlannerSuggestion {
  id: string
  type: 'resolve_conflict' | 'reschedule_task' | 'add_break'
  title: string
  reason: string
  targetBlockId?: string
  targetTaskId?: string
  currentWindowLabel: string
  proposedStartMinutes: number
  proposedEndMinutes: number
  proposedWindowLabel: string
  confidenceLabel: 'High fit' | 'Balanced' | 'Buffer slot'
  status: 'pending' | 'approved' | 'dismissed'
  alternatives?: PlannerAlternativeSlot[]
  modifiedByUser?: boolean
  originalProposedStartMinutes?: number
  originalProposedEndMinutes?: number
  breakMinutesAfter?: number
  score?: number
  ruleTags?: string[]
}

export interface UnscheduledTaskNotice {
  taskId: string
  title: string
  subject: string
  priority: TaskPriority
  requiredMinutes: number
  largestFreeSlotMinutes: number
  isOverdue: boolean
  reason: string
  suggestions: PlannerAlternativeSlot[]
}

export type PlannedItemChangeType =
  | 'unchanged'
  | 'moved'
  | 'added_task'
  | 'added_break'
  | 'conflict'

export interface PlannedScheduleItem {
  id: string
  title: string
  subject?: string
  location?: string
  startMinutes: number
  endMinutes: number
  originalStartMinutes?: number
  originalEndMinutes?: number
  category: ScheduleCategory
  completed: boolean
  isFixed: boolean
  changeType: PlannedItemChangeType
  explanation: string
  suggestionId?: string
  linkedTaskId?: string
  sourceBlockId?: string
}

export interface ScheduleValidationResult {
  isValid: boolean
  errors: string[]
  warnings: string[]
}

export interface DailyPlanSummary {
  totalTasks: number
  completedTasks: number
  unfinishedTasks: number
  overdueTasks: number
  urgentTasks: number
  totalScheduledBlocks: number
  completedBlocks: number
  scheduledStudyMinutes: number
  focusTargetMinutes: number
  workingWindowMinutes: number
  occupiedMinutes: number
  freeMinutes: number
  proposedTaskMinutes: number
  proposedBreakMinutes: number
  conflictCount: number
  unresolvableConflictCount: number
  scheduledSuggestionCount: number
  unscheduledTaskCount: number
}

export interface SmartPlanResult {
  settings: PlannerSettings
  analyzedTasks: TaskAnalysisItem[]
  availableSlots: TimeSlot[]
  conflicts: ScheduleConflict[]
  suggestions: PlannerSuggestion[]
  unscheduledTasks: UnscheduledTaskNotice[]
  currentTimeline: PlannedScheduleItem[]
  proposedTimeline: PlannedScheduleItem[]
  summary: DailyPlanSummary
  validation: ScheduleValidationResult
  generatedAtIso: string
}

export interface HabitItem {
  id: string
  title: string
  category: 'fitness' | 'wellness' | 'learning' | 'routine'
  targetLabel: string
  streakDays: number
  completedToday: boolean
  lastCompletedDate?: string
  isActive?: boolean
}

export type HabitLogStatus = 'completed' | 'skipped' | 'missed'

export interface HabitLogItem {
  id: string
  habitId: string
  completedDate: string // YYYY-MM-DD
  status: HabitLogStatus
  completedAt?: string
  note?: string
}

export interface GoalItem {
  id: string
  title: string
  description?: string
  scope: GoalScope
  status?: 'active' | 'completed' | 'paused' | 'archived'
  progressPercent: number
  targetLabel: string
  dueLabel: string
  dueDate?: string
}

export interface SubjectItem {
  id: string
  code: string
  name: string
  credits: number
  attendancePercent: number
  nextMilestone: string
  milestoneDate?: string
  daysUntilMilestone: number
  accentColor: string
}

export interface ExpenseItem {
  id: string
  title: string
  category: ExpenseCategory
  amount: number
  currency: 'INR' | 'USD'
  dateLabel: string
}

export interface BudgetSummary {
  currency: 'INR' | 'USD'
  monthlyLimit: number
  spent: number
}

export interface ReminderItem {
  id: string
  title: string
  triggerLabel: string
  triggerAt?: string
  channel: ReminderChannel
  relatedModule: 'tasks' | 'schedule' | 'study' | 'fitness' | 'expenses'
  priority: TaskPriority
  status?: 'scheduled' | 'sent' | 'snoozed' | 'dismissed'
  relatedTaskId?: string
  relatedScheduleBlockId?: string
}

export interface DailyMetricPoint {
  dayLabel: string
  focusHours: number
  targetHours: number
  tasksCompleted: number
}

export interface DashboardSnapshot {
  studentName: string
  semesterLabel: string
  dailyFocusTargetMinutes: number
  tasks: TaskItem[]
  schedule: ScheduleBlock[]
  suggestions: PlannerSuggestion[]
  habits: HabitItem[]
  goals: GoalItem[]
  subjects: SubjectItem[]
  expenses: ExpenseItem[]
  monthlyBudgetLimit: number
  currency: 'INR' | 'USD'
  reminders: ReminderItem[]
  weeklyFocus: DailyMetricPoint[]
  approvedLog: string[]
  plannerSettings?: PlannerSettings
  lastPlanGeneratedAt?: string
}

export interface ModuleRoadmapInfo {
  id: AppModuleId
  label: string
  shortLabel: string
  path: string
  section: NavigationSection
  iconName: string
  phaseNumber: number
  phaseLabel: string
  isImplemented: boolean
  summary: string
  plannedFeatures: string[]
  architectureNote: string
}

export interface ApiErrorPayload {
  code: string
  message: string
  details?: string
}
