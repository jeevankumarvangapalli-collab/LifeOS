export interface ResilientFetchOptions {
  timeoutMs?: number
  maxRetries?: number
  baseDelayMs?: number
  fetchImpl?: typeof fetch
  sleepImpl?: (ms: number) => Promise<void>
  onUnauthorized?: (url: string) => void
}

const RETRYABLE_STATUS_CODES = new Set([502, 503, 504])

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function getRequestMethod(
  input: RequestInfo | URL,
  init?: RequestInit,
): string {
  if (init?.method) return init.method.toUpperCase()
  if (typeof Request !== 'undefined' && input instanceof Request) {
    return input.method.toUpperCase()
  }
  return 'GET'
}

function isIdempotentMethod(method: string): boolean {
  return method === 'GET' || method === 'HEAD'
}

function combineSignals(
  callerSignal: AbortSignal | null | undefined,
  timeoutSignal: AbortSignal,
): AbortSignal {
  if (!callerSignal) return timeoutSignal
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([callerSignal, timeoutSignal])
  }
  return timeoutSignal
}

/**
 * Wraps `fetch` with a hard request timeout (default 10s) and bounded
 * exponential backoff retries ONLY for transient idempotent GET/HEAD failures.
 * Never blindly retries database mutations (POST, PATCH, PUT, DELETE).
 */
export function createResilientFetch(
  options: ResilientFetchOptions = {},
): typeof fetch {
  const timeoutMs = options.timeoutMs ?? 10_000
  const maxRetries = options.maxRetries ?? 2
  const baseDelayMs = options.baseDelayMs ?? 300
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis)
  const sleepImpl = options.sleepImpl ?? defaultSleep
  const onUnauthorized = options.onUnauthorized

  return async function resilientFetch(
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const method = getRequestMethod(input, init)
    const requestUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url
    const canRetry = isIdempotentMethod(method)
    const attemptsAllowed = canRetry ? maxRetries + 1 : 1

    let lastError: unknown

    for (let attempt = 0; attempt < attemptsAllowed; attempt++) {
      const timeoutController = new AbortController()
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        timeoutController.abort(new Error(`Request timed out after ${timeoutMs}ms.`))
      }, timeoutMs)

      const mergedSignal = combineSignals(init?.signal, timeoutController.signal)

      try {
        const response = await fetchImpl(input, {
          ...init,
          signal: mergedSignal,
        })
        clearTimeout(timer)

        if (response.status === 401 && onUnauthorized) {
          onUnauthorized(requestUrl)
        }

        if (
          canRetry &&
          attempt < attemptsAllowed - 1 &&
          RETRYABLE_STATUS_CODES.has(response.status)
        ) {
          const delayMs = baseDelayMs * 2 ** attempt
          await sleepImpl(delayMs)
          continue
        }

        return response
      } catch (err) {
        clearTimeout(timer)
        lastError = timedOut
          ? new Error(`Request timed out after ${timeoutMs / 1000} seconds.`)
          : err

        const callerAborted = Boolean(init?.signal?.aborted) && !timedOut
        if (callerAborted || !canRetry || attempt >= attemptsAllowed - 1) {
          throw lastError
        }

        const delayMs = baseDelayMs * 2 ** attempt
        await sleepImpl(delayMs)
      }
    }

    throw lastError ?? new Error('Network request failed.')
  }
}

/**
 * Keyed in-flight load coordinator preventing duplicate concurrent loads
 * (including React StrictMode double-effects) while ignoring stale generations.
 */
export class LoadCoordinator {
  private generation = 0
  private activeKey: string | null = null

  /**
   * Attempts to begin a load for `key`. Returns `null` if an identical load
   * is already active; otherwise returns a numeric generation token.
   */
  tryStart(key: string): number | null {
    if (this.activeKey === key) {
      return null
    }
    this.activeKey = key
    this.generation += 1
    return this.generation
  }

  /** Invalidates any in-flight generation (e.g., on mode switch or sign-out). */
  invalidate(): void {
    this.generation += 1
    this.activeKey = null
  }

  isCurrent(token: number): boolean {
    return this.generation === token
  }

  finish(token: number): void {
    if (this.generation === token) {
      this.activeKey = null
    }
  }
}

export interface ProgressiveTask<K extends string, T> {
  key: K
  run: () => Promise<T>
}

export interface ProgressiveCallbacks<K extends string, T> {
  isCurrent: () => boolean
  onResult: (key: K, result: T) => void
  onError: (key: K, error: unknown) => void
}

/**
 * Starts all independent module loads in parallel and reports each result
 * immediately as it settles instead of blocking everything behind the slowest.
 */
export async function runProgressiveBatch<K extends string, T>(
  tasks: ReadonlyArray<ProgressiveTask<K, T>>,
  callbacks: ProgressiveCallbacks<K, T>,
): Promise<void> {
  await Promise.all(
    tasks.map(async (task) => {
      try {
        const result = await task.run()
        if (callbacks.isCurrent()) {
          callbacks.onResult(task.key, result)
        }
      } catch (err) {
        if (callbacks.isCurrent()) {
          callbacks.onError(task.key, err)
        }
      }
    }),
  )
}
