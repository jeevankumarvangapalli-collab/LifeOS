import type { AuthError, Session, SupabaseClient, User } from '@supabase/supabase-js'
import { getSupabaseClient } from '@/services/supabaseClient'
import { PENDING_DISPLAY_NAME_KEY } from '@/services/privacyStorage'

export interface UserProfile {
  id: string
  display_name: string
  semester_label: string
  daily_focus_target_minutes: number
  monthly_budget_limit: number
  currency: 'INR' | 'USD'
  timezone: string
  planner_work_start_minutes: number
  planner_work_end_minutes: number
  planner_break_duration_minutes: number
  planner_min_slot_minutes: number
  planner_auto_insert_breaks: boolean
  planner_respect_past_time: boolean
  created_at: string
  updated_at: string
}

export type AuthActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string; needsEmailVerification?: boolean }

export function storePendingDisplayName(name: string): void {
  try {
    const clean = name.trim().slice(0, 80)
    if (clean) {
      window.sessionStorage.setItem(PENDING_DISPLAY_NAME_KEY, clean)
    }
  } catch {
    // sessionStorage unavailable — safe to ignore
  }
}

export function consumePendingDisplayName(): string | null {
  try {
    const value = window.sessionStorage.getItem(PENDING_DISPLAY_NAME_KEY)
    window.sessionStorage.removeItem(PENDING_DISPLAY_NAME_KEY)
    const clean = value?.trim()
    return clean ? clean.slice(0, 80) : null
  } catch {
    return null
  }
}

export function getAuthCallbackUrl(): string {
  return `${window.location.origin}/auth/callback`
}

export function sanitizeRedirectPath(raw: unknown): string {
  if (typeof raw !== 'string') return '/'
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/'
  if (raw.startsWith('/login') || raw.startsWith('/signup') || raw.startsWith('/auth/')) {
    return '/'
  }
  return raw
}

function mapAuthError(error: AuthError | Error): {
  error: string
  code?: string
  needsEmailVerification?: boolean
} {
  const message = error.message || 'Authentication request failed.'
  const lowered = message.toLowerCase()
  const code = 'code' in error && typeof error.code === 'string' ? error.code : undefined

  if (
    lowered.includes('email not confirmed') ||
    code === 'email_not_confirmed'
  ) {
    return {
      error: 'Please verify your email address before signing in. You can resend the confirmation link below.',
      code: 'email_not_confirmed',
      needsEmailVerification: true,
    }
  }
  if (
    lowered.includes('invalid login credentials') ||
    code === 'invalid_credentials'
  ) {
    return {
      error: 'Incorrect email or password. Please check your credentials and try again.',
      code: 'invalid_credentials',
    }
  }
  if (
    lowered.includes('user already registered') ||
    code === 'user_already_exists'
  ) {
    return {
      error: 'An account with this email already exists. Try signing in instead.',
      code: 'user_already_exists',
    }
  }
  if (
    lowered.includes('provider is not enabled') ||
    lowered.includes('unsupported provider')
  ) {
    return {
      error: 'Google OAuth is not enabled in your Supabase project yet. Enable the Google provider in Supabase Authentication settings first.',
      code: 'provider_not_enabled',
    }
  }
  if (lowered.includes('rate limit') || lowered.includes('too many requests')) {
    return {
      error: 'Too many attempts. Please wait a moment before trying again.',
      code: 'rate_limited',
    }
  }

  return { error: message, code }
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<AuthActionResult<{ session: Session | null; user: User | null }>> {
  try {
    const client = getSupabaseClient()
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    if (error) {
      return { ok: false, ...mapAuthError(error) }
    }
    return { ok: true, data: { session: data.session, user: data.user } }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not sign in.',
    }
  }
}

export async function signUpWithEmail(params: {
  email: string
  password: string
  displayName: string
}): Promise<
  AuthActionResult<{
    session: Session | null
    user: User | null
    requiresEmailVerification: boolean
  }>
> {
  try {
    const client = getSupabaseClient()
    const cleanName = params.displayName.trim().slice(0, 80)
    if (cleanName) {
      storePendingDisplayName(cleanName)
    }
    const { data, error } = await client.auth.signUp({
      email: params.email.trim(),
      password: params.password,
      options: {
        emailRedirectTo: getAuthCallbackUrl(),
        data: cleanName ? { display_name: cleanName } : undefined,
      },
    })
    if (error) {
      return { ok: false, ...mapAuthError(error) }
    }

    // Supabase returns a user with empty identities when an account already exists
    // and email confirmations are enabled (obfuscated response).
    if (
      data.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
    ) {
      return {
        ok: false,
        code: 'user_already_exists',
        error: 'An account with this email may already exist. Try signing in or checking your inbox.',
      }
    }

    return {
      ok: true,
      data: {
        session: data.session,
        user: data.user,
        requiresEmailVerification: !data.session,
      },
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not create your account.',
    }
  }
}

export async function signInWithGoogle(): Promise<AuthActionResult> {
  try {
    const client = getSupabaseClient()
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: getAuthCallbackUrl(),
      },
    })
    if (error) {
      return { ok: false, ...mapAuthError(error) }
    }
    return { ok: true, data: undefined }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not start Google sign-in.',
    }
  }
}

export async function resendVerificationEmail(
  email: string,
): Promise<AuthActionResult> {
  try {
    const client = getSupabaseClient()
    const { error } = await client.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: {
        emailRedirectTo: getAuthCallbackUrl(),
      },
    })
    if (error) {
      return { ok: false, ...mapAuthError(error) }
    }
    return { ok: true, data: undefined }
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Could not resend verification email.',
    }
  }
}

export async function signOutUser(): Promise<AuthActionResult> {
  try {
    const client = getSupabaseClient()
    const { error } = await client.auth.signOut()
    if (error) {
      return { ok: false, ...mapAuthError(error) }
    }
    return { ok: true, data: undefined }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not sign out.',
    }
  }
}

/**
 * Calls the SECURITY INVOKER `public.ensure_profile` RPC under the authenticated
 * user's JWT so RLS (`id = auth.uid()`) is always enforced. Never uses a
 * service-role key and never passes a `user_id` argument.
 */
export async function ensureUserProfile(
  client: SupabaseClient,
  displayName?: string | null,
): Promise<AuthActionResult<UserProfile>> {
  const cleanName = displayName?.trim()
    ? displayName.trim().slice(0, 80)
    : null

  const { data, error } = await client.rpc('ensure_profile', {
    p_display_name: cleanName,
  })

  if (error) {
    const lowered = (error.message || '').toLowerCase()
    if (
      lowered.includes('could not find the function') ||
      lowered.includes('ensure_profile') && lowered.includes('does not exist')
    ) {
      return {
        ok: false,
        code: error.code,
        error:
          'Database profile RPC (public.ensure_profile) was not found. Apply backend/supabase/migrations/001_initial_schema.sql in Supabase first.',
      }
    }
    return {
      ok: false,
      code: error.code,
      error: error.message || 'Could not initialize your user profile.',
    }
  }

  const profileRow = Array.isArray(data) ? data[0] : data
  if (!profileRow || typeof profileRow !== 'object') {
    return {
      ok: false,
      error: 'Profile initialization returned an unexpected empty response.',
    }
  }

  return { ok: true, data: profileRow as UserProfile }
}
