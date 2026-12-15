import { AsyncLocalStorage } from 'node:async_hooks'
import type { NextFunction, Request, Response } from 'express'

/**
 * Opt-in request timing (PERF_LOG=1): counts the Supabase calls of each request and their time,
 * sends `Server-Timing` (visible in the browser devtools) and logs slow requests. Off by default;
 * never logs bodies, tokens or ids beyond the route path.
 */
interface PerfStore {
  calls: number
  dbMs: number
}

const store = new AsyncLocalStorage<PerfStore>()
export const perfEnabled = () => process.env.PERF_LOG === '1'

/** Called by the Supabase fetch wrapper around each request it sends. */
export async function trackDb<T>(run: () => Promise<T>): Promise<T> {
  const s = store.getStore()
  if (!s) return run()
  const t = performance.now()
  try {
    return await run()
  } finally {
    s.calls++
    s.dbMs += performance.now() - t
  }
}

export function perfMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!perfEnabled()) return next()
  const s: PerfStore = { calls: 0, dbMs: 0 }
  const start = performance.now()
  const writeHead = res.writeHead
  res.writeHead = function (this: Response, ...args: any[]) {
    const total = performance.now() - start
    if (!res.headersSent) res.setHeader('Server-Timing', `db;dur=${s.dbMs.toFixed(0)};desc="${s.calls} calls", app;dur=${total.toFixed(0)}`)
    if (total > 1000 || s.calls > 10) console.warn(`[perf] ${req.method} ${req.baseUrl}${req.path} ${total.toFixed(0)}ms db=${s.calls} calls/${s.dbMs.toFixed(0)}ms`)
    return (writeHead as any).apply(this, args)
  } as any
  store.run(s, next)
}

/** Runs `fn` with its own counter (timing scripts and tests). */
export async function measureDb<T>(fn: () => Promise<T>): Promise<{ value: T; calls: number; dbMs: number; ms: number }> {
  const s: PerfStore = { calls: 0, dbMs: 0 }
  const t = performance.now()
  const value = await store.run(s, fn)
  return { value, calls: s.calls, dbMs: Math.round(s.dbMs), ms: Math.round(performance.now() - t) }
}
