import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { WEB_ENV } from '@/config/env'
import { createResilientFetch } from '@/services/db/fetchPolicy'
import {
  isProtectedUnauthorizedUrl,
  notifyUnauthorizedResponse,
} from '@/services/sessionExpiry'

const resilientFetch = createResilientFetch({
  timeoutMs: 10_000,
  maxRetries: 2,
  baseDelayMs: 300,
  onUnauthorized: (url) => {
    if (isProtectedUnauthorizedUrl(url)) {
      notifyUnauthorizedResponse()
    }
  },
})

/**
 * Reusable browser Supabase client.
 * Initialized ONLY when VITE_SUPABASE_URL and a non-privileged
 * VITE_SUPABASE_PUBLISHABLE_KEY are configured. Never uses a service-role key.
 * Uses a 10s AbortController timeout with exponential backoff retries on
 * transient GET/HEAD failures only (mutations are never blindly retried).
 * Observes HTTP 401 responses on protected Live DB endpoints to trigger
 * single-flight token refresh and clean session-expiry handling.
 */
export const supabase: SupabaseClient | null = WEB_ENV.isSupabaseConfigured
  ? createClient(WEB_ENV.supabaseUrl, WEB_ENV.supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
        storageKey: 'lifeos.supabase.auth',
      },
      global: {
        fetch: resilientFetch,
      },
    })
  : null

export function getSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      WEB_ENV.supabaseConfigIssue ?? 'Supabase Auth client is not configured.',
    )
  }
  return supabase
}
