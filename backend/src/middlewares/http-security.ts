import { Request, Response, NextFunction, RequestHandler } from 'express'
import helmet from 'helmet'

/**
 * CORS: only listed origins get Access-Control-Allow-Origin (+ credentials).
 * Requests without an Origin header (mobile app, curl, server-to-server) are untouched.
 * Preflight from an unlisted origin is answered 403 with no CORS headers.
 */
export function corsMiddleware(allowedOrigins: string[]): RequestHandler {
  const allowed = new Set(allowedOrigins)
  return (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin
    res.setHeader('Vary', 'Origin')

    if (origin && allowed.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Credentials', 'true')
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, PUT, PATCH, POST, DELETE, OPTIONS')
      res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Type, X-JSON-Response-Count')
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Accept, Accept-Language, Content-Language, Content-Type, Authorization, X-Requested-With, X-API-Key, Origin, X-Locale, X-VLaby-Token, X-Device-Id, X-School-Id',
      )
      res.setHeader('Access-Control-Max-Age', '86400')
    }

    if (req.method === 'OPTIONS') {
      // Preflight: allowed or origin-less -> 200 (no-op); unlisted browser origin -> 403.
      res.status(origin && !allowed.has(origin) ? 403 : 200).end()
      return
    }
    next()
  }
}

/**
 * helmet for a JSON API: nothing here is meant to be rendered or framed, so the CSP is
 * closed. CORP is cross-origin so the web/app origins can still load images/files served
 * by the API; HSTS only in production (HTTPS terminates at the proxy).
 */
export function securityHeaders(isProduction: boolean): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { 'default-src': ["'none'"], 'frame-ancestors': ["'none'"] },
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
    hsts: isProduction ? { maxAge: 15552000, includeSubDomains: true } : false,
  })
}

/**
 * Request timeout: answers 504 once, sets res.locals.timedOut and emits 'timeout' on res
 * (res.locals.abort is an AbortSignal handlers may observe). Handlers that finish later
 * must check `res.headersSent` / `res.locals.timedOut` before responding.
 */
export function requestTimeout(ms = 30000): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const controller = new AbortController()
    res.locals.timedOut = false
    res.locals.abort = controller.signal

    const timer = setTimeout(() => {
      res.locals.timedOut = true
      controller.abort()
      if (!res.headersSent) {
        console.error(`⏱️ Request timeout: ${req.method} ${req.path}`)
        res.status(504).json({ success: false, error: 'Request timeout - operation took too long' })
      }
    }, ms)
    timer.unref?.()

    // Late handler responses after the 504 must not throw "headers already sent":
    // turn them into no-ops.
    const origJson = res.json.bind(res)
    res.json = ((body?: unknown) => (res.locals.timedOut && res.headersSent ? res : origJson(body))) as typeof res.json
    const origSend = res.send.bind(res)
    res.send = ((body?: unknown) => (res.locals.timedOut && res.headersSent ? res : origSend(body))) as typeof res.send

    const clear = () => clearTimeout(timer)
    res.on('finish', clear)
    res.on('close', clear)
    next()
  }
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ success: false, error: 'Route not found' })
}
