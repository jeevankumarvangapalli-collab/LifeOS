export const AUTH_CALLBACK_PATH = '/auth/callback'

/**
 * Builds the Supabase Auth callback URL dynamically from an HTTP(S) website origin.
 * Never hardcodes localhost or deployment domains.
 */
export function buildAuthCallbackUrl(origin: string): string {
  const trimmed = origin.trim()
  if (!trimmed) {
    throw new Error('Cannot determine the current website origin for authentication redirect.')
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('Invalid website origin for authentication redirect.')
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Authentication redirect origin must use HTTP or HTTPS.')
  }

  return `${parsed.origin}${AUTH_CALLBACK_PATH}`
}

export function sanitizeRedirectPath(raw: unknown): string {
  if (typeof raw !== 'string') return '/'
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/'
  if (raw.startsWith('/login') || raw.startsWith('/signup') || raw.startsWith('/auth/')) {
    return '/'
  }
  return raw
}
