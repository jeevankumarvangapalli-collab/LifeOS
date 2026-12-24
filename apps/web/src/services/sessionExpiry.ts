export const SESSION_EXPIRED_MESSAGE =
  'Your session has expired. Please sign in again.'

const EXPIRY_CODES = new Set([
  'PGRST301',
  'PGRST302',
  'PGRST303',
  'UNAUTHENTICATED',
  'session_not_found',
  'session_expired',
  'refresh_token_not_found',
  'refresh_token_already_used',
  'bad_jwt',
])

const EXPIRY_MESSAGE_PATTERNS = [
  'jwt expired',
  'invalid jwt',
  'invalid claim',
  'token is expired',
  'session not found',
  'session_not_found',
  'session expired',
  'refresh_token_not_found',
  'refresh token not found',
  'refresh token already used',
  'user from sub claim in jwt does not exist',
  'revoked',
]

const IGNORED_AUTH_PATHS = [
  '/auth/v1/token',
  '/auth/v1/signup',
  '/auth/v1/otp',
  '/auth/v1/resend',
  '/auth/v1/authorize',
  '/auth/v1/verify',
  '/auth/v1/recover',
  '/auth/v1/logout',
]

export interface ExpirySignal {
  status?: number
  code?: string
  message?: string
}

export function isSessionExpirySignal(signal: ExpirySignal): boolean {
  if (signal.status === 401) {
    return true
  }
  if (signal.code && EXPIRY_CODES.has(signal.code)) {
    return true
  }
  const lowered = (signal.message ?? '').toLowerCase()
  return EXPIRY_MESSAGE_PATTERNS.some((pattern) => lowered.includes(pattern))
}

/**
 * Checks whether a Supabase session's `expires_at` epoch timestamp (seconds)
 * has already elapsed (with optional clock-skew leeway).
 */
export function isSessionStructurallyExpired(
  session: { expires_at?: number | null } | null | undefined,
  nowEpochSeconds = Math.floor(Date.now() / 1000),
  leewaySeconds = 30,
): boolean {
  if (!session || typeof session.expires_at !== 'number') {
    return false
  }
  return session.expires_at <= nowEpochSeconds + leewaySeconds
}

/**
 * Returns true only for HTTP 401 responses on protected Live DB / user endpoints.
 * Excludes sign-in, sign-up, OAuth, password recovery, and token endpoints so
 * bad credentials never trigger a false "session expired" redirect loop.
 */
export function isProtectedUnauthorizedUrl(rawUrl: string): boolean {
  if (!rawUrl) return false
  let pathname = rawUrl
  try {
    pathname = new URL(rawUrl).pathname
  } catch {
    pathname = rawUrl
  }
  if (IGNORED_AUTH_PATHS.some((prefix) => pathname.includes(prefix))) {
    return false
  }
  return pathname.includes('/rest/v1/') || pathname.includes('/auth/v1/user')
}

export function isAuthRoute(pathname: string): boolean {
  return (
    pathname.startsWith('/login') ||
    pathname.startsWith('/signup') ||
    pathname.startsWith('/auth/')
  )
}

export function shouldRedirectToLogin(
  pathname: string,
  hasSession: boolean,
  isLoading: boolean,
): boolean {
  if (isLoading || hasSession) return false
  return !isAuthRoute(pathname)
}

export type ExpiryHandleOutcome = 'refreshed' | 'expired' | 'ignored'

export interface SessionExpiryControllerDeps {
  hasActiveSession: () => boolean
  attemptRefresh: () => Promise<boolean>
  onExpired: () => void | Promise<void>
}

/**
 * Single-flight session-expiry coordinator.
 * - Coalesces concurrent 401s into a single `refreshSession()` call.
 * - Fires `onExpired()` at most once per dead session to prevent redirect loops.
 * - Re-arms cleanly via `reset()` after a valid sign-in or successful refresh.
 */
export class SessionExpiryController {
  private readonly deps: SessionExpiryControllerDeps
  private inFlightRefresh: Promise<ExpiryHandleOutcome> | null = null
  private hasHandledExpiry = false

  constructor(deps: SessionExpiryControllerDeps) {
    this.deps = deps
  }

  async handleExpiryCandidate(): Promise<ExpiryHandleOutcome> {
    if (this.hasHandledExpiry || !this.deps.hasActiveSession()) {
      return 'ignored'
    }

    if (this.inFlightRefresh) {
      return this.inFlightRefresh
    }

    this.inFlightRefresh = (async (): Promise<ExpiryHandleOutcome> => {
      try {
        const refreshed = await this.deps.attemptRefresh()
        if (refreshed) {
          this.hasHandledExpiry = false
          return 'refreshed'
        }
      } catch {
        // Treat refresh exception as failed refresh -> expire session cleanly.
      }

      if (!this.hasHandledExpiry) {
        this.hasHandledExpiry = true
        await this.deps.onExpired()
      }
      return 'expired'
    })().finally(() => {
      this.inFlightRefresh = null
    })

    return this.inFlightRefresh
  }

  reset(): void {
    this.hasHandledExpiry = false
  }
}

type UnauthorizedListener = () => void

const unauthorizedListeners = new Set<UnauthorizedListener>()

export function subscribeUnauthorizedResponse(
  listener: UnauthorizedListener,
): () => void {
  unauthorizedListeners.add(listener)
  return () => {
    unauthorizedListeners.delete(listener)
  }
}

export function notifyUnauthorizedResponse(): void {
  for (const listener of unauthorizedListeners) {
    listener()
  }
}
