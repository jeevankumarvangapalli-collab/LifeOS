import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseClient } from '@/services/supabaseClient'
import {
  SESSION_EXPIRED_MESSAGE,
  isSessionExpirySignal,
  notifyUnauthorizedResponse,
} from '@/services/sessionExpiry'

export type DbResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string; isAuthError?: boolean }

/**
 * Formats PostgREST / Supabase errors into safe, actionable user messages
 * without exposing raw SQL internals or credentials.
 */
export function formatDbError(
  error: PostgrestError | Error | unknown,
  fallback = 'Database request failed.',
): { error: string; code?: string; isAuthError?: boolean } {
  if (!error || typeof error !== 'object') {
    return { error: fallback }
  }
  const pgErr = error as Partial<PostgrestError> & {
    message?: string
    status?: number
  }
  const code = typeof pgErr.code === 'string' ? pgErr.code : undefined
  const message = typeof pgErr.message === 'string' ? pgErr.message : fallback
  const lowered = message.toLowerCase()

  if (
    isSessionExpirySignal({
      status: pgErr.status,
      code,
      message,
    })
  ) {
    notifyUnauthorizedResponse()
    return {
      code,
      isAuthError: true,
      error: SESSION_EXPIRED_MESSAGE,
    }
  }

  if (code === '42501' || lowered.includes('row-level security')) {
    return {
      code,
      error: 'Permission denied by database Row Level Security policy.',
    }
  }
  if (code === '23505') {
    return {
      code,
      error: 'A record with the same unique value already exists.',
    }
  }
  if (code === '23503') {
    return {
      code,
      error: 'Referenced record was not found or belongs to another account.',
    }
  }
  if (code === '23514') {
    return {
      code,
      error: 'One or more values violated database validation constraints.',
    }
  }
  if (code === 'PGRST116') {
    return {
      code,
      error: 'The requested record was not found.',
    }
  }

  return { code, error: message || fallback }
}

/**
 * Fast local session check for frontend READ services.
 * Avoids redundant `GET /auth/v1/user` HTTP round-trips when loading tables.
 * Database ownership is still enforced cryptographically by Supabase RLS on
 * every query using the attached session JWT.
 * Never accepts arbitrary `user_id` parameters from UI forms or callers.
 */
export async function getSessionContext(
  client?: SupabaseClient,
): Promise<DbResult<{ client: SupabaseClient; userId: string }>> {
  try {
    const activeClient = client ?? getSupabaseClient()
    const { data, error } = await activeClient.auth.getSession()
    if (error || !data.session?.user) {
      notifyUnauthorizedResponse()
      return {
        ok: false,
        code: 'UNAUTHENTICATED',
        isAuthError: true,
        error: SESSION_EXPIRED_MESSAGE,
      }
    }
    return { ok: true, data: { client: activeClient, userId: data.session.user.id } }
  } catch (err) {
    return { ok: false, ...formatDbError(err, 'Supabase client is unavailable.') }
  }
}

/**
 * Server-verified user check for MUTATIONS (create/update/delete).
 * Calls `auth.getUser()` strictly to confirm the authenticated user UUID
 * before attaching `user_id` to writes; never accepts caller-supplied `user_id`.
 * Protected FastAPI routes independently verify JWTs server-side.
 */
export async function requireAuthenticatedUser(
  client?: SupabaseClient,
): Promise<DbResult<{ client: SupabaseClient; userId: string }>> {
  try {
    const activeClient = client ?? getSupabaseClient()
    const { data, error } = await activeClient.auth.getUser()
    if (error || !data.user) {
      notifyUnauthorizedResponse()
      return {
        ok: false,
        code: 'UNAUTHENTICATED',
        isAuthError: true,
        error: SESSION_EXPIRED_MESSAGE,
      }
    }
    return { ok: true, data: { client: activeClient, userId: data.user.id } }
  } catch (err) {
    return { ok: false, ...formatDbError(err, 'Supabase client is unavailable.') }
  }
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const clean: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      clean[key] = value
    }
  }
  return clean as Partial<T>
}
