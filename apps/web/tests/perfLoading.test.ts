import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LoadCoordinator,
  createResilientFetch,
  runProgressiveBatch,
} from '../src/services/db/fetchPolicy.ts'

test('1. createResilientFetch retries transient GET 503 with exponential backoff and succeeds', async () => {
  const delays: number[] = []
  let calls = 0

  const resilientFetch = createResilientFetch({
    timeoutMs: 2_000,
    maxRetries: 2,
    baseDelayMs: 50,
    sleepImpl: async (ms) => {
      delays.push(ms)
    },
    fetchImpl: async () => {
      calls += 1
      if (calls <= 2) {
        return new Response('unavailable', { status: 503 })
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    },
  })

  const res = await resilientFetch('https://example.test/tasks', { method: 'GET' })
  assert.equal(res.status, 200)
  assert.equal(calls, 3)
  assert.deepEqual(delays, [50, 100])
})

test('2. createResilientFetch does not retry non-transient GET 401/400 responses', async () => {
  let calls = 0
  const resilientFetch = createResilientFetch({
    maxRetries: 2,
    baseDelayMs: 10,
    sleepImpl: async () => {},
    fetchImpl: async () => {
      calls += 1
      return new Response('unauthorized', { status: 401 })
    },
  })

  const res = await resilientFetch('https://example.test/tasks', { method: 'GET' })
  assert.equal(res.status, 401)
  assert.equal(calls, 1)
})

test('3. createResilientFetch never blindly retries database mutations (POST/PATCH/DELETE)', async () => {
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
    let calls = 0
    const resilientFetch = createResilientFetch({
      maxRetries: 2,
      baseDelayMs: 10,
      sleepImpl: async () => {},
      fetchImpl: async () => {
        calls += 1
        return new Response('bad gateway', { status: 502 })
      },
    })

    const res = await resilientFetch('https://example.test/tasks', { method })
    assert.equal(res.status, 502)
    assert.equal(calls, 1, `${method} must never be retried automatically`)
  }
})

test('4. createResilientFetch aborts stalled requests after timeoutMs', async () => {
  const resilientFetch = createResilientFetch({
    timeoutMs: 40,
    maxRetries: 0,
    fetchImpl: async (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(init.signal?.reason ?? new Error('aborted'))
        })
      }),
  })

  await assert.rejects(
    () => resilientFetch('https://example.test/slow', { method: 'GET' }),
    /timed out/i,
  )
})

test('5. createResilientFetch respects caller abort without retrying', async () => {
  let calls = 0
  const controller = new AbortController()
  controller.abort(new Error('user navigated away'))

  const resilientFetch = createResilientFetch({
    timeoutMs: 2_000,
    maxRetries: 2,
    sleepImpl: async () => {},
    fetchImpl: async (_input, init) => {
      calls += 1
      if (init?.signal?.aborted) {
        throw init.signal.reason
      }
      return new Response('ok', { status: 200 })
    },
  })

  await assert.rejects(() =>
    resilientFetch('https://example.test/tasks', {
      method: 'GET',
      signal: controller.signal,
    }),
  )
  assert.equal(calls, 1)
})

test('6. LoadCoordinator deduplicates concurrent identical loads (StrictMode safe)', () => {
  const coordinator = new LoadCoordinator()

  const first = coordinator.tryStart('user-1:2026-12-24:0')
  assert.notEqual(first, null)

  // Duplicate mount for identical key is suppressed while in flight.
  const duplicate = coordinator.tryStart('user-1:2026-12-24:0')
  assert.equal(duplicate, null)

  // Once finished, a subsequent manual reload can start cleanly.
  coordinator.finish(first!)
  const second = coordinator.tryStart('user-1:2026-12-24:0')
  assert.notEqual(second, null)
  assert.notEqual(second, first)
})

test('7. LoadCoordinator invalidates stale in-flight tokens on user/mode switch', () => {
  const coordinator = new LoadCoordinator()

  const oldToken = coordinator.tryStart('user-A:2026-12-24:0')!
  assert.equal(coordinator.isCurrent(oldToken), true)

  coordinator.invalidate()
  assert.equal(coordinator.isCurrent(oldToken), false)

  const newToken = coordinator.tryStart('user-B:2026-12-24:0')!
  assert.equal(coordinator.isCurrent(oldToken), false)
  assert.equal(coordinator.isCurrent(newToken), true)

  // Finishing an old stale token must NOT clear the new active load.
  coordinator.finish(oldToken)
  assert.equal(coordinator.tryStart('user-B:2026-12-24:0'), null)
})

test('8. runProgressiveBatch delivers fast modules before slow ones and isolates errors', async () => {
  const arrivalOrder: string[] = []
  const errors: string[] = []

  await runProgressiveBatch(
    [
      {
        key: 'slow',
        run: async () => {
          await new Promise((r) => setTimeout(r, 45))
          return 'slow-data'
        },
      },
      {
        key: 'fast',
        run: async () => {
          await new Promise((r) => setTimeout(r, 5))
          return 'fast-data'
        },
      },
      {
        key: 'broken',
        run: async () => {
          await new Promise((r) => setTimeout(r, 12))
          throw new Error('simulated failure')
        },
      },
    ],
    {
      isCurrent: () => true,
      onResult: (key) => {
        arrivalOrder.push(key)
      },
      onError: (key) => {
        errors.push(key)
      },
    },
  )

  assert.deepEqual(arrivalOrder, ['fast', 'slow'])
  assert.deepEqual(errors, ['broken'])

  // Stale generation callbacks must never fire.
  const staleHits: string[] = []
  await runProgressiveBatch(
    [{ key: 'tasks', run: async () => 'stale-rows' }],
    {
      isCurrent: () => false,
      onResult: (key) => staleHits.push(key),
      onError: (key) => staleHits.push(key),
    },
  )
  assert.deepEqual(staleHits, [])
})
