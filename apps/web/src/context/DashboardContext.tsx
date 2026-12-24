import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type {
  AsyncStatus,
  DashboardSnapshot,
  GoalScope,
  HabitLogItem,
  PlannerSettings,
  PlannerSuggestion,
  ReminderChannel,
  ScheduleBlock,
  ScheduleCategory,
  ScheduleConflict,
  SmartPlanResult,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '@shared/types'
import { useAuth } from '@/context/AuthContext'
import { createEmptySnapshot, createSampleSnapshot } from '@/data/previewDataset'
import {
  DEFAULT_PLANNER_SETTINGS,
  applyApprovedSuggestionToSchedule,
  formatRangeLabel,
  generateSmartPlan,
  getLocalIsoDate,
  isBlockFixed,
  normalizePlannerSettings,
  validatePlannerSettings,
  validateSuggestionMove,
  validateTimeWindow,
} from '@/planner'
import {
  LoadCoordinator,
  buildCanonicalDueAt,
  computeHabitStreak,
  createGoal,
  createHabit,
  createReminder,
  createScheduleBlock as createScheduleBlockDb,
  createSubject,
  createTask,
  deleteGoal as deleteGoalDb,
  deleteHabit as deleteHabitDb,
  deleteHabitLogForDate,
  deleteReminder as deleteReminderDb,
  deleteScheduleBlock as deleteScheduleBlockDb,
  deleteSubject as deleteSubjectDb,
  deleteTask as deleteTaskDb,
  listGoals,
  listHabitLogs,
  listHabits,
  listReminders,
  listScheduleBlocks,
  listSubjects,
  listTasks,
  mapGoalRow,
  mapHabitLogRow,
  mapHabitRow,
  mapProfileToPlannerSettings,
  mapReminderRow,
  mapScheduleBlockRow,
  mapSubjectRow,
  mapTaskRow,
  runProgressiveBatch,
  updateGoal as updateGoalDb,
  updateHabit as updateHabitDb,
  updateMyProfile,
  updateReminder as updateReminderDb,
  updateScheduleBlock as updateScheduleBlockDb,
  updateTask as updateTaskDb,
  upsertHabitLog,
  type HabitRow,
} from '@/services/db'
import {
  loadPreviewState,
  savePreviewState,
} from '@/services/previewStorage'
import {
  clearPlannerQueueCache,
  loadPlannerQueueCache,
  savePlannerQueueCache,
} from '@/services/privacyStorage'
import { sortScheduleBlocks } from '@/utils/schedule'

export type DataSourceMode = 'live' | 'sample' | 'empty'

export type DashboardModuleKey =
  | 'subjects'
  | 'tasks'
  | 'schedule'
  | 'goals'
  | 'reminders'
  | 'habits'
  | 'habitLogs'

export interface ModuleLoadState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
}

export type ModuleStateMap = Record<DashboardModuleKey, ModuleLoadState>

const ALL_MODULE_KEYS: readonly DashboardModuleKey[] = [
  'subjects',
  'tasks',
  'schedule',
  'goals',
  'reminders',
  'habits',
  'habitLogs',
]

function createModuleStates(
  initialStatus: ModuleLoadState['status'] = 'idle',
): ModuleStateMap {
  return {
    subjects: { status: initialStatus, error: null },
    tasks: { status: initialStatus, error: null },
    schedule: { status: initialStatus, error: null },
    goals: { status: initialStatus, error: null },
    reminders: { status: initialStatus, error: null },
    habits: { status: initialStatus, error: null },
    habitLogs: { status: initialStatus, error: null },
  }
}

export interface AddTaskInput {
  title: string
  subject: string
  description?: string
  priority: TaskPriority
  estimatedMinutes: number
  dueLabel?: string
  dueDate?: string
  dueTime?: string
  dueAt?: string
}

export interface UpdateTaskFormInput {
  title: string
  description?: string
  subject?: string
  priority: TaskPriority
  status: TaskStatus
  estimatedMinutes?: number
  dueDate?: string | null
  dueTime?: string | null
  dueAt?: string | null
}

export interface AddScheduleBlockInput {
  title: string
  subject?: string
  location?: string
  startMinutes: number
  endMinutes: number
  category: ScheduleCategory
  isFixed?: boolean
}

export interface AddHabitInput {
  title: string
  category: 'fitness' | 'wellness' | 'learning' | 'routine'
  targetLabel: string
}

export interface AddGoalInput {
  title: string
  scope: GoalScope
  targetLabel: string
  dueDate?: string
  progressPercent?: number
}

export interface AddSubjectInput {
  code: string
  name: string
  credits: number
  attendancePercent?: number
  nextMilestone?: string
  milestoneDate?: string
  accentColor?: string
}

export interface AddReminderInput {
  title: string
  triggerAt: string
  channel: ReminderChannel
  relatedModule: 'tasks' | 'schedule' | 'study' | 'fitness' | 'expenses'
  priority: TaskPriority
}

export type ActionResult = { ok: true } | { ok: false; error: string }

interface DashboardContextValue {
  status: AsyncStatus
  dataMode: DataSourceMode
  isLiveDb: boolean
  isSyncing: boolean
  isMutating: boolean
  moduleStates: ModuleStateMap
  snapshot: DashboardSnapshot
  habitLogs: HabitLogItem[]
  conflicts: ScheduleConflict[]
  plannerSettings: PlannerSettings
  currentPlan: SmartPlanResult
  loadError: string | null
  storageError: string | null
  plannerNotice: string | null
  dismissStorageError: () => void
  dismissPlannerNotice: () => void
  retryLoad: () => void
  retryModule: (key: DashboardModuleKey) => void
  switchDataMode: (mode: DataSourceMode) => void
  resetSampleData: () => void
  toggleTaskCompletion: (taskId: string) => void
  addQuickTask: (input: AddTaskInput) => Promise<ActionResult>
  updateTask: (taskId: string, input: UpdateTaskFormInput) => Promise<ActionResult>
  deleteTask: (taskId: string) => Promise<ActionResult>
  toggleHabitToday: (habitId: string) => void
  addHabit: (input: AddHabitInput) => Promise<ActionResult>
  deleteHabit: (habitId: string) => void
  addGoal: (input: AddGoalInput) => Promise<ActionResult>
  updateGoalProgress: (goalId: string, progressPercent: number) => void
  deleteGoal: (goalId: string) => void
  addSubject: (input: AddSubjectInput) => Promise<ActionResult>
  deleteSubject: (subjectId: string) => void
  addReminder: (input: AddReminderInput) => Promise<ActionResult>
  dismissReminder: (reminderId: string) => void
  deleteReminder: (reminderId: string) => void
  addScheduleBlock: (input: AddScheduleBlockInput) => Promise<ActionResult>
  deleteScheduleBlock: (blockId: string) => void
  toggleBlockFixed: (blockId: string) => void
  updatePlannerSettings: (next: PlannerSettings) => Promise<ActionResult>
  regeneratePlan: () => void
  approveSuggestion: (suggestionId: string) => Promise<ActionResult>
  acceptSuggestion: (suggestionId: string) => Promise<ActionResult>
  dismissSuggestion: (suggestionId: string) => void
  rejectSuggestion: (suggestionId: string) => void
  restoreSuggestion: (suggestionId: string) => void
  modifySuggestion: (
    suggestionId: string,
    startMinutes: number,
    endMinutes: number,
  ) => ActionResult
}

const DashboardContext = createContext<DashboardContextValue | null>(null)

const HABIT_LOG_HISTORY_DAYS = 60
const HABIT_LOG_LIMIT = 500

function createUniqueId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function createZeroWeeklyFocus() {
  return [
    { dayLabel: 'Mon', focusHours: 0, targetHours: 4, tasksCompleted: 0 },
    { dayLabel: 'Tue', focusHours: 0, targetHours: 4, tasksCompleted: 0 },
    { dayLabel: 'Wed', focusHours: 0, targetHours: 4, tasksCompleted: 0 },
    { dayLabel: 'Thu', focusHours: 0, targetHours: 4, tasksCompleted: 0 },
    { dayLabel: 'Fri', focusHours: 0, targetHours: 4, tasksCompleted: 0 },
    { dayLabel: 'Sat', focusHours: 0, targetHours: 4, tasksCompleted: 0 },
    { dayLabel: 'Sun', focusHours: 0, targetHours: 4, tasksCompleted: 0 },
  ]
}

function getHabitLogSinceDate(): string {
  const d = new Date()
  d.setDate(d.getDate() - HABIT_LOG_HISTORY_DAYS)
  return getLocalIsoDate(d)
}

function deriveHabitsWithLogs(
  rows: HabitRow[],
  logs: HabitLogItem[],
  todayIso: string,
) {
  const logsByHabit = new Map<string, HabitLogItem[]>()
  for (const log of logs) {
    const list = logsByHabit.get(log.habitId) ?? []
    list.push(log)
    logsByHabit.set(log.habitId, list)
  }
  return rows.map((row) => mapHabitRow(row, logsByHabit.get(row.id), todayIso))
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const {
    user,
    profile,
    isConfigured,
    isLoading: authLoading,
    updateCachedProfile,
    subscribeSignOut,
  } = useAuth()

  const userId = user?.id ?? null

  const [dataMode, setDataMode] = useState<DataSourceMode>('live')
  const [moduleStates, setModuleStates] = useState<ModuleStateMap>(() =>
    createModuleStates('idle'),
  )
  const [loadError, setLoadError] = useState<string | null>(null)
  const [storageError, setStorageError] = useState<string | null>(null)
  const [plannerNotice, setPlannerNotice] = useState<string | null>(null)
  const [inFlightCount, setInFlightCount] = useState(0)
  const [rawSnapshot, setRawSnapshot] = useState<DashboardSnapshot>(() => ({
    ...createEmptySnapshot(),
    plannerSettings: { ...DEFAULT_PLANNER_SETTINGS },
  }))
  const [habitLogs, setHabitLogs] = useState<HabitLogItem[]>([])
  const [reloadNonce, setReloadNonce] = useState(0)

  const snapshotRef = useRef(rawSnapshot)
  const habitRowsRef = useRef<HabitRow[]>([])
  const habitLogsRef = useRef<HabitLogItem[]>(habitLogs)
  const inFlightKeysRef = useRef(new Set<string>())
  const coordinatorRef = useRef(new LoadCoordinator())
  const hydratedUserIdRef = useRef<string | null>(null)
  const activeModeRef = useRef<DataSourceMode>(dataMode)
  const activeUserIdRef = useRef<string | null>(userId)

  useEffect(() => {
    activeModeRef.current = dataMode
  }, [dataMode])

  useEffect(() => {
    activeUserIdRef.current = userId
  }, [userId])

  useEffect(() => {
    habitLogsRef.current = habitLogs
  }, [habitLogs])

  const isLiveDb = dataMode === 'live' && Boolean(userId && isConfigured)

  // Merge AuthContext `profile` directly into live snapshot without an extra DB fetch.
  // Also guarantees zero cross-user leakage: when signed out in live mode, always
  // expose a clean empty shell even for a single render frame.
  const snapshot = useMemo<DashboardSnapshot>(() => {
    if (dataMode === 'live' && !userId) {
      return {
        ...createEmptySnapshot(),
        expenses: [],
        weeklyFocus: createZeroWeeklyFocus(),
        plannerSettings: { ...DEFAULT_PLANNER_SETTINGS },
      }
    }
    if (!isLiveDb || !profile) {
      return rawSnapshot
    }
    return {
      ...rawSnapshot,
      studentName:
        profile.display_name ||
        user?.email?.split('@')[0] ||
        rawSnapshot.studentName,
      semesterLabel: profile.semester_label ?? '',
      dailyFocusTargetMinutes: profile.daily_focus_target_minutes ?? 240,
      monthlyBudgetLimit: Number(profile.monthly_budget_limit ?? 0),
      currency: profile.currency ?? 'INR',
      plannerSettings: mapProfileToPlannerSettings(profile),
    }
  }, [dataMode, userId, isLiveDb, profile, rawSnapshot, user?.email])

  useEffect(() => {
    snapshotRef.current = snapshot
  }, [snapshot])

  const isSyncing =
    isLiveDb &&
    ALL_MODULE_KEYS.some((key) => moduleStates[key].status === 'loading')
  const isMutating = inFlightCount > 0

  // Shell renders immediately ('ready') so modules load progressively without blocking.
  const status: AsyncStatus = 'ready'

  const setSingleModuleState = useCallback(
    (key: DashboardModuleKey, nextState: ModuleLoadState) => {
      setModuleStates((prev) => ({ ...prev, [key]: nextState }))
    },
    [],
  )

  const acquireKey = useCallback((key: string): boolean => {
    if (inFlightKeysRef.current.has(key)) return false
    inFlightKeysRef.current.add(key)
    setInFlightCount((c) => c + 1)
    return true
  }, [])

  const releaseKey = useCallback((key: string): void => {
    if (inFlightKeysRef.current.delete(key)) {
      setInFlightCount((c) => Math.max(0, c - 1))
    }
  }, [])

  const commitPreviewSnapshot = useCallback(
    (
      nextMode: 'sample' | 'empty',
      updater: (prev: DashboardSnapshot) => DashboardSnapshot,
    ) => {
      const next = updater(snapshotRef.current)
      snapshotRef.current = next
      setRawSnapshot(next)
      const saveResult = savePreviewState({ mode: nextMode, snapshot: next })
      if (!saveResult.ok) {
        setStorageError(saveResult.error)
      }
    },
    [],
  )

  const persistLivePlannerQueue = useCallback(
    (nextSnapshot: DashboardSnapshot) => {
      if (!userId) return
      savePlannerQueueCache(userId, {
        suggestions: nextSnapshot.suggestions,
        approvedLog: nextSnapshot.approvedLog,
        lastPlanGeneratedAt: nextSnapshot.lastPlanGeneratedAt,
      })
    },
    [userId],
  )

  // Updates React state directly from Supabase responses without touching localStorage.
  const applyLiveStateOnly = useCallback(
    (updater: (prev: DashboardSnapshot) => DashboardSnapshot) => {
      const next = updater(snapshotRef.current)
      snapshotRef.current = next
      setRawSnapshot(next)
    },
    [],
  )

  const commitLiveSnapshot = useCallback(
    (updater: (prev: DashboardSnapshot) => DashboardSnapshot) => {
      const next = updater(snapshotRef.current)
      snapshotRef.current = next
      setRawSnapshot(next)
      persistLivePlannerQueue(next)
    },
    [persistLivePlannerQueue],
  )

  const loadLocalPreview = useCallback((mode: 'sample' | 'empty') => {
    if (mode === 'sample') {
      const existing = loadPreviewState()
      if (existing.ok && existing.data && existing.data.mode === 'sample') {
        const nextSnap = {
          ...existing.data.snapshot,
          plannerSettings: normalizePlannerSettings(
            existing.data.snapshot.plannerSettings,
          ),
        }
        snapshotRef.current = nextSnap
        setRawSnapshot(nextSnap)
        setStorageError(null)
      } else {
        const sample = {
          ...createSampleSnapshot(),
          plannerSettings: { ...DEFAULT_PLANNER_SETTINGS },
        }
        snapshotRef.current = sample
        setRawSnapshot(sample)
        if (!existing.ok) {
          setStorageError(existing.error)
        }
      }
    } else {
      const empty = {
        ...createEmptySnapshot(),
        plannerSettings: { ...DEFAULT_PLANNER_SETTINGS },
      }
      snapshotRef.current = empty
      setRawSnapshot(empty)
    }
    habitRowsRef.current = []
    habitLogsRef.current = []
    setHabitLogs([])
    setModuleStates(createModuleStates('ready'))
    setLoadError(null)
  }, [])

  const applyModuleData = useCallback(
    (
      key: DashboardModuleKey,
      res: { ok: true; data: unknown } | { ok: false; error: string },
      todayIso: string,
    ) => {
      if (!res.ok) {
        setSingleModuleState(key, { status: 'error', error: res.error })
        return
      }
      const now = new Date()
      if (key === 'subjects') {
        const rows = res.data as Parameters<typeof mapSubjectRow>[0][]
        const mapped = rows.map((row) => mapSubjectRow(row, now))
        setRawSnapshot((prev) => ({ ...prev, subjects: mapped }))
      } else if (key === 'tasks') {
        const rows = res.data as Parameters<typeof mapTaskRow>[0][]
        const mapped = rows.map((row) => mapTaskRow(row, now))
        setRawSnapshot((prev) => ({ ...prev, tasks: mapped }))
      } else if (key === 'schedule') {
        const rows = res.data as Parameters<typeof mapScheduleBlockRow>[0][]
        const mapped = sortScheduleBlocks(rows.map(mapScheduleBlockRow))
        setRawSnapshot((prev) => ({ ...prev, schedule: mapped }))
      } else if (key === 'goals') {
        const rows = res.data as Parameters<typeof mapGoalRow>[0][]
        const mapped = rows.map((row) => mapGoalRow(row, now))
        setRawSnapshot((prev) => ({ ...prev, goals: mapped }))
      } else if (key === 'reminders') {
        const rows = res.data as Parameters<typeof mapReminderRow>[0][]
        const mapped = rows.map((row) => mapReminderRow(row, now))
        setRawSnapshot((prev) => ({ ...prev, reminders: mapped }))
      } else if (key === 'habits') {
        const rows = res.data as HabitRow[]
        habitRowsRef.current = rows
        const mapped = deriveHabitsWithLogs(rows, habitLogsRef.current, todayIso)
        setRawSnapshot((prev) => ({ ...prev, habits: mapped }))
      } else if (key === 'habitLogs') {
        const rows = res.data as Parameters<typeof mapHabitLogRow>[0][]
        const mappedLogs = rows.map(mapHabitLogRow)
        habitLogsRef.current = mappedLogs
        setHabitLogs(mappedLogs)
        if (habitRowsRef.current.length > 0) {
          const derived = deriveHabitsWithLogs(
            habitRowsRef.current,
            mappedLogs,
            todayIso,
          )
          setRawSnapshot((prev) => ({ ...prev, habits: derived }))
        }
      }
      setSingleModuleState(key, { status: 'ready', error: null })
    },
    [setSingleModuleState],
  )

  // Progressive, deduplicated load keyed strictly on primitive `userId` (never `user`
  // object identity or `profile?.display_name`). Reuses `AuthContext.profile` with
  // zero duplicate profile requests and stays StrictMode-safe via LoadCoordinator.
  useEffect(() => {
    if (authLoading || dataMode !== 'live' || !userId || !isConfigured) {
      return
    }

    const todayIso = getLocalIsoDate(new Date())
    const sinceDate = getHabitLogSinceDate()
    const loadKey = `${userId}:${todayIso}:${reloadNonce}`
    const token = coordinatorRef.current.tryStart(loadKey)
    if (token === null) {
      return
    }

    const isStillValid = () =>
      coordinatorRef.current.isCurrent(token) &&
      activeModeRef.current === 'live' &&
      activeUserIdRef.current === userId

    void (async () => {
      // Switching to a different authenticated account clears previous user's
      // local planner queue cache and resets in-memory state safely.
      if (hydratedUserIdRef.current !== userId) {
        if (hydratedUserIdRef.current) {
          clearPlannerQueueCache(hydratedUserIdRef.current)
        }
        hydratedUserIdRef.current = userId
        inFlightKeysRef.current.clear()
        setInFlightCount(0)
        const cachedQueue = loadPlannerQueueCache(userId)
        habitRowsRef.current = []
        habitLogsRef.current = []
        setHabitLogs([])
        const freshShell: DashboardSnapshot = {
          ...createEmptySnapshot(),
          expenses: [],
          weeklyFocus: createZeroWeeklyFocus(),
          suggestions: cachedQueue.suggestions,
          approvedLog: cachedQueue.approvedLog,
          lastPlanGeneratedAt: cachedQueue.lastPlanGeneratedAt,
        }
        snapshotRef.current = freshShell
        setRawSnapshot(freshShell)
      }

      setLoadError(null)
      setModuleStates(createModuleStates('loading'))

      // All 7 independent reads start simultaneously using local session JWT
      // (zero redundant `/auth/v1/user` round-trips; RLS validates every request).
      await runProgressiveBatch<DashboardModuleKey, { ok: true; data: unknown } | { ok: false; error: string }>(
        [
          { key: 'schedule', run: () => listScheduleBlocks(todayIso, 100) },
          { key: 'tasks', run: () => listTasks(250) },
          { key: 'habits', run: () => listHabits(100) },
          {
            key: 'habitLogs',
            run: () => listHabitLogs({ sinceDate, limit: HABIT_LOG_LIMIT }),
          },
          { key: 'subjects', run: () => listSubjects(100) },
          { key: 'goals', run: () => listGoals(100) },
          { key: 'reminders', run: () => listReminders(100) },
        ],
        {
          isCurrent: isStillValid,
          onResult: (key, result) => {
            applyModuleData(key, result, todayIso)
          },
          onError: (key, error) => {
            const message =
              error instanceof Error ? error.message : 'Failed to load data.'
            setSingleModuleState(key, { status: 'error', error: message })
          },
        },
      )

      coordinatorRef.current.finish(token)
    })()
  }, [
    authLoading,
    dataMode,
    userId,
    isConfigured,
    reloadNonce,
    applyModuleData,
    setSingleModuleState,
  ])

  // Clear all user-specific in-memory dashboard & planner state on sign-out
  // or direct user switch (never touches Supabase database records).
  const resetInMemoryUserState = useCallback(() => {
    coordinatorRef.current.invalidate()
    hydratedUserIdRef.current = null
    habitRowsRef.current = []
    habitLogsRef.current = []
    inFlightKeysRef.current.clear()
    setInFlightCount(0)
    setHabitLogs([])
    setLoadError(null)
    setStorageError(null)
    setPlannerNotice(null)
    setDataMode('live')
    setModuleStates(createModuleStates('idle'))
    const emptyShell: DashboardSnapshot = {
      ...createEmptySnapshot(),
      expenses: [],
      weeklyFocus: createZeroWeeklyFocus(),
      plannerSettings: { ...DEFAULT_PLANNER_SETTINGS },
    }
    snapshotRef.current = emptyShell
    setRawSnapshot(emptyShell)
  }, [])

  useEffect(() => subscribeSignOut(resetInMemoryUserState), [subscribeSignOut, resetInMemoryUserState])

  const retryModule = useCallback(
    (key: DashboardModuleKey) => {
      if (!isLiveDb || !userId) return
      const reqKey = `retry-module:${key}`
      if (!acquireKey(reqKey)) return
      const targetUserId = userId
      const todayIso = getLocalIsoDate(new Date())
      const sinceDate = getHabitLogSinceDate()

      setSingleModuleState(key, { status: 'loading', error: null })

      void (async () => {
        try {
          let result: { ok: true; data: unknown } | { ok: false; error: string }
          switch (key) {
            case 'subjects':
              result = await listSubjects(100)
              break
            case 'tasks':
              result = await listTasks(250)
              break
            case 'schedule':
              result = await listScheduleBlocks(todayIso, 100)
              break
            case 'goals':
              result = await listGoals(100)
              break
            case 'reminders':
              result = await listReminders(100)
              break
            case 'habits':
              result = await listHabits(100)
              break
            case 'habitLogs':
              result = await listHabitLogs({ sinceDate, limit: HABIT_LOG_LIMIT })
              break
          }
          if (
            activeModeRef.current === 'live' &&
            activeUserIdRef.current === targetUserId
          ) {
            applyModuleData(key, result, todayIso)
          }
        } catch (err) {
          if (
            activeModeRef.current === 'live' &&
            activeUserIdRef.current === targetUserId
          ) {
            setSingleModuleState(key, {
              status: 'error',
              error: err instanceof Error ? err.message : 'Retry failed.',
            })
          }
        } finally {
          releaseKey(reqKey)
        }
      })()
    },
    [isLiveDb, userId, acquireKey, releaseKey, applyModuleData, setSingleModuleState],
  )

  const plannerSettings = useMemo(
    () => normalizePlannerSettings(snapshot.plannerSettings),
    [snapshot.plannerSettings],
  )

  const currentPlan = useMemo(
    () =>
      generateSmartPlan({
        tasks: snapshot.tasks,
        schedule: snapshot.schedule,
        settings: plannerSettings,
        focusTargetMinutes: snapshot.dailyFocusTargetMinutes,
        generatedAtIso: snapshot.lastPlanGeneratedAt ?? '',
      }),
    [
      snapshot.tasks,
      snapshot.schedule,
      snapshot.dailyFocusTargetMinutes,
      snapshot.lastPlanGeneratedAt,
      plannerSettings,
    ],
  )

  const conflicts = currentPlan.conflicts

  const retryLoad = useCallback(() => {
    coordinatorRef.current.invalidate()
    setReloadNonce((n) => n + 1)
  }, [])

  const switchDataMode = useCallback(
    (mode: DataSourceMode) => {
      coordinatorRef.current.invalidate()
      setPlannerNotice(null)
      setStorageError(null)
      setLoadError(null)
      setDataMode(mode)
      if (mode === 'sample' || mode === 'empty') {
        loadLocalPreview(mode)
      } else {
        hydratedUserIdRef.current = null
        setReloadNonce((n) => n + 1)
      }
    },
    [loadLocalPreview],
  )

  const resetSampleData = useCallback(() => {
    coordinatorRef.current.invalidate()
    setStorageError(null)
    setLoadError(null)
    setPlannerNotice(null)
    setDataMode('sample')
    habitRowsRef.current = []
    habitLogsRef.current = []
    setHabitLogs([])
    const sample = {
      ...createSampleSnapshot(),
      plannerSettings: { ...DEFAULT_PLANNER_SETTINGS },
    }
    snapshotRef.current = sample
    setRawSnapshot(sample)
    setModuleStates(createModuleStates('ready'))
    const saveResult = savePreviewState({ mode: 'sample', snapshot: sample })
    if (!saveResult.ok) {
      setStorageError(saveResult.error)
    }
  }, [])

  // ---------------------------------------------------------------------------
  // TASKS CRUD
  // ---------------------------------------------------------------------------
  const toggleTaskCompletion = useCallback(
    (taskId: string) => {
      const target = snapshotRef.current.tasks.find((t) => t.id === taskId)
      if (!target) return
      const nextStatus = target.status === 'completed' ? 'pending' : 'completed'

      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          tasks: prev.tasks.map((task) =>
            task.id === taskId ? { ...task, status: nextStatus } : task,
          ),
        }))
        return
      }

      const key = `task-toggle:${taskId}`
      if (!acquireKey(key)) return
      void (async () => {
        try {
          const result = await updateTaskDb(taskId, { status: nextStatus })
          if (!result.ok) {
            setStorageError(result.error)
            return
          }
          const mapped = mapTaskRow(result.data)
          applyLiveStateOnly((prev) => ({
            ...prev,
            tasks: prev.tasks.map((task) => (task.id === taskId ? mapped : task)),
          }))
        } finally {
          releaseKey(key)
        }
      })()
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, applyLiveStateOnly, commitPreviewSnapshot],
  )

  const addQuickTask = useCallback(
    async (input: AddTaskInput): Promise<ActionResult> => {
      const cleanTitle = input.title.trim()
      if (cleanTitle.length < 3) {
        return { ok: false, error: 'Task title must be at least 3 characters.' }
      }
      if (
        !Number.isFinite(input.estimatedMinutes) ||
        input.estimatedMinutes < 5 ||
        input.estimatedMinutes > 480
      ) {
        return {
          ok: false,
          error: 'Estimated time must be between 5 and 480 minutes.',
        }
      }
      const cleanMinutes = Math.round(input.estimatedMinutes)
      const cleanDueLabel = input.dueLabel?.trim() || 'Today'

      const todayIso = getLocalIsoDate(new Date())
      let inferredDate = input.dueDate?.trim() || null
      if (!inferredDate) {
        if (cleanDueLabel === 'Today') inferredDate = todayIso
        else if (cleanDueLabel === 'Tomorrow') {
          const d = new Date()
          d.setDate(d.getDate() + 1)
          inferredDate = getLocalIsoDate(d)
        } else if (cleanDueLabel === 'This week') {
          const d = new Date()
          d.setDate(d.getDate() + 4)
          inferredDate = getLocalIsoDate(d)
        } else if (cleanDueLabel === 'Overdue') {
          const d = new Date()
          d.setDate(d.getDate() - 1)
          inferredDate = getLocalIsoDate(d)
        }
      }

      const canonicalDueAt = buildCanonicalDueAt({
        dueAt: input.dueAt,
        dueDate: inferredDate,
        dueTime: input.dueTime,
      })

      if (!isLiveDb) {
        const newTask: TaskItem = {
          id: createUniqueId('task-local'),
          title: cleanTitle,
          subject: input.subject.trim() || 'General',
          description: input.description?.trim() || undefined,
          priority: input.priority,
          status: 'pending',
          dueLabel: cleanDueLabel,
          dueAt: canonicalDueAt ?? undefined,
          dueDate: input.dueDate?.trim() || undefined,
          dueTime: input.dueTime?.trim() || undefined,
          estimatedMinutes: cleanMinutes,
          isPreview: true,
        }
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          tasks: [newTask, ...prev.tasks],
        }))
        return { ok: true }
      }

      const key = 'task-create'
      if (!acquireKey(key)) {
        return { ok: false, error: 'Saving previous task — please wait a moment.' }
      }
      try {
        const matchedSubject = snapshotRef.current.subjects.find(
          (s) => s.code.toLowerCase() === input.subject.trim().toLowerCase(),
        )
        const result = await createTask({
          title: cleanTitle,
          subjectLabel: input.subject.trim() || 'General',
          subjectId: matchedSubject?.id ?? null,
          description: input.description?.trim() || null,
          priority: input.priority,
          dueAt: canonicalDueAt,
          estimatedMinutes: cleanMinutes,
        })
        if (!result.ok) {
          return { ok: false, error: result.error }
        }
        const mapped = mapTaskRow(result.data)
        applyLiveStateOnly((prev) => ({
          ...prev,
          tasks: [mapped, ...prev.tasks],
        }))
        return { ok: true }
      } finally {
        releaseKey(key)
      }
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, applyLiveStateOnly, commitPreviewSnapshot],
  )

  const updateTask = useCallback(
    async (taskId: string, input: UpdateTaskFormInput): Promise<ActionResult> => {
      const cleanTitle = input.title.trim()
      if (cleanTitle.length < 3) {
        return { ok: false, error: 'Task title must be at least 3 characters.' }
      }
      if (
        input.estimatedMinutes !== undefined &&
        (!Number.isFinite(input.estimatedMinutes) ||
          input.estimatedMinutes < 5 ||
          input.estimatedMinutes > 480)
      ) {
        return {
          ok: false,
          error: 'Estimated time must be between 5 and 480 minutes.',
        }
      }

      const existing = snapshotRef.current.tasks.find((t) => t.id === taskId)
      if (!existing) {
        return { ok: false, error: 'Task not found.' }
      }

      const cleanDescription =
        input.description !== undefined ? input.description.trim() : existing.description
      const cleanSubject =
        input.subject !== undefined
          ? input.subject.trim() || 'General'
          : existing.subject
      const cleanMinutes =
        input.estimatedMinutes !== undefined
          ? Math.round(input.estimatedMinutes)
          : existing.estimatedMinutes

      // Compute canonical `due_at` from updated date/time (or null when explicitly cleared).
      const canonicalDueAt =
        input.dueAt !== undefined
          ? input.dueAt
          : input.dueDate === null
            ? null
            : input.dueDate !== undefined
              ? buildCanonicalDueAt({
                  dueDate: input.dueDate,
                  dueTime: input.dueTime ?? undefined,
                })
              : existing.dueAt ?? null

      if (!isLiveDb) {
        const updatedLocal: TaskItem = {
          ...existing,
          title: cleanTitle,
          description: cleanDescription || undefined,
          subject: cleanSubject,
          priority: input.priority,
          status: input.status,
          estimatedMinutes: cleanMinutes,
          dueAt: canonicalDueAt ?? undefined,
          dueDate:
            input.dueDate === null
              ? undefined
              : input.dueDate !== undefined
                ? input.dueDate || undefined
                : existing.dueDate,
          dueTime:
            input.dueDate === null || input.dueTime === null
              ? undefined
              : input.dueTime !== undefined
                ? input.dueTime || undefined
                : existing.dueTime,
          dueLabel:
            input.dueDate === null
              ? 'No deadline'
              : input.dueDate
                ? input.dueDate
                : existing.dueLabel,
        }
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          tasks: prev.tasks.map((task) => (task.id === taskId ? updatedLocal : task)),
        }))
        return { ok: true }
      }

      const key = `task-update:${taskId}`
      if (!acquireKey(key)) {
        return { ok: false, error: 'Already updating this task — please wait.' }
      }
      try {
        const matchedSubject = snapshotRef.current.subjects.find(
          (s) => s.code.toLowerCase() === cleanSubject.toLowerCase(),
        )
        const result = await updateTaskDb(taskId, {
          title: cleanTitle,
          description: cleanDescription || null,
          subjectLabel: cleanSubject,
          subjectId: matchedSubject?.id ?? null,
          priority: input.priority,
          status: input.status,
          dueAt: canonicalDueAt,
          estimatedMinutes: cleanMinutes,
        })
        if (!result.ok) {
          return { ok: false, error: result.error }
        }
        const mapped = mapTaskRow(result.data)
        // Pure React state refresh from Supabase response — zero localStorage write.
        applyLiveStateOnly((prev) => ({
          ...prev,
          tasks: prev.tasks.map((task) => (task.id === taskId ? mapped : task)),
        }))
        return { ok: true }
      } finally {
        releaseKey(key)
      }
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, applyLiveStateOnly, commitPreviewSnapshot],
  )

  const deleteTask = useCallback(
    async (taskId: string): Promise<ActionResult> => {
      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          tasks: prev.tasks.filter((task) => task.id !== taskId),
          suggestions: prev.suggestions.filter(
            (item) => !(item.status === 'pending' && item.targetTaskId === taskId),
          ),
        }))
        return { ok: true }
      }

      const key = `task-delete:${taskId}`
      if (!acquireKey(key)) {
        return { ok: false, error: 'Already deleting this task — please wait.' }
      }
      try {
        const result = await deleteTaskDb(taskId)
        if (!result.ok) {
          setStorageError(result.error)
          return { ok: false, error: result.error }
        }
        // Pure React state refresh from Supabase deletion — zero localStorage write.
        applyLiveStateOnly((prev) => ({
          ...prev,
          tasks: prev.tasks.filter((task) => task.id !== taskId),
          suggestions: prev.suggestions.filter(
            (item) => !(item.status === 'pending' && item.targetTaskId === taskId),
          ),
        }))
        return { ok: true }
      } finally {
        releaseKey(key)
      }
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, applyLiveStateOnly, commitPreviewSnapshot],
  )

  // ---------------------------------------------------------------------------
  // HABITS & HABIT_LOGS CRUD
  // ---------------------------------------------------------------------------
  const toggleHabitToday = useCallback(
    (habitId: string) => {
      const target = snapshotRef.current.habits.find((h) => h.id === habitId)
      if (!target) return
      const nextCompleted = !target.completedToday

      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          habits: prev.habits.map((habit) => {
            if (habit.id !== habitId) return habit
            return {
              ...habit,
              completedToday: nextCompleted,
              streakDays: nextCompleted
                ? habit.streakDays + 1
                : Math.max(0, habit.streakDays - 1),
            }
          }),
        }))
        return
      }

      const key = `habit-toggle:${habitId}`
      if (!acquireKey(key)) return
      const todayIso = getLocalIsoDate(new Date())

      void (async () => {
        try {
          let nextLogs: HabitLogItem[]
          if (nextCompleted) {
            const logRes = await upsertHabitLog({
              habitId,
              completedDate: todayIso,
              status: 'completed',
              completedAt: new Date().toISOString(),
            })
            if (!logRes.ok) {
              setStorageError(logRes.error)
              return
            }
            const mappedLog = mapHabitLogRow(logRes.data)
            nextLogs = [
              mappedLog,
              ...habitLogsRef.current.filter(
                (l) => !(l.habitId === habitId && l.completedDate === todayIso),
              ),
            ]
          } else {
            const delRes = await deleteHabitLogForDate(habitId, todayIso)
            if (!delRes.ok) {
              setStorageError(delRes.error)
              return
            }
            nextLogs = habitLogsRef.current.filter(
              (l) => !(l.habitId === habitId && l.completedDate === todayIso),
            )
          }

          const habitLogsForThis = nextLogs.filter((l) => l.habitId === habitId)
          const stats = computeHabitStreak(habitLogsForThis, todayIso)
          const habitRes = await updateHabitDb(habitId, {
            completedToday: stats.completedToday,
            streakDays: stats.streakDays,
            lastCompletedDate: stats.lastCompletedDate ?? null,
          })
          if (!habitRes.ok) {
            setStorageError(habitRes.error)
            return
          }

          habitRowsRef.current = habitRowsRef.current.map((r) =>
            r.id === habitId ? habitRes.data : r,
          )
          habitLogsRef.current = nextLogs
          setHabitLogs(nextLogs)
          const updatedHabit = mapHabitRow(habitRes.data, habitLogsForThis, todayIso)
          commitLiveSnapshot((prev) => ({
            ...prev,
            habits: prev.habits.map((h) => (h.id === habitId ? updatedHabit : h)),
          }))
        } finally {
          releaseKey(key)
        }
      })()
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const addHabit = useCallback(
    async (input: AddHabitInput): Promise<ActionResult> => {
      const cleanTitle = input.title.trim()
      if (cleanTitle.length < 2) {
        return { ok: false, error: 'Habit title must be at least 2 characters.' }
      }
      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          habits: [
            ...prev.habits,
            {
              id: createUniqueId('hab-local'),
              title: cleanTitle,
              category: input.category,
              targetLabel: input.targetLabel.trim() || 'Daily',
              streakDays: 0,
              completedToday: false,
              isActive: true,
            },
          ],
        }))
        return { ok: true }
      }
      const key = 'habit-create'
      if (!acquireKey(key)) return { ok: false, error: 'Saving previous habit…' }
      try {
        const res = await createHabit({
          title: cleanTitle,
          category: input.category,
          targetLabel: input.targetLabel,
        })
        if (!res.ok) return { ok: false, error: res.error }
        habitRowsRef.current = [...habitRowsRef.current, res.data]
        const mapped = mapHabitRow(res.data, [], getLocalIsoDate(new Date()))
        commitLiveSnapshot((prev) => ({
          ...prev,
          habits: [...prev.habits, mapped],
        }))
        return { ok: true }
      } finally {
        releaseKey(key)
      }
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const deleteHabit = useCallback(
    (habitId: string) => {
      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          habits: prev.habits.filter((h) => h.id !== habitId),
        }))
        return
      }
      const key = `habit-delete:${habitId}`
      if (!acquireKey(key)) return
      void (async () => {
        try {
          const res = await deleteHabitDb(habitId)
          if (!res.ok) {
            setStorageError(res.error)
            return
          }
          habitRowsRef.current = habitRowsRef.current.filter((r) => r.id !== habitId)
          habitLogsRef.current = habitLogsRef.current.filter((l) => l.habitId !== habitId)
          setHabitLogs(habitLogsRef.current)
          commitLiveSnapshot((prev) => ({
            ...prev,
            habits: prev.habits.filter((h) => h.id !== habitId),
          }))
        } finally {
          releaseKey(key)
        }
      })()
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  // ---------------------------------------------------------------------------
  // GOALS CRUD
  // ---------------------------------------------------------------------------
  const addGoal = useCallback(
    async (input: AddGoalInput): Promise<ActionResult> => {
      const cleanTitle = input.title.trim()
      if (cleanTitle.length < 3) {
        return { ok: false, error: 'Goal title must be at least 3 characters.' }
      }
      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          goals: [
            {
              id: createUniqueId('goal-local'),
              title: cleanTitle,
              scope: input.scope,
              status: 'active',
              progressPercent: Math.max(0, Math.min(100, Math.round(input.progressPercent ?? 0))),
              targetLabel: input.targetLabel.trim() || 'Target',
              dueLabel: input.dueDate || 'Ongoing',
              dueDate: input.dueDate || undefined,
            },
            ...prev.goals,
          ],
        }))
        return { ok: true }
      }
      const key = 'goal-create'
      if (!acquireKey(key)) return { ok: false, error: 'Saving previous goal…' }
      try {
        const res = await createGoal({
          title: cleanTitle,
          scope: input.scope,
          targetLabel: input.targetLabel,
          dueDate: input.dueDate || null,
          progressPercent: input.progressPercent ?? 0,
        })
        if (!res.ok) return { ok: false, error: res.error }
        const mapped = mapGoalRow(res.data)
        commitLiveSnapshot((prev) => ({
          ...prev,
          goals: [mapped, ...prev.goals],
        }))
        return { ok: true }
      } finally {
        releaseKey(key)
      }
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const updateGoalProgress = useCallback(
    (goalId: string, progressPercent: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(progressPercent)))
      const nextStatus = clamped >= 100 ? 'completed' : 'active'

      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          goals: prev.goals.map((g) =>
            g.id === goalId ? { ...g, progressPercent: clamped, status: nextStatus } : g,
          ),
        }))
        return
      }
      const key = `goal-update:${goalId}`
      if (!acquireKey(key)) return
      void (async () => {
        try {
          const res = await updateGoalDb(goalId, {
            progressPercent: clamped,
            status: nextStatus,
          })
          if (!res.ok) {
            setStorageError(res.error)
            return
          }
          const mapped = mapGoalRow(res.data)
          commitLiveSnapshot((prev) => ({
            ...prev,
            goals: prev.goals.map((g) => (g.id === goalId ? mapped : g)),
          }))
        } finally {
          releaseKey(key)
        }
      })()
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const deleteGoal = useCallback(
    (goalId: string) => {
      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          goals: prev.goals.filter((g) => g.id !== goalId),
        }))
        return
      }
      const key = `goal-delete:${goalId}`
      if (!acquireKey(key)) return
      void (async () => {
        try {
          const res = await deleteGoalDb(goalId)
          if (!res.ok) {
            setStorageError(res.error)
            return
          }
          commitLiveSnapshot((prev) => ({
            ...prev,
            goals: prev.goals.filter((g) => g.id !== goalId),
          }))
        } finally {
          releaseKey(key)
        }
      })()
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  // ---------------------------------------------------------------------------
  // SUBJECTS CRUD
  // ---------------------------------------------------------------------------
  const addSubject = useCallback(
    async (input: AddSubjectInput): Promise<ActionResult> => {
      const cleanCode = input.code.trim().toUpperCase()
      const cleanName = input.name.trim()
      if (!cleanCode || !cleanName) {
        return { ok: false, error: 'Subject code and name are required.' }
      }
      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          subjects: [
            ...prev.subjects,
            {
              id: createUniqueId('sub-local'),
              code: cleanCode,
              name: cleanName,
              credits: Math.max(0, Math.min(30, Math.round(input.credits))),
              attendancePercent: Math.max(
                0,
                Math.min(100, Math.round(input.attendancePercent ?? 100)),
              ),
              nextMilestone: input.nextMilestone?.trim() || 'No milestone',
              milestoneDate: input.milestoneDate || undefined,
              daysUntilMilestone: 0,
              accentColor: input.accentColor ?? '#7c8cff',
            },
          ],
        }))
        return { ok: true }
      }
      const key = 'subject-create'
      if (!acquireKey(key)) return { ok: false, error: 'Saving previous subject…' }
      try {
        const res = await createSubject({
          code: cleanCode,
          name: cleanName,
          credits: Math.max(0, Math.min(30, Math.round(input.credits))),
          attendancePercent: Math.max(
            0,
            Math.min(100, Math.round(input.attendancePercent ?? 100)),
          ),
          nextMilestone: input.nextMilestone || null,
          milestoneDate: input.milestoneDate || null,
          accentColor: input.accentColor ?? '#7c8cff',
        })
        if (!res.ok) return { ok: false, error: res.error }
        const mapped = mapSubjectRow(res.data)
        commitLiveSnapshot((prev) => ({
          ...prev,
          subjects: [...prev.subjects, mapped].sort((a, b) =>
            a.code.localeCompare(b.code),
          ),
        }))
        return { ok: true }
      } finally {
        releaseKey(key)
      }
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const deleteSubject = useCallback(
    (subjectId: string) => {
      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          subjects: prev.subjects.filter((s) => s.id !== subjectId),
        }))
        return
      }
      const key = `subject-delete:${subjectId}`
      if (!acquireKey(key)) return
      void (async () => {
        try {
          const res = await deleteSubjectDb(subjectId)
          if (!res.ok) {
            setStorageError(res.error)
            return
          }
          commitLiveSnapshot((prev) => ({
            ...prev,
            subjects: prev.subjects.filter((s) => s.id !== subjectId),
          }))
        } finally {
          releaseKey(key)
        }
      })()
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  // ---------------------------------------------------------------------------
  // REMINDERS CRUD
  // ---------------------------------------------------------------------------
  const addReminder = useCallback(
    async (input: AddReminderInput): Promise<ActionResult> => {
      const cleanTitle = input.title.trim()
      if (cleanTitle.length < 2) {
        return { ok: false, error: 'Reminder title must be at least 2 characters.' }
      }
      const parsed = new Date(input.triggerAt)
      if (Number.isNaN(parsed.getTime())) {
        return { ok: false, error: 'Choose a valid reminder date and time.' }
      }
      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          reminders: [
            ...prev.reminders,
            {
              id: createUniqueId('rem-local'),
              title: cleanTitle,
              triggerLabel: parsed.toLocaleString(),
              triggerAt: parsed.toISOString(),
              channel: input.channel,
              relatedModule: input.relatedModule,
              priority: input.priority,
              status: 'scheduled',
            },
          ],
        }))
        return { ok: true }
      }
      const key = 'reminder-create'
      if (!acquireKey(key)) return { ok: false, error: 'Saving previous reminder…' }
      try {
        const res = await createReminder({
          title: cleanTitle,
          triggerAt: parsed.toISOString(),
          channel: input.channel,
          relatedModule: input.relatedModule,
          priority: input.priority,
        })
        if (!res.ok) return { ok: false, error: res.error }
        const mapped = mapReminderRow(res.data)
        commitLiveSnapshot((prev) => ({
          ...prev,
          reminders: [...prev.reminders, mapped],
        }))
        return { ok: true }
      } finally {
        releaseKey(key)
      }
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const dismissReminder = useCallback(
    (reminderId: string) => {
      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          reminders: prev.reminders.map((r) =>
            r.id === reminderId ? { ...r, status: 'dismissed' } : r,
          ),
        }))
        return
      }
      const key = `reminder-dismiss:${reminderId}`
      if (!acquireKey(key)) return
      void (async () => {
        try {
          const res = await updateReminderDb(reminderId, { status: 'dismissed' })
          if (!res.ok) {
            setStorageError(res.error)
            return
          }
          const mapped = mapReminderRow(res.data)
          commitLiveSnapshot((prev) => ({
            ...prev,
            reminders: prev.reminders.map((r) => (r.id === reminderId ? mapped : r)),
          }))
        } finally {
          releaseKey(key)
        }
      })()
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const deleteReminder = useCallback(
    (reminderId: string) => {
      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          reminders: prev.reminders.filter((r) => r.id !== reminderId),
        }))
        return
      }
      const key = `reminder-delete:${reminderId}`
      if (!acquireKey(key)) return
      void (async () => {
        try {
          const res = await deleteReminderDb(reminderId)
          if (!res.ok) {
            setStorageError(res.error)
            return
          }
          commitLiveSnapshot((prev) => ({
            ...prev,
            reminders: prev.reminders.filter((r) => r.id !== reminderId),
          }))
        } finally {
          releaseKey(key)
        }
      })()
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  // ---------------------------------------------------------------------------
  // SCHEDULE_BLOCKS CRUD
  // ---------------------------------------------------------------------------
  const addScheduleBlock = useCallback(
    async (input: AddScheduleBlockInput): Promise<ActionResult> => {
      const cleanTitle = input.title.trim()
      if (cleanTitle.length < 2) {
        return { ok: false, error: 'Block title must be at least 2 characters.' }
      }
      const check = validateTimeWindow(input.startMinutes, input.endMinutes, undefined, 5)
      if (!check.isValid) {
        return { ok: false, error: check.errors[0] }
      }
      const todayIso = getLocalIsoDate(new Date())

      if (!isLiveDb) {
        const newBlock: ScheduleBlock = {
          id: createUniqueId('blk-local'),
          title: cleanTitle,
          subject: input.subject?.trim() || undefined,
          location: input.location?.trim() || undefined,
          blockDate: todayIso,
          startMinutes: Math.round(input.startMinutes),
          endMinutes: Math.round(input.endMinutes),
          category: input.category,
          completed: false,
          isFixed: input.isFixed,
        }
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          schedule: sortScheduleBlocks([...prev.schedule, newBlock]),
        }))
        setPlannerNotice(
          `Added "${cleanTitle}". Regenerate the plan to analyze overlaps and open slots.`,
        )
        return { ok: true }
      }

      const key = 'block-create'
      if (!acquireKey(key)) return { ok: false, error: 'Saving previous block…' }
      try {
        const matchedSubject = snapshotRef.current.subjects.find(
          (s) => s.code.toLowerCase() === (input.subject ?? '').trim().toLowerCase(),
        )
        const res = await createScheduleBlockDb({
          title: cleanTitle,
          subjectLabel: input.subject?.trim() || null,
          subjectId: matchedSubject?.id ?? null,
          location: input.location?.trim() || null,
          blockDate: todayIso,
          startMinutes: input.startMinutes,
          endMinutes: input.endMinutes,
          category: input.category,
          isFixed: input.isFixed ?? false,
        })
        if (!res.ok) return { ok: false, error: res.error }
        const mapped = mapScheduleBlockRow(res.data)
        commitLiveSnapshot((prev) => ({
          ...prev,
          schedule: sortScheduleBlocks([...prev.schedule, mapped]),
        }))
        setPlannerNotice(
          `Saved "${cleanTitle}" to Supabase. Regenerate the plan to analyze overlaps and open slots.`,
        )
        return { ok: true }
      } finally {
        releaseKey(key)
      }
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const deleteScheduleBlock = useCallback(
    (blockId: string) => {
      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          schedule: prev.schedule.filter((block) => block.id !== blockId),
          suggestions: prev.suggestions.filter(
            (item) => !(item.status === 'pending' && item.targetBlockId === blockId),
          ),
        }))
        return
      }
      const key = `block-delete:${blockId}`
      if (!acquireKey(key)) return
      void (async () => {
        try {
          const res = await deleteScheduleBlockDb(blockId)
          if (!res.ok) {
            setStorageError(res.error)
            return
          }
          commitLiveSnapshot((prev) => ({
            ...prev,
            schedule: prev.schedule.filter((block) => block.id !== blockId),
            suggestions: prev.suggestions.filter(
              (item) => !(item.status === 'pending' && item.targetBlockId === blockId),
            ),
          }))
        } finally {
          releaseKey(key)
        }
      })()
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const toggleBlockFixed = useCallback(
    (blockId: string) => {
      const target = snapshotRef.current.schedule.find((b) => b.id === blockId)
      if (!target) return
      const nextFixed = !isBlockFixed(target)

      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          schedule: prev.schedule.map((block) =>
            block.id === blockId ? { ...block, isFixed: nextFixed } : block,
          ),
        }))
        return
      }
      const key = `block-lock:${blockId}`
      if (!acquireKey(key)) return
      void (async () => {
        try {
          const res = await updateScheduleBlockDb(blockId, { isFixed: nextFixed })
          if (!res.ok) {
            setStorageError(res.error)
            return
          }
          const mapped = mapScheduleBlockRow(res.data)
          commitLiveSnapshot((prev) => ({
            ...prev,
            schedule: prev.schedule.map((block) => (block.id === blockId ? mapped : block)),
          }))
        } finally {
          releaseKey(key)
        }
      })()
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  // ---------------------------------------------------------------------------
  // PROFILES (PLANNER SETTINGS)
  // ---------------------------------------------------------------------------
  const updatePlannerSettings = useCallback(
    async (next: PlannerSettings): Promise<ActionResult> => {
      const check = validatePlannerSettings(next)
      if (!check.ok) return check

      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (prev) => ({
          ...prev,
          plannerSettings: check.settings,
        }))
        setPlannerNotice(
          'Working hours and break rules saved locally. Regenerate plan to refresh proposals.',
        )
        return { ok: true }
      }

      const key = 'profile-planner-settings'
      if (!acquireKey(key)) return { ok: false, error: 'Saving previous settings…' }
      try {
        const res = await updateMyProfile({
          planner_work_start_minutes: check.settings.workStartMinutes,
          planner_work_end_minutes: check.settings.workEndMinutes,
          planner_break_duration_minutes: check.settings.breakDurationMinutes,
          planner_min_slot_minutes: check.settings.minSlotMinutes,
          planner_auto_insert_breaks: check.settings.autoInsertBreaks,
          planner_respect_past_time: check.settings.respectPastTime,
        })
        if (!res.ok) return { ok: false, error: res.error }
        // Keep AuthContext cached profile synchronized with zero extra fetches.
        updateCachedProfile({
          ...res.data,
          monthly_budget_limit: Number(res.data.monthly_budget_limit),
        })
        setPlannerNotice(
          'Working hours and break rules saved to your Supabase profile. Regenerate plan to refresh proposals.',
        )
        return { ok: true }
      } finally {
        releaseKey(key)
      }
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitPreviewSnapshot, updateCachedProfile],
  )

  // ---------------------------------------------------------------------------
  // SMART PLANNER (STRICT APPROVAL GATE PRESERVED)
  // ---------------------------------------------------------------------------
  const regeneratePlan = useCallback(() => {
    const timestamp = new Date().toISOString()
    const prev = snapshotRef.current
    const settings = normalizePlannerSettings(prev.plannerSettings)
    const freshPlan = generateSmartPlan({
      tasks: prev.tasks,
      schedule: prev.schedule,
      settings,
      focusTargetMinutes: prev.dailyFocusTargetMinutes,
      generatedAtIso: timestamp,
    })

    const freshIds = new Set(freshPlan.suggestions.map((item) => item.id))
    const historical = prev.suggestions.filter(
      (item) => item.status !== 'pending' && !freshIds.has(item.id),
    )

    const mergedSuggestions: PlannerSuggestion[] = [
      ...freshPlan.suggestions,
      ...historical.slice(0, 12),
    ]

    const updater = (cur: DashboardSnapshot): DashboardSnapshot => ({
      ...cur,
      suggestions: mergedSuggestions,
      lastPlanGeneratedAt: timestamp,
    })

    if (isLiveDb) {
      commitLiveSnapshot(updater)
    } else {
      commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', updater)
    }

    const generatedCount = freshPlan.suggestions.length
    const unfitCount = freshPlan.unscheduledTasks.length
    if (generatedCount === 0 && unfitCount === 0) {
      setPlannerNotice('Plan regenerated: no pending conflicts or unscheduled tasks found.')
    } else if (unfitCount > 0) {
      setPlannerNotice(
        `Plan regenerated: ${generatedCount} proposal${generatedCount === 1 ? '' : 's'} ready for review; ${unfitCount} task${unfitCount === 1 ? '' : 's'} could not fit into available time.`,
      )
    } else {
      setPlannerNotice(
        `Plan regenerated: ${generatedCount} proposal${generatedCount === 1 ? '' : 's'} waiting for your approval. Your schedule has not been modified.`,
      )
    }
  }, [isLiveDb, dataMode, commitLiveSnapshot, commitPreviewSnapshot])

  const acceptSuggestion = useCallback(
    async (suggestionId: string): Promise<ActionResult> => {
      const prev = snapshotRef.current
      const suggestion = prev.suggestions.find((item) => item.id === suggestionId)
      if (!suggestion) {
        return { ok: false, error: 'Suggestion not found.' }
      }
      const settings = normalizePlannerSettings(prev.plannerSettings)
      const applied = applyApprovedSuggestionToSchedule(
        suggestion,
        prev.schedule,
        prev.tasks,
        settings,
      )
      if (!applied.ok) {
        return applied
      }

      if (!isLiveDb) {
        commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', (cur) => ({
          ...cur,
          schedule: applied.nextSchedule,
          suggestions: cur.suggestions.map((item) =>
            item.id === suggestionId ? { ...item, status: 'approved' } : item,
          ),
          approvedLog: [applied.logEntry, ...cur.approvedLog].slice(0, 8),
        }))
        setPlannerNotice('Suggestion approved and applied to your schedule.')
        return { ok: true }
      }

      const key = `suggestion-accept:${suggestionId}`
      if (!acquireKey(key)) {
        return { ok: false, error: 'Approving this suggestion — please wait.' }
      }

      try {
        const todayIso = getLocalIsoDate(new Date())

        if (suggestion.type === 'resolve_conflict' && suggestion.targetBlockId) {
          const res = await updateScheduleBlockDb(suggestion.targetBlockId, {
            startMinutes: suggestion.proposedStartMinutes,
            endMinutes: suggestion.proposedEndMinutes,
          })
          if (!res.ok) return { ok: false, error: res.error }
          const mapped = mapScheduleBlockRow(res.data)
          commitLiveSnapshot((cur) => ({
            ...cur,
            schedule: sortScheduleBlocks(
              cur.schedule.map((b) => (b.id === mapped.id ? mapped : b)),
            ),
            suggestions: cur.suggestions.map((item) =>
              item.id === suggestionId ? { ...item, status: 'approved' } : item,
            ),
            approvedLog: [applied.logEntry, ...cur.approvedLog].slice(0, 8),
          }))
        } else if (suggestion.type === 'reschedule_task' && suggestion.targetTaskId) {
          const linkedTask = prev.tasks.find((t) => t.id === suggestion.targetTaskId)
          if (!linkedTask) return { ok: false, error: 'The linked task no longer exists.' }
          const res = await createScheduleBlockDb({
            title: linkedTask.title,
            subjectLabel: linkedTask.subject,
            subjectId: linkedTask.subjectId ?? null,
            linkedTaskId: linkedTask.id,
            location: 'Planned focus block',
            blockDate: todayIso,
            startMinutes: suggestion.proposedStartMinutes,
            endMinutes: suggestion.proposedEndMinutes,
            category: 'study',
            completed: false,
            isFixed: false,
            isPlannerGenerated: true,
          })
          if (!res.ok) return { ok: false, error: res.error }
          const mapped = mapScheduleBlockRow(res.data)
          commitLiveSnapshot((cur) => ({
            ...cur,
            schedule: sortScheduleBlocks([...cur.schedule, mapped]),
            suggestions: cur.suggestions.map((item) =>
              item.id === suggestionId ? { ...item, status: 'approved' } : item,
            ),
            approvedLog: [applied.logEntry, ...cur.approvedLog].slice(0, 8),
          }))
        } else {
          const res = await createScheduleBlockDb({
            title: suggestion.title,
            blockDate: todayIso,
            startMinutes: suggestion.proposedStartMinutes,
            endMinutes: suggestion.proposedEndMinutes,
            category: 'break',
            completed: false,
            isFixed: false,
            isPlannerGenerated: true,
          })
          if (!res.ok) return { ok: false, error: res.error }
          const mapped = mapScheduleBlockRow(res.data)
          commitLiveSnapshot((cur) => ({
            ...cur,
            schedule: sortScheduleBlocks([...cur.schedule, mapped]),
            suggestions: cur.suggestions.map((item) =>
              item.id === suggestionId ? { ...item, status: 'approved' } : item,
            ),
            approvedLog: [applied.logEntry, ...cur.approvedLog].slice(0, 8),
          }))
        }

        setPlannerNotice('Suggestion approved and saved to Supabase schedule_blocks.')
        return { ok: true }
      } finally {
        releaseKey(key)
      }
    },
    [isLiveDb, dataMode, acquireKey, releaseKey, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const rejectSuggestion = useCallback(
    (suggestionId: string) => {
      const updater = (prev: DashboardSnapshot): DashboardSnapshot => ({
        ...prev,
        suggestions: prev.suggestions.map((item) =>
          item.id === suggestionId ? { ...item, status: 'dismissed' } : item,
        ),
      })
      if (isLiveDb) commitLiveSnapshot(updater)
      else commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', updater)
      setPlannerNotice('Suggestion rejected. Your schedule was not changed.')
    },
    [isLiveDb, dataMode, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const restoreSuggestion = useCallback(
    (suggestionId: string) => {
      const updater = (prev: DashboardSnapshot): DashboardSnapshot => {
        const target = prev.suggestions.find(
          (item) => item.id === suggestionId && item.status === 'dismissed',
        )
        if (!target) return prev
        return {
          ...prev,
          suggestions: prev.suggestions.map((item) =>
            item.id === suggestionId && item.status === 'dismissed'
              ? { ...item, status: 'pending' }
              : item,
          ),
        }
      }
      if (isLiveDb) commitLiveSnapshot(updater)
      else commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', updater)
      setPlannerNotice('Suggestion restored to pending review.')
    },
    [isLiveDb, dataMode, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const modifySuggestion = useCallback(
    (suggestionId: string, startMinutes: number, endMinutes: number): ActionResult => {
      const prev = snapshotRef.current
      const suggestion = prev.suggestions.find((item) => item.id === suggestionId)
      if (!suggestion || suggestion.status !== 'pending') {
        return { ok: false, error: 'Only pending suggestions can be modified.' }
      }
      const settings = normalizePlannerSettings(prev.plannerSettings)
      const validation = validateSuggestionMove(
        startMinutes,
        endMinutes,
        prev.schedule,
        settings,
        {
          ignoreBlockId:
            suggestion.type === 'resolve_conflict'
              ? suggestion.targetBlockId
              : undefined,
          minDurationMinutes: 5,
        },
      )
      if (!validation.isValid) {
        return { ok: false, error: validation.errors[0] }
      }

      const roundedStart = Math.round(startMinutes)
      const roundedEnd = Math.round(endMinutes)
      const updater = (cur: DashboardSnapshot): DashboardSnapshot => ({
        ...cur,
        suggestions: cur.suggestions.map((item) =>
          item.id === suggestionId
            ? {
                ...item,
                proposedStartMinutes: roundedStart,
                proposedEndMinutes: roundedEnd,
                proposedWindowLabel: formatRangeLabel(roundedStart, roundedEnd),
                modifiedByUser: true,
                originalProposedStartMinutes:
                  item.originalProposedStartMinutes ?? item.proposedStartMinutes,
                originalProposedEndMinutes:
                  item.originalProposedEndMinutes ?? item.proposedEndMinutes,
              }
            : item,
        ),
      })

      if (isLiveDb) commitLiveSnapshot(updater)
      else commitPreviewSnapshot(dataMode === 'empty' ? 'empty' : 'sample', updater)

      setPlannerNotice(
        'Proposal updated in preview. Click Accept to save it to your schedule.',
      )
      return { ok: true }
    },
    [isLiveDb, dataMode, commitLiveSnapshot, commitPreviewSnapshot],
  )

  const dismissStorageError = useCallback(() => {
    setStorageError(null)
  }, [])

  const dismissPlannerNotice = useCallback(() => {
    setPlannerNotice(null)
  }, [])

  const value = useMemo<DashboardContextValue>(
    () => ({
      status,
      dataMode,
      isLiveDb,
      isSyncing,
      isMutating,
      moduleStates,
      snapshot,
      habitLogs,
      conflicts,
      plannerSettings,
      currentPlan,
      loadError,
      storageError,
      plannerNotice,
      dismissStorageError,
      dismissPlannerNotice,
      retryLoad,
      retryModule,
      switchDataMode,
      resetSampleData,
      toggleTaskCompletion,
      addQuickTask,
      updateTask,
      deleteTask,
      toggleHabitToday,
      addHabit,
      deleteHabit,
      addGoal,
      updateGoalProgress,
      deleteGoal,
      addSubject,
      deleteSubject,
      addReminder,
      dismissReminder,
      deleteReminder,
      addScheduleBlock,
      deleteScheduleBlock,
      toggleBlockFixed,
      updatePlannerSettings,
      regeneratePlan,
      approveSuggestion: acceptSuggestion,
      acceptSuggestion,
      dismissSuggestion: rejectSuggestion,
      rejectSuggestion,
      restoreSuggestion,
      modifySuggestion,
    }),
    [
      status,
      dataMode,
      isLiveDb,
      isSyncing,
      isMutating,
      moduleStates,
      snapshot,
      habitLogs,
      conflicts,
      plannerSettings,
      currentPlan,
      loadError,
      storageError,
      plannerNotice,
      dismissStorageError,
      dismissPlannerNotice,
      retryLoad,
      retryModule,
      switchDataMode,
      resetSampleData,
      toggleTaskCompletion,
      addQuickTask,
      updateTask,
      deleteTask,
      toggleHabitToday,
      addHabit,
      deleteHabit,
      addGoal,
      updateGoalProgress,
      deleteGoal,
      addSubject,
      deleteSubject,
      addReminder,
      dismissReminder,
      deleteReminder,
      addScheduleBlock,
      deleteScheduleBlock,
      toggleBlockFixed,
      updatePlannerSettings,
      regeneratePlan,
      acceptSuggestion,
      rejectSuggestion,
      restoreSuggestion,
      modifySuggestion,
    ],
  )

  return (
    <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext)
  if (!ctx) {
    throw new Error('useDashboard must be used within a DashboardProvider')
  }
  return ctx
}
