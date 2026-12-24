import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PENDING_DISPLAY_NAME_KEY,
  cleanupSignedOutUserState,
  clearPlannerQueueCache,
  getPlannerQueueStorageKey,
  loadPlannerQueueCache,
  savePlannerQueueCache,
  type StorageLike,
} from '../src/services/privacyStorage.ts'

function createMemoryStorage(): StorageLike & { keys: () => string[] } {
  const map = new Map<string, string>()
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null
    },
    setItem(key: string, value: string) {
      map.set(key, value)
    },
    removeItem(key: string) {
      map.delete(key)
    },
    keys() {
      return [...map.keys()]
    },
  }
}

test('1. Storage key strictly follows lifeos.planner.queue.<userId>.v1', () => {
  assert.equal(
    getPlannerQueueStorageKey('user-alpha-123'),
    'lifeos.planner.queue.user-alpha-123.v1',
  )
})

test('2. Sign-out deletes only the signing-out user queue key and preserves unrelated storage', () => {
  const local = createMemoryStorage()
  const session = createMemoryStorage()

  local.setItem('lifeos.phase1.preview.v1', '{"mode":"sample"}')
  session.setItem(PENDING_DISPLAY_NAME_KEY, 'Alice')

  savePlannerQueueCache(
    'user-a',
    {
      suggestions: [
        {
          id: 's1',
          type: 'reschedule_task',
          title: 'Alice private suggestion',
          reason: 'Private deadline',
          currentWindowLabel: 'Unscheduled',
          proposedStartMinutes: 600,
          proposedEndMinutes: 660,
          proposedWindowLabel: '10:00 AM – 11:00 AM',
          confidenceLabel: 'High fit',
          status: 'pending',
        },
      ],
      approvedLog: ['Approved: Alice private task'],
      lastPlanGeneratedAt: '2026-12-24T09:00:00.000Z',
    },
    local,
  )

  let memoryCleared = false
  cleanupSignedOutUserState({
    previousUserId: 'user-a',
    localStorageRef: local,
    sessionStorageRef: session,
    onClearMemory: () => {
      memoryCleared = true
    },
  })

  assert.equal(memoryCleared, true)
  assert.equal(local.getItem(getPlannerQueueStorageKey('user-a')), null)
  assert.equal(session.getItem(PENDING_DISPLAY_NAME_KEY), null)
  // Unrelated preview key remains intact.
  assert.equal(local.getItem('lifeos.phase1.preview.v1'), '{"mode":"sample"}')
})

test('3. Switching from User A to User B never exposes User A cached planner suggestions', () => {
  const local = createMemoryStorage()
  const session = createMemoryStorage()

  savePlannerQueueCache(
    'user-a',
    {
      suggestions: [
        {
          id: 'sug-a',
          type: 'reschedule_task',
          title: 'User A Confidential Exam Prep',
          reason: 'User A reason',
          currentWindowLabel: 'Unscheduled',
          proposedStartMinutes: 540,
          proposedEndMinutes: 600,
          proposedWindowLabel: '9:00 AM – 10:00 AM',
          confidenceLabel: 'High fit',
          status: 'pending',
        },
      ],
      approvedLog: ['Approved: User A action'],
    },
    local,
  )

  // User B has no cache initially; even before User A cleanup, isolation holds.
  const userBBefore = loadPlannerQueueCache('user-b', local)
  assert.deepEqual(userBBefore.suggestions, [])
  assert.deepEqual(userBBefore.approvedLog, [])

  // Sign-out / switch clears User A's cache key completely.
  cleanupSignedOutUserState({
    previousUserId: 'user-a',
    localStorageRef: local,
    sessionStorageRef: session,
  })

  assert.equal(local.getItem(getPlannerQueueStorageKey('user-a')), null)

  // User B saves own queue; User A's data cannot reappear.
  savePlannerQueueCache(
    'user-b',
    {
      suggestions: [],
      approvedLog: ['Approved: User B task'],
    },
    local,
  )
  const userAAfter = loadPlannerQueueCache('user-a', local)
  const userBAfter = loadPlannerQueueCache('user-b', local)
  assert.deepEqual(userAAfter.suggestions, [])
  assert.deepEqual(userAAfter.approvedLog, [])
  assert.deepEqual(userBAfter.approvedLog, ['Approved: User B task'])
})

test('4. Clearing planner cache handles null/empty userId and corrupted storage safely', () => {
  const local = createMemoryStorage()
  assert.equal(clearPlannerQueueCache(null, local), false)
  assert.equal(clearPlannerQueueCache('', local), false)

  local.setItem(getPlannerQueueStorageKey('user-corrupt'), '{broken json')
  const loaded = loadPlannerQueueCache('user-corrupt', local)
  assert.deepEqual(loaded, { suggestions: [], approvedLog: [] })

  assert.equal(clearPlannerQueueCache('user-corrupt', local), true)
  assert.equal(local.getItem(getPlannerQueueStorageKey('user-corrupt')), null)
})
