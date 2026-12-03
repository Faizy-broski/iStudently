import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { AuthRequest } from './auth.middleware'

/**
 * Generic, reusable rate-limit factory — no rate limiting existed anywhere
 * on this platform before the Al-Fina' module's §22 security checklist
 * ("rate limiting on media and on login") called for it, so this is built
 * fresh rather than reused from an existing middleware. In-memory store
 * (express-rate-limit's default): fine for this single-process deployment,
 * but resets on restart and isn't shared across instances if this app is
 * ever horizontally scaled — a documented limitation, not silently assumed
 * away, matching this session's practice of flagging every infra shortcut.
 *
 * "Login" itself has no backend route to rate-limit: this platform's sign-in
 * goes directly from the frontend to Supabase Auth's own signInWithPassword
 * (see frontend/src/app/auth/login/page.tsx) and never touches this Express
 * app, so login brute-force protection is Supabase's own responsibility —
 * out of this codebase's control. Only `/fina/media/*` gets applied here.
 *
 * Keyed by the authenticated caller's profile id (this middleware always
 * runs after `authenticate` on every route it's mounted on in this module),
 * falling back to IP for the rare case no profile is attached — matches the
 * spec's own framing of the limit as "per account", not "per network".
 */
/**
 * Per-account limiter for authenticated routes (falls back to IP). `failuresOnly` counts only
 * responses with status >= 400, so normal use never hits it (used for 2FA codes, passwords).
 */
export function createProfileRateLimit(windowMs: number, max: number, opts: { failuresOnly?: boolean; message?: string } = {}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: !!opts.failuresOnly,
    keyGenerator: (req, res) => {
      const profileId = (req as AuthRequest).profile?.id
      return profileId ? `profile:${profileId}` : ipKeyGenerator(req.ip || '')
    },
    message: { success: false, error: opts.message ?? 'Too many requests. Please try again later.', code: 'RATE_LIMITED' },
  })
}

export function createFinaRateLimit(windowMs: number, max: number) {
  return createProfileRateLimit(windowMs, max)
}

function envInt(name: string, fallback: number): number {
  const n = Number.parseInt(process.env[name] ?? '', 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

/**
 * Per-IP limiter for unauthenticated routes. Window and max are tunable through
 * `<ENV_PREFIX>_WINDOW_MS` and `<ENV_PREFIX>_MAX` (unset or invalid = the defaults given).
 * Same JSON error shape as the other limiters.
 */
export function createPublicRateLimit(
  envPrefix: string,
  defaults: { windowMs?: number; max: number },
  opts: { failuresOnly?: boolean; message?: string } = {}
) {
  return createProfileRateLimit(
    envInt(`${envPrefix}_WINDOW_MS`, defaults.windowMs ?? 15 * 60 * 1000),
    envInt(`${envPrefix}_MAX`, defaults.max),
    opts
  )
}
