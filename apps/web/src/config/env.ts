export interface WebEnvConfig {
  appName: string
  appEnv: 'development' | 'staging' | 'production'
  apiBaseUrl: string
  isApiConfigured: boolean
  supabaseUrl: string
  supabasePublishableKey: string
  isSupabaseConfigured: boolean
  supabaseConfigIssue: string | null
}

const PLACEHOLDER_MARKERS = [
  'your-project',
  'your_project',
  'your-supabase',
  'your_supabase',
  'your-publishable-key',
  'your_publishable_key',
  'your-anon-key',
  'your_anon_key',
  'placeholder',
  'example.com',
  'replace-me',
  'replace_me',
] as const

function normalizeAppEnv(rawValue: string | undefined): WebEnvConfig['appEnv'] {
  if (rawValue === 'production' || rawValue === 'staging') {
    return rawValue
  }
  return 'development'
}

function looksLikePlaceholder(value: string): boolean {
  const lowered = value.trim().toLowerCase()
  return PLACEHOLDER_MARKERS.some((marker) => lowered.includes(marker))
}

function looksLikeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

/**
 * Client-side safety guard to reject accidental service-role / secret keys in Vite env.
 * Checks both Supabase's `sb_secret_` prefix and JWT `role === 'service_role'`.
 */
function isPrivilegedSupabaseKey(key: string): boolean {
  const trimmed = key.trim()
  if (trimmed.toLowerCase().startsWith('sb_secret_')) {
    return true
  }
  const parts = trimmed.split('.')
  if (parts.length !== 3) {
    return false
  }
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const payload = JSON.parse(atob(padded)) as { role?: unknown }
    return payload.role === 'service_role'
  } catch {
    return false
  }
}

function validateSupabaseEnv(
  url: string,
  publishableKey: string,
): string | null {
  if (!url && !publishableKey) {
    return 'Supabase Auth is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to apps/web/.env.local.'
  }
  if (!url) {
    return 'VITE_SUPABASE_URL is missing in apps/web/.env.local.'
  }
  if (!publishableKey) {
    return 'VITE_SUPABASE_PUBLISHABLE_KEY is missing in apps/web/.env.local.'
  }
  if (looksLikePlaceholder(url) || looksLikePlaceholder(publishableKey)) {
    return 'Replace the placeholder Supabase values in apps/web/.env.local with your real project URL and publishable key.'
  }
  if (!looksLikeHttpUrl(url)) {
    return 'VITE_SUPABASE_URL must be a valid HTTP or HTTPS URL.'
  }
  if (isPrivilegedSupabaseKey(publishableKey)) {
    return 'Security block: a privileged Supabase secret/service-role key was detected in VITE_SUPABASE_PUBLISHABLE_KEY. Use the public publishable/anon key only.'
  }
  return null
}

const rawApiBaseUrl =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ?? ''
const rawSupabaseUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? ''
const rawSupabasePublishableKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? ''

const supabaseConfigIssue = validateSupabaseEnv(
  rawSupabaseUrl,
  rawSupabasePublishableKey,
)

export const WEB_ENV: WebEnvConfig = {
  appName: (import.meta.env.VITE_APP_NAME as string | undefined)?.trim() || 'Life OS',
  appEnv: normalizeAppEnv(import.meta.env.VITE_APP_ENV as string | undefined),
  apiBaseUrl: rawApiBaseUrl,
  isApiConfigured: rawApiBaseUrl.length > 0,
  supabaseUrl: rawSupabaseUrl,
  supabasePublishableKey: rawSupabasePublishableKey,
  isSupabaseConfigured: supabaseConfigIssue === null,
  supabaseConfigIssue,
}
