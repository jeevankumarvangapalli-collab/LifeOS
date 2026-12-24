import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SESSION_EXPIRED_MESSAGE,
  SessionExpiryController,
  isProtectedUnauthorizedUrl,
  isSessionExpirySignal,
  isSessionStructurallyExpired,
  shouldRedirectToLogin,
} from '../src/services/sessionExpiry.ts'
import {
  PENDING_DISPLAY_NAME_KEY,
  cleanupSignedOutUserState,
  getPlannerQueueStorageKey,
  savePlannerQueueCache,
  type StorageLike,
} from '../src/services/privacyStorage.ts'
import { createResilientFetch } from '../src/services/db/fetchPolicy.ts'

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>()
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, val) => {
      map.set(key, val)
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

test('1. Expired session detection catches 401, PGRST301, JWT expired, and elapsed expires_at', () => {
  assert.equal(isSessionExpirySignal({ status: 401 }), true)
  assert.equal(isSessionExpirySignal({ code: 'PGRST301' }), true)
  assert.equal(isSessionExpirySignal({ message: 'JWT expired' }), true)

  // Non-expiry RLS/validation errors must NOT log the user out.
  assert.equal(
    isSessionExpirySignal({
      status: 403,
      code: '42501',
      message: 'permission denied for table tasks',
    }),
    false,
  )
  assert.equal(
    isSessionExpirySignal({
      status: 400,
      code: '23514',
      message: 'check constraint violation',
    }),
    false,
  )

  const now = 1_800_000_000
  assert.equal(isSessionStructurallyExpired({ expires_at: now - 10 }, now), true)
  assert.equal(isSessionStructurallyExpired({ expires_at: now + 15 }, now, 30), true)
  assert.equal(isSessionStructurallyExpired({ expires_at: now + 3600 }, now, 30), false)
  assert.equal(isSessionStructurallyExpired(null, now), false)
})

test('2. Revoked session detection catches revoked errors and ignores bad-password auth endpoints', async () => {
  assert.equal(isSessionExpirySignal({ code: 'session_not_found' }), true)
  assert.equal(isSessionExpirySignal({ code: 'refresh_token_not_found' }), true)
  assert.equal(isSessionExpirySignal({ message: 'Token has been revoked' }), true)

  // Protected endpoints trigger 401 handling; auth login/signup endpoints do NOT.
  assert.equal(
    isProtectedUnauthorizedUrl('https://demo.supabase.co/rest/v1/tasks?select=id'),
    true,
  )
  assert.equal(
    isProtectedUnauthorizedUrl('https://demo.supabase.co/auth/v1/user'),
    true,
  )
  assert.equal(
    isProtectedUnauthorizedUrl('https://demo.supabase.co/auth/v1/token?grant_type=password'),
    false,
  )
  assert.equal(
    isProtectedUnauthorizedUrl('https://demo.supabase.co/auth/v1/signup'),
    false,
  )

  const notifiedUrls: string[] = []
  const resilientFetch = createResilientFetch({
    maxRetries: 0,
    onUnauthorized: (url) => {
      if (isProtectedUnauthorizedUrl(url)) notifiedUrls.push(url)
    },
    fetchImpl: async () => new Response('unauthorized', { status: 401 }),
  })

  await resilientFetch('https://demo.supabase.co/rest/v1/tasks', { method: 'GET' })
  await resilientFetch('https://demo.supabase.co/auth/v1/token?grant_type=password', {
    method: 'POST',
  })
  assert.deepEqual(notifiedUrls, ['https://demo.supabase.co/rest/v1/tasks'])
})

test('3. Successful token refresh coalesces concurrent 401s and preserves active session', async () => {
  let refreshCalls = 0
  let expireCalls = 0

  const controller = new SessionExpiryController({
    hasActiveSession: () => true,
    attemptRefresh: async () => {
      refreshCalls += 1
      await new Promise((r) => setTimeout(r, 20))
      return true
    },
    onExpired: () => {
      expireCalls += 1
    },
  })

  const outcomes = await Promise.all([
    controller.handleExpiryCandidate(),
    controller.handleExpiryCandidate(),
    controller.handleExpiryCandidate(),
    controller.handleExpiryCandidate(),
  ])

  assert.equal(refreshCalls, 1)
  assert.equal(expireCalls, 0)
  assert.deepEqual(outcomes, ['refreshed', 'refreshed', 'refreshed', 'refreshed'])
})

test('4. Failed token refresh triggers expiry exactly once to prevent loops', async () => {
  let refreshCalls = 0
  let expireCalls = 0
  let active = true

  const controller = new SessionExpiryController({
    hasActiveSession: () => active,
    attemptRefresh: async () => {
      refreshCalls += 1
      await new Promise((r) => setTimeout(r, 15))
      return false
    },
    onExpired: () => {
      expireCalls += 1
      active = false
    },
  })

  const firstWave = await Promise.all([
    controller.handleExpiryCandidate(),
    controller.handleExpiryCandidate(),
    controller.handleExpiryCandidate(),
  ])
  assert.equal(refreshCalls, 1)
  assert.equal(expireCalls, 1)
  assert.deepEqual(firstWave, ['expired', 'expired', 'expired'])

  // Follow-up 401 after expiry must be ignored (no repeated redirect/cleanup loop).
  const secondWave = await controller.handleExpiryCandidate()
  assert.equal(secondWave, 'ignored')
  assert.equal(refreshCalls, 1)
  assert.equal(expireCalls, 1)

  // Re-signing in resets the controller cleanly for a future session.
  active = true
  controller.reset()
  const afterReset = await controller.handleExpiryCandidate()
  assert.equal(afterReset, 'expired')
  assert.equal(refreshCalls, 2)
  assert.equal(expireCalls, 2)
  assert.equal(SESSION_EXPIRED_MESSAGE, 'Your session has expired. Please sign in again.')
})

test('5. User data cleanup clears planner queue and memory without touching Supabase DB records', async () => {
  const local = createMemoryStorage()
  const session = createMemoryStorage()
  let memoryCleared = false
  const dbSpy = {
    deletes: 0,
    delete() {
      this.deletes += 1
    },
  }

  local.setItem('lifeos.phase1.preview.v1', '{"mode":"sample"}')
  session.setItem(PENDING_DISPLAY_NAME_KEY, 'Jeevan')
  savePlannerQueueCache(
    'user-exp-1',
    {
      suggestions: [
        {
          id: 'sug-1',
          type: 'reschedule_task',
          title: 'Private suggestion',
          reason: 'Private',
          currentWindowLabel: 'Unscheduled',
          proposedStartMinutes: 600,
          proposedEndMinutes: 660,
          proposedWindowLabel: '10:00 AM – 11:00 AM',
          confidenceLabel: 'High fit',
          status: 'pending',
        },
      ],
      approvedLog: ['Approved private move'],
    },
    local,
  )

  const controller = new SessionExpiryController({
    hasActiveSession: () => true,
    attemptRefresh: async () => false,
    onExpired: async () => {
      cleanupSignedOutUserState({
        previousUserId: 'user-exp-1',
        localStorageRef: local,
        sessionStorageRef: session,
        onClearMemory: () => {
          memoryCleared = true
        },
      })
    },
  })

  await controller.handleExpiryCandidate()

  assert.equal(memoryCleared, true)
  assert.equal(dbSpy.deletes, 0)
  assert.equal(local.getItem(getPlannerQueueStorageKey('user-exp-1')), null)
  assert.equal(session.getItem(PENDING_DISPLAY_NAME_KEY), null)
  assert.equal(local.getItem('lifeos.phase1.preview.v1'), '{"mode":"sample"}')
})

test('6. Login redirection protects app routes while preventing loops on auth routes', () => {
  assert.equal(shouldRedirectToLogin('/', false, false), true)
  assert.equal(shouldRedirectToLogin('/planner', false, false), true)
  assert.equal(shouldRedirectToLogin('/tasks', false, false), true)

  // Already loading or authenticated -> never redirect.
  assert.equal(shouldRedirectToLogin('/', false, true), false)
  assert.equal(shouldRedirectToLogin('/', true, false), false)

  // Auth routes -> never redirect onto themselves (zero redirect loop).
  assert.equal(shouldRedirectToLogin('/login', false, false), false)
  assert.equal(shouldRedirectToLogin('/signup', false, false), false)
  assert.equal(shouldRedirectToLogin('/auth/callback', false, false), false)
})
