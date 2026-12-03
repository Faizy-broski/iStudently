import { Router, Request, Response } from 'express'

export type ReadinessCheck = () => Promise<void>

const withTimeout = <T>(p: PromiseLike<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    Promise.resolve(p).then(
      (v) => { clearTimeout(t); resolve(v) },
      (e) => { clearTimeout(t); reject(e) },
    )
  })

/** Liveness (`/health`) + readiness (`/health/ready`). No secrets or versions in bodies. */
export function createHealthRouter(check: ReadinessCheck, timeoutMs = 3000): Router {
  const router = Router()
  router.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'OK', message: 'API is running', timestamp: new Date().toISOString() })
  })
  router.get('/health/ready', async (_req: Request, res: Response) => {
    try {
      await withTimeout(check(), timeoutMs)
      res.json({ status: 'ready' })
    } catch {
      res.status(503).json({ status: 'unavailable' })
    }
  })
  return router
}
