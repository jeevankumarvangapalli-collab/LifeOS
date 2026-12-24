import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  BASE_SECURITY_HEADERS,
  HSTS_HEADER_VALUE,
  buildFrontendCsp,
  buildFrontendSecurityHeaders,
  extractOrigin,
  toWebSocketOrigin,
} from '../securityHeaders.ts'

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function parseDirectives(csp: string): Map<string, string[]> {
  const map = new Map<string, string[]>()
  for (const part of csp.split(';')) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const tokens = trimmed.split(/\s+/)
    map.set(tokens[0], tokens.slice(1))
  }
  return map
}

function parseHeadersFile(content: string): Record<string, string> {
  const result: Record<string, string> = {}
  let inGlobalRule = false
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    if (trimmed === '/*') {
      inGlobalRule = true
      continue
    }
    if (!rawLine.startsWith(' ') && !rawLine.startsWith('\t')) {
      inGlobalRule = false
      continue
    }
    if (inGlobalRule) {
      const colonIdx = trimmed.indexOf(':')
      assert.ok(colonIdx > 0, `Invalid header line: ${rawLine}`)
      const key = trimmed.slice(0, colonIdx).trim()
      const value = trimmed.slice(colonIdx + 1).trim()
      result[key] = value
    }
  }
  return result
}

test('extractOrigin and toWebSocketOrigin safely normalize network origins', () => {
  assert.equal(
    extractOrigin('https://demo.supabase.co/rest/v1/tasks?select=*'),
    'https://demo.supabase.co',
  )
  assert.equal(extractOrigin('http://localhost:8000/api'), 'http://localhost:8000')
  assert.equal(extractOrigin('javascript:alert(1)'), null)
  assert.equal(extractOrigin('https://*.example.com'), null)
  assert.equal(extractOrigin('not-a-url'), null)
  assert.equal(extractOrigin(''), null)
  assert.equal(toWebSocketOrigin('https://demo.local:8443'), 'wss://demo.local:8443')
  assert.equal(toWebSocketOrigin('http://127.0.0.1:54321'), 'ws://127.0.0.1:54321')
  assert.equal(toWebSocketOrigin('ftp://files.local'), null)
})

test('dev security headers keep Vite HMR, Supabase, and Google OAuth working without HSTS', () => {
  const headers = buildFrontendSecurityHeaders({
    isDev: true,
    isHttpsProduction: false,
    extraConnectOrigins: ['http://localhost:8000/api', 'http://127.0.0.1:54321'],
  })

  for (const [key, value] of Object.entries(BASE_SECURITY_HEADERS)) {
    assert.equal(headers[key], value)
  }
  assert.equal(headers['Strict-Transport-Security'], undefined)

  const directives = parseDirectives(headers['Content-Security-Policy'])
  assert.deepEqual(directives.get('script-src'), ["'self'", "'unsafe-inline'"])
  assert.equal(directives.has('upgrade-insecure-requests'), false)
  assert.ok(directives.get('style-src')?.includes('https://fonts.googleapis.com'))
  assert.ok(directives.get('font-src')?.includes('https://fonts.gstatic.com'))

  const connectSrc = directives.get('connect-src') ?? []
  for (const required of [
    "'self'",
    'https://*.supabase.co',
    'wss://*.supabase.co',
    'https://accounts.google.com',
    'https://oauth2.googleapis.com',
    'ws://localhost:*',
    'http://localhost:*',
    'http://localhost:8000',
    'http://127.0.0.1:54321',
  ]) {
    assert.ok(connectSrc.includes(required), `Missing dev connect-src entry: ${required}`)
  }
})

test('production security headers enforce strict script-src, HSTS, OAuth, and Supabase', () => {
  const headers = buildFrontendSecurityHeaders({
    isDev: false,
    isHttpsProduction: true,
  })

  assert.equal(headers['X-Content-Type-Options'], 'nosniff')
  assert.equal(headers['Referrer-Policy'], 'strict-origin-when-cross-origin')
  assert.equal(headers['X-Frame-Options'], 'DENY')
  assert.equal(headers['Strict-Transport-Security'], HSTS_HEADER_VALUE)

  const csp = buildFrontendCsp({
    isDev: false,
    includeUpgradeInsecureRequests: true,
  })
  const directives = parseDirectives(csp)

  assert.deepEqual(directives.get('script-src'), ["'self'"])
  assert.equal(directives.get('script-src')?.includes("'unsafe-inline'"), false)
  assert.equal(directives.get('script-src')?.includes("'unsafe-eval'"), false)
  assert.deepEqual(directives.get('frame-ancestors'), ["'none'"])
  assert.deepEqual(directives.get('object-src'), ["'none'"])
  assert.deepEqual(directives.get('base-uri'), ["'self'"])
  assert.equal(directives.has('upgrade-insecure-requests'), true)

  const formAction = directives.get('form-action') ?? []
  assert.ok(formAction.includes('https://*.supabase.co'))
  assert.ok(formAction.includes('https://accounts.google.com'))

  const connectSrc = directives.get('connect-src') ?? []
  assert.ok(connectSrc.includes('https://*.supabase.co'))
  assert.ok(connectSrc.includes('wss://*.supabase.co'))
  assert.ok(connectSrc.includes('https://accounts.google.com'))
  assert.ok(connectSrc.includes('https://oauth2.googleapis.com'))
  assert.equal(connectSrc.includes('ws://localhost:*'), false)
})

test('public/_headers and vercel.json match canonical production headers without secrets', () => {
  const expected = buildFrontendSecurityHeaders({
    isDev: false,
    isHttpsProduction: true,
  })

  const headersFilePath = path.join(WEB_ROOT, 'public', '_headers')
  const headersRaw = fs.readFileSync(headersFilePath, 'utf8')
  const parsedHeadersFile = parseHeadersFile(headersRaw)
  assert.deepEqual(parsedHeadersFile, expected)
  assert.equal(/sb_secret_|service_role|eyJ/i.test(headersRaw), false)

  const vercelPath = path.join(WEB_ROOT, 'vercel.json')
  const vercelRaw = fs.readFileSync(vercelPath, 'utf8')
  const vercelJson = JSON.parse(vercelRaw) as {
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>
  }
  const globalRule = vercelJson.headers.find((entry) => entry.source === '/(.*)')
  assert.ok(globalRule, 'vercel.json must define a global /(.*) headers rule')
  const parsedVercelHeaders = Object.fromEntries(
    globalRule.headers.map((item) => [item.key, item.value]),
  )
  assert.deepEqual(parsedVercelHeaders, expected)
  assert.equal(/sb_secret_|service_role|eyJ/i.test(vercelRaw), false)
})

test('vercel.json SPA fallback rewrites app routes without rewriting API or static assets', () => {
  const vercelPath = path.join(WEB_ROOT, 'vercel.json')
  const vercelJson = JSON.parse(fs.readFileSync(vercelPath, 'utf8')) as {
    rewrites?: Array<{ source: string; destination: string }>
  }
  assert.ok(Array.isArray(vercelJson.rewrites), 'vercel.json must define rewrites')
  assert.equal(vercelJson.rewrites.length, 1)

  const spaRule = vercelJson.rewrites[0]
  assert.equal(spaRule.destination, '/index.html')
  const pattern = new RegExp(`^${spaRule.source}$`)

  const spaRoutes = [
    '/',
    '/login',
    '/signup',
    '/auth/callback',
    '/tasks',
    '/planner',
    '/schedule',
    '/goals',
    '/study',
    '/fitness',
    '/expenses',
    '/analytics',
    '/settings',
    '/settings/',
    '/tasks/123',
  ]
  for (const route of spaRoutes) {
    assert.equal(pattern.test(route), true, `Expected SPA rewrite to match ${route}`)
  }

  const excludedPaths = [
    '/api',
    '/api/',
    '/api/health',
    '/api/health/supabase',
    '/assets',
    '/assets/',
    '/assets/index-C7GflSS5.js',
    '/assets/missing.js',
    '/favicon.svg',
    '/robots.txt',
    '/index.html',
    '/_headers',
    '/icons/app.png',
    '/styles/theme.css',
  ]
  for (const excluded of excludedPaths) {
    assert.equal(
      pattern.test(excluded),
      false,
      `Expected SPA rewrite NOT to match ${excluded}`,
    )
  }
})
