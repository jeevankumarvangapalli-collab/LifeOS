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
import type { Session, User } from '@supabase/supabase-js'
import { WEB_ENV } from '@/config/env'
import { supabase } from '@/services/supabaseClient'
import {
  consumePendingDisplayName,
  ensureUserProfile,
  resendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  type AuthActionResult,
  type UserProfile,
} from '@/services/authService'
import { cleanupSignedOutUserState } from '@/services/privacyStorage'
import {
  SESSION_EXPIRED_MESSAGE,
  SessionExpiryController,
  isSessionExpirySignal,
  isSessionStructurallyExpired,
  subscribeUnauthorizedResponse,
} from '@/services/sessionExpiry'

type SignOutListener = (previousUserId: string | null) => void

interface AuthContextValue {
  isConfigured: boolean
  configIssue: string | null
  isLoading: boolean
  isEnsuringProfile: boolean
  session: Session | null
  user: User | null
  profile: UserProfile | null
  profileError: string | null
  sessionExpiredMessage: string | null
  dismissProfileError: () => void
  clearSessionExpiredMessage: () => void
  updateCachedProfile: (next: UserProfile) => void
  subscribeSignOut: (listener: SignOutListener) => () => void
  signIn: (
    email: string,
    password: string,
  ) => Promise<AuthActionResult<{ session: Session | null; user: User | null }>>
  signUp: (params: {
    email: string
    password: string
    displayName: string
  }) => Promise<
    AuthActionResult<{
      session: Session | null
      user: User | null
      requiresEmailVerification: boolean
    }>
  >
  signInGoogle: () => Promise<AuthActionResult>
  resendVerification: (email: string) => Promise<AuthActionResult>
  signOut: () => Promise<AuthActionResult>
  refreshProfile: () => Promise<AuthActionResult<UserProfile>>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function getPreferredDisplayName(user: User): string | null {
  const pending = consumePendingDisplayName()
  if (pending) return pending

  const meta = user.user_metadata as Record<string, unknown> | undefined
  const candidates = [meta?.display_name, meta?.full_name, meta?.name]
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim().slice(0, 80)
    }
  }

  if (user.email) {
    const localPart = user.email.split('@')[0]?.trim()
    if (localPart) return localPart.slice(0, 80)
  }

  return null
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(supabase))
  const [isEnsuringProfile, setIsEnsuringProfile] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(
    null,
  )

  const ensuredUserIdRef = useRef<string | null>(null)
  const inFlightEnsureUserIdRef = useRef<string | null>(null)
  const latestUserRef = useRef<User | null>(null)
  const activeUserIdRef = useRef<string | null>(null)
  const activeSessionRef = useRef<Session | null>(null)
  const signOutListenersRef = useRef(new Set<SignOutListener>())

  const user = session?.user ?? null
  const userId = user?.id ?? null

  useEffect(() => {
    latestUserRef.current = user
    activeUserIdRef.current = userId
    activeSessionRef.current = session
  }, [user, userId, session])

  const subscribeSignOut = useCallback((listener: SignOutListener) => {
    signOutListenersRef.current.add(listener)
    return () => {
      signOutListenersRef.current.delete(listener)
    }
  }, [])

  const runSignOutCleanup = useCallback((previousUserId: string | null) => {
    ensuredUserIdRef.current = null
    inFlightEnsureUserIdRef.current = null
    cleanupSignedOutUserState({
      previousUserId,
      onClearMemory: () => {
        for (const listener of signOutListenersRef.current) {
          listener(previousUserId)
        }
      },
    })
  }, [])

  const applySession = useCallback((nextSession: Session | null) => {
    activeSessionRef.current = nextSession
    setSession((prev) => {
      if (prev === null && nextSession === null) return prev
      if (
        prev !== null &&
        nextSession !== null &&
        prev.access_token === nextSession.access_token &&
        prev.user.id === nextSession.user.id
      ) {
        return prev
      }
      return nextSession
    })
  }, [])

  const expiryControllerRef = useRef<SessionExpiryController | null>(null)

  useEffect(() => {
    expiryControllerRef.current = new SessionExpiryController({
      hasActiveSession: () => Boolean(activeSessionRef.current || activeUserIdRef.current),
      attemptRefresh: async () => {
        if (!supabase) return false
        const { data, error } = await supabase.auth.refreshSession()
        if (error || !data.session) {
          return false
        }
        activeUserIdRef.current = data.session.user.id
        latestUserRef.current = data.session.user
        applySession(data.session)
        setSessionExpiredMessage(null)
        return true
      },
      onExpired: async () => {
        const exitingUserId =
          activeUserIdRef.current ?? latestUserRef.current?.id ?? null
        activeUserIdRef.current = null
        latestUserRef.current = null
        activeSessionRef.current = null
        // Clear local planner queue + in-memory dashboard state without deleting DB rows.
        runSignOutCleanup(exitingUserId)
        if (supabase) {
          try {
            // Local scope clears dead browser tokens without failing on a revoked server session.
            await supabase.auth.signOut({ scope: 'local' })
          } catch {
            // Safe to ignore — local state is already cleared.
          }
        }
        setSession(null)
        setProfile(null)
        setProfileError(null)
        setSessionExpiredMessage(SESSION_EXPIRED_MESSAGE)
      },
    })
  }, [applySession, runSignOutCleanup])

  const runEnsureProfile = useCallback(
    async (activeUser: User): Promise<AuthActionResult<UserProfile>> => {
      if (!supabase) {
        return {
          ok: false,
          error: WEB_ENV.supabaseConfigIssue ?? 'Supabase Auth is not configured.',
        }
      }
      if (inFlightEnsureUserIdRef.current === activeUser.id) {
        return { ok: false, error: 'Profile initialization already in progress.' }
      }

      inFlightEnsureUserIdRef.current = activeUser.id
      setIsEnsuringProfile(true)
      setProfileError(null)
      try {
        const result = await ensureUserProfile(
          supabase,
          getPreferredDisplayName(activeUser),
        )
        if (activeUserIdRef.current !== activeUser.id) {
          return result
        }
        if (result.ok) {
          setProfile(result.data)
          ensuredUserIdRef.current = activeUser.id
        } else if (
          isSessionExpirySignal({ code: result.code, message: result.error })
        ) {
          await expiryControllerRef.current?.handleExpiryCandidate()
        } else {
          setProfileError(result.error)
        }
        return result
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unexpected error while initializing your profile.'
        if (isSessionExpirySignal({ message: msg })) {
          await expiryControllerRef.current?.handleExpiryCandidate()
        } else if (activeUserIdRef.current === activeUser.id) {
          setProfileError(msg)
        }
        return { ok: false, error: msg }
      } finally {
        if (inFlightEnsureUserIdRef.current === activeUser.id) {
          inFlightEnsureUserIdRef.current = null
        }
        setIsEnsuringProfile(false)
      }
    },
    [],
  )

  useEffect(() => {
    if (!supabase) {
      return
    }

    let isMounted = true
    let resolvedInitial = false

    const handleBootSession = async (
      bootSession: Session | null,
      bootError: { message?: string; code?: string } | null,
    ) => {
      if (bootError) {
        if (isSessionExpirySignal({ code: bootError.code, message: bootError.message })) {
          activeSessionRef.current = null
          activeUserIdRef.current = null
          setSessionExpiredMessage(SESSION_EXPIRED_MESSAGE)
        } else {
          setProfileError(bootError.message ?? 'Failed to restore auth session.')
        }
        applySession(null)
        setIsLoading(false)
        return
      }

      if (bootSession && isSessionStructurallyExpired(bootSession)) {
        // Track session so single-flight controller attempts refresh once before expiring.
        activeSessionRef.current = bootSession
        activeUserIdRef.current = bootSession.user.id
        latestUserRef.current = bootSession.user
        const outcome = await expiryControllerRef.current?.handleExpiryCandidate()
        if (!isMounted) return
        if (outcome === 'expired') {
          setIsLoading(false)
          return
        }
        setIsLoading(false)
        return
      }

      if (bootSession) {
        expiryControllerRef.current?.reset()
        setSessionExpiredMessage(null)
      }
      applySession(bootSession)
      setIsLoading(false)
    }

    // Restore persisted session once; deduplicate against INITIAL_SESSION event.
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!isMounted || resolvedInitial) return
        resolvedInitial = true
        void handleBootSession(data.session, error)
      })
      .catch((err: unknown) => {
        if (!isMounted || resolvedInitial) return
        resolvedInitial = true
        void handleBootSession(null, {
          message:
            err instanceof Error ? err.message : 'Failed to restore auth session.',
        })
      })

    // Subscribe to auth state transitions. Never await RPC calls inside this callback.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return
      if (event === 'INITIAL_SESSION') {
        resolvedInitial = true
      }

      const prevUserId = activeUserIdRef.current
      const nextUserId = nextSession?.user?.id ?? null

      if (!nextSession) {
        activeUserIdRef.current = null
        latestUserRef.current = null
        runSignOutCleanup(prevUserId)
        setProfile(null)
        setProfileError(null)
        // If session disappeared unexpectedly (e.g. revoked externally), inform the user.
        if (prevUserId && event === 'SIGNED_OUT') {
          setSessionExpiredMessage((existing) => existing)
        }
      } else if (prevUserId && nextUserId && prevUserId !== nextUserId) {
        runSignOutCleanup(prevUserId)
        setProfile(null)
        setProfileError(null)
        expiryControllerRef.current?.reset()
        setSessionExpiredMessage(null)
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        expiryControllerRef.current?.reset()
        setSessionExpiredMessage(null)
      }

      applySession(nextSession)
      setIsLoading(false)
    })

    // Listen for HTTP 401 responses emitted by resilientFetch on Live DB endpoints.
    const unsubscribeUnauthorized = subscribeUnauthorizedResponse(() => {
      if (!isMounted) return
      void expiryControllerRef.current?.handleExpiryCandidate()
    })

    return () => {
      isMounted = false
      subscription.unsubscribe()
      unsubscribeUnauthorized()
    }
  }, [applySession, runSignOutCleanup])

  // Keyed strictly on primitive `userId` so TOKEN_REFRESHED / tab focus never re-runs RPC.
  useEffect(() => {
    if (!userId || !supabase) return
    if (
      ensuredUserIdRef.current === userId ||
      inFlightEnsureUserIdRef.current === userId
    ) {
      return
    }
    const activeUser = latestUserRef.current
    if (!activeUser || activeUser.id !== userId) return
    void runEnsureProfile(activeUser)
  }, [userId, runEnsureProfile])

  const updateCachedProfile = useCallback((next: UserProfile) => {
    setProfile(next)
  }, [])

  const clearSessionExpiredMessage = useCallback(() => {
    setSessionExpiredMessage(null)
  }, [])

  const handleSignIn = useCallback(
    async (email: string, password: string) => {
      setSessionExpiredMessage(null)
      const result = await signInWithEmail(email, password)
      if (result.ok && result.data.session) {
        expiryControllerRef.current?.reset()
      }
      return result
    },
    [],
  )

  const handleSignOut = useCallback(async (): Promise<AuthActionResult> => {
    const exitingUserId = activeUserIdRef.current ?? latestUserRef.current?.id ?? null
    setSessionExpiredMessage(null)
    const result = await signOutUser()
    if (result.ok) {
      activeUserIdRef.current = null
      latestUserRef.current = null
      activeSessionRef.current = null
      runSignOutCleanup(exitingUserId)
      setSession(null)
      setProfile(null)
      setProfileError(null)
      expiryControllerRef.current?.reset()
    }
    return result
  }, [runSignOutCleanup])

  const refreshProfile = useCallback(async (): Promise<AuthActionResult<UserProfile>> => {
    const activeUser = latestUserRef.current
    if (!activeUser) {
      return { ok: false, error: SESSION_EXPIRED_MESSAGE }
    }
    ensuredUserIdRef.current = null
    return runEnsureProfile(activeUser)
  }, [runEnsureProfile])

  const dismissProfileError = useCallback(() => {
    setProfileError(null)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      isConfigured: WEB_ENV.isSupabaseConfigured,
      configIssue: WEB_ENV.supabaseConfigIssue,
      isLoading,
      isEnsuringProfile,
      session,
      user,
      profile,
      profileError,
      sessionExpiredMessage,
      dismissProfileError,
      clearSessionExpiredMessage,
      updateCachedProfile,
      subscribeSignOut,
      signIn: handleSignIn,
      signUp: signUpWithEmail,
      signInGoogle: signInWithGoogle,
      resendVerification: resendVerificationEmail,
      signOut: handleSignOut,
      refreshProfile,
    }),
    [
      isLoading,
      isEnsuringProfile,
      session,
      user,
      profile,
      profileError,
      sessionExpiredMessage,
      dismissProfileError,
      clearSessionExpiredMessage,
      updateCachedProfile,
      subscribeSignOut,
      handleSignIn,
      handleSignOut,
      refreshProfile,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
