/**
 * Shared HTTP security headers and CSP builder for Life OS Web.
 * Pure TypeScript (no @/ aliases or runtime env imports) so it can be shared
 * directly by vite.config.ts and node --test verification suites.
 */

export const HSTS_HEADER_VALUE = 'max-age=31536000; includeSubDomains'

export const BASE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

const SUPABASE_HTTPS_ORIGIN = 'https://*.supabase.co'
const SUPABASE_WSS_ORIGIN = 'wss://*.supabase.co'
const GOOGLE_ACCOUNTS_ORIGIN = 'https://accounts.google.com'
const GOOGLE_OAUTH_ORIGIN = 'https://oauth2.googleapis.com'
const GOOGLE_FONTS_STYLE_ORIGIN = 'https://fonts.googleapis.com'
const GOOGLE_FONTS_FILE_ORIGIN = 'https://fonts.gstatic.com'
const GOOGLE_AVATAR_ORIGIN = 'https://*.googleusercontent.com'

const VITE_DEV_CONNECT_ORIGINS: readonly string[] = [
  'http://localhost:*',
  'http://127.0.0.1:*',
  'ws://localhost:*',
  'ws://127.0.0.1:*',
]

export interface FrontendCspOptions {
  isDev: boolean
  includeUpgradeInsecureRequests: boolean
  extraConnectOrigins?: readonly string[]
}

export interface FrontendSecurityHeadersOptions {
  isDev: boolean
  isHttpsProduction: boolean
  extraConnectOrigins?: readonly string[]
}

/**
 * Safely extract only scheme + host + optional port from an HTTP(S)/WS(S) URL.
 * Rejects invalid strings, wildcards, and non-network schemes without exposing paths or keys.
 */
export function extractOrigin(rawUrl: string | undefined): string | null {
  if (!rawUrl) {
    return null
  }
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return null
  }
  try {
    const parsed = new URL(trimmed)
    if (
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'http:' &&
      parsed.protocol !== 'wss:' &&
      parsed.protocol !== 'ws:'
    ) {
      return null
    }
    if (
      parsed.hostname.includes('*') ||
      parsed.hostname.toLowerCase().includes('%2a')
    ) {
      return null
    }
    return parsed.origin
  } catch {
    return null
  }
}

/**
 * Return the WebSocket origin matching an HTTP(S) origin when using custom/local Supabase hosts.
 */
export function toWebSocketOrigin(origin: string): string | null {
  if (origin.startsWith('https://')) {
    return `wss://${origin.slice('https://'.length)}`
  }
  if (origin.startsWith('http://')) {
    return `ws://${origin.slice('http://'.length)}`
  }
  return null
}

function uniqueValues(values: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of values) {
    if (value && !seen.has(value)) {
      seen.add(value)
      result.push(value)
    }
  }
  return result
}

export function buildFrontendCsp(options: FrontendCspOptions): string {
  const { isDev, includeUpgradeInsecureRequests, extraConnectOrigins = [] } = options

  const scriptSources = isDev ? ["'self'", "'unsafe-inline'"] : ["'self'"]

  const normalizedExtras = extraConnectOrigins
    .map((candidate) => extractOrigin(candidate))
    .filter((origin): origin is string => origin !== null)

  const connectSources = uniqueValues([
    "'self'",
    SUPABASE_HTTPS_ORIGIN,
    SUPABASE_WSS_ORIGIN,
    GOOGLE_ACCOUNTS_ORIGIN,
    GOOGLE_OAUTH_ORIGIN,
    ...(isDev ? VITE_DEV_CONNECT_ORIGINS : []),
    ...normalizedExtras,
  ])

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSources.join(' ')}`,
    `style-src 'self' 'unsafe-inline' ${GOOGLE_FONTS_STYLE_ORIGIN}`,
    `font-src 'self' ${GOOGLE_FONTS_FILE_ORIGIN} data:`,
    `img-src 'self' data: blob: ${GOOGLE_AVATAR_ORIGIN}`,
    `connect-src ${connectSources.join(' ')}`,
    `frame-src 'self' ${GOOGLE_ACCOUNTS_ORIGIN}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    `form-action 'self' ${SUPABASE_HTTPS_ORIGIN} ${GOOGLE_ACCOUNTS_ORIGIN}`,
    "object-src 'none'",
  ]

  if (includeUpgradeInsecureRequests) {
    directives.push('upgrade-insecure-requests')
  }

  return directives.join('; ')
}

export function buildFrontendSecurityHeaders(
  options: FrontendSecurityHeadersOptions,
): Record<string, string> {
  const { isDev, isHttpsProduction, extraConnectOrigins = [] } = options
  const headers: Record<string, string> = {
    ...BASE_SECURITY_HEADERS,
    'Content-Security-Policy': buildFrontendCsp({
      isDev,
      includeUpgradeInsecureRequests: isHttpsProduction,
      extraConnectOrigins,
    }),
  }

  if (isHttpsProduction) {
    headers['Strict-Transport-Security'] = HSTS_HEADER_VALUE
  }

  return headers
}
