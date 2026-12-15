import { createHash } from 'node:crypto'
import { Request, Response, NextFunction } from 'express'
import { campusIdsAllowed, requestedCampusIds, schoolRootId } from '../utils/campus-validation'
import { supabaseAuth, supabase } from '../config/supabase'
import { twoFAService } from '../services/two-fa.service'
import { TtlCache } from '../utils/ttl-cache'
import { envTtl, onRpcCall, onTableWrite, perfCachesOn } from '../utils/write-invalidation'

export interface AuthRequest extends Request {
  user?: any
  profile?: any
}

interface AuthErrorResponse {
  status: number
  body: Record<string, any>
}

interface CachedAuthContext {
  profile: any
  errorResponse: AuthErrorResponse | null
  twoFARequired: boolean
}

// Resolving req.profile (profile row + role-branch campus/school assignment + suspension/trial
// status + whether 2FA is required) costs several sequential Supabase round trips. It is cached per
// (user, impersonated school) and every backend write to a table it is built from clears the whole
// cache at once (utils/write-invalidation: profiles, staff, students, parents, schools,
// school_settings, Auth admin calls, rollover RPCs), so a role change, deactivation or suspension
// applies on the next request. The TTL only covers writes made outside this process (SQL editor).
// Parallel requests for the same key share one build. Kill switch: PERF_CACHES=off → 20 s, no
// sharing (the previous behaviour). JWT verification has its own cache (verifiedTokenCache).
const AUTH_CONTEXT_TTL_MS = perfCachesOn() ? envTtl('AUTH_CACHE_TTL_MS', 120_000, 0, 600_000) : 20_000
const authContextCache = new TtlCache<CachedAuthContext>(AUTH_CONTEXT_TTL_MS)
const authContextInFlight = new Map<string, Promise<CachedAuthContext | null>>()
/** Bumped on every invalidation: a build that started before a write is not cached. */
let authGeneration = 0

/**
 * Tokens Supabase Auth verified recently, keyed by a hash of the token (never the token itself),
 * never past the token's own expiry (an expired token is always re-checked and rejected). Cleared on
 * any Auth admin call (sign-out, password change, ban, delete) and on profile writes.
 */
const VERIFIED_TOKEN_TTL_MS = perfCachesOn() ? envTtl('TOKEN_CACHE_TTL_MS', 60_000, 0, 300_000) : 15_000
const verifiedTokenCache = new TtlCache<any>(VERIFIED_TOKEN_TTL_MS)
const tokenInFlight = new Map<string, Promise<{ user: any; error: any }>>()
const tokenKey = (token: string) => createHash('sha256').update(token).digest('base64url')
function tokenExpiryMs(token: string): number | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null
  } catch {
    return null
  }
}
function rememberVerifiedToken(token: string, user: any) {
  const exp = tokenExpiryMs(token)
  // Only tokens with a known expiry well in the future, and never cached past it.
  if (exp === null || exp - Date.now() < VERIFIED_TOKEN_TTL_MS + 5_000) return
  // Tokens rotate every hour: expired keys are never read again, so prune before it grows.
  if (verifiedTokenCache.size > 2_000) verifiedTokenCache.prune()
  if (verifiedTokenCache.size > 10_000) verifiedTokenCache.clear()
  verifiedTokenCache.set(tokenKey(token), user)
}

/** Suspension / trial state per school (cleared on any `schools` write). */
const schoolStatusCache = new TtlCache<{ status: string | null; is_trial: boolean | null; trial_ends_at: string | null } | null>(
  perfCachesOn() ? 60_000 : 0,
)

/** Clears every cached auth context (and, with `tokens`, the verified tokens). */
export function invalidateAuthCaches(opts: { tokens?: boolean } = {}): void {
  authGeneration++
  authContextCache.clear()
  authContextInFlight.clear()
  if (opts.tokens) {
    verifiedTokenCache.clear()
    tokenInFlight.clear()
  }
}

onTableWrite(['profiles', 'auth:admin'], () => invalidateAuthCaches({ tokens: true }))
onTableWrite(['staff', 'students', 'parents', 'school_settings', 'user_profiles'], () => invalidateAuthCaches())
onTableWrite(['schools'], () => {
  schoolStatusCache.clear()
  invalidateAuthCaches()
})
onRpcCall(/rollover|promote|transfer|graduat/i, () => invalidateAuthCaches())

/** Test helper: empties every auth cache. */
export function resetAuthCachesForTests(): void {
  invalidateAuthCaches({ tokens: true })
  schoolStatusCache.clear()
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Resolves everything derivable from the profile row alone: role-branch
 * campus/school assignment (student vs. staff/teacher/librarian), super_admin
 * impersonation override, account-active/agreement/suspension/trial checks,
 * and whether 2FA is required for this role. Called only on a cache miss.
 * Returns null when no profile exists for this user (not cached — see caller).
 */
async function buildAuthContext(
  user: any,
  impersonatedSchoolId: string | undefined
): Promise<CachedAuthContext | null> {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  if (profileError || !profile) {
    console.error('❌ Profile lookup failed:', {
      error: profileError,
      userId: user.id
    })
    return null
  }

  if (!profile.is_active) {
    if (profile.agreement_status === 'rejected') {
      return {
        profile,
        twoFARequired: false,
        errorResponse: {
          status: 403,
          body: {
            success: false,
            error: 'Your account was deactivated because you rejected the school agreement. Visit the reactivation page to restore access.',
            code: 'AGREEMENT_REJECTED',
          }
        }
      }
    }
    return {
      profile,
      twoFARequired: false,
      errorResponse: {
        status: 403,
        body: { success: false, error: 'Account is inactive. Please contact administrator.' }
      }
    }
  }

  // If user is a student, fetch their student record.
  if (typeof profile.role === 'string' && profile.role.toLowerCase() === 'student') {
    const { data: studentRecord, error: studentError } = await supabase
      .from('students')
      .select('id, school_id, section_id, user_profile_id')
      .or(`profile_id.eq.${profile.id},id.eq.${profile.id}`)
      .single()

    if (!studentError && studentRecord) {
      profile.student_id = studentRecord.id
      profile.user_profile_id = studentRecord.user_profile_id ?? null
      if (studentRecord.section_id) profile.section_id = studentRecord.section_id

      if (studentRecord.school_id) {
        profile.campus_id = studentRecord.school_id

        // Resolve the main school so that getMarkingPeriods/getAcademicYears work (marking periods
        // are linked to the main school). schoolRootId is cached and cleared on `schools` writes.
        const root = await schoolRootId(studentRecord.school_id).catch(() => null)
        if (root) profile.school_id = root
      }
    } else if (studentError && studentError.code !== 'PGRST116') {
      console.warn('⚠️ Student record lookup failed for profile:', profile.id, studentError)
    }
  }

  // For librarians, teachers and staff: fetch their campus assignment from the staff table.
  // The staff.school_id column stores the CAMPUS id (child school).
  // We also need to resolve the parent school so that getCampuses() works correctly.
  if (profile.role === 'librarian' || profile.role === 'teacher' || profile.role === 'staff') {
    const { data: staffRecord } = await supabase
      .from('staff')
      .select('id, school_id, user_profile_id')
      .eq('profile_id', profile.id)
      .single()

    if (staffRecord?.school_id) {
      profile.campus_id = staffRecord.school_id
      profile.staff_id = staffRecord.id
      profile.user_profile_id = staffRecord.user_profile_id ?? null

      // Resolve the main school so that getCampuses(profile.school_id) works (cached root lookup).
      // A campus row → its main school; a main school keeps profile.school_id as it is.
      const root = await schoolRootId(staffRecord.school_id).catch(() => null)
      if (root && root !== staffRecord.school_id) profile.school_id = root
    }
  }

  // For parents: fetch their User Profile assignment (see migration 312). Parents have no
  // separate campus concept here — they already use profile.school_id directly.
  if (profile.role === 'parent') {
    const { data: parentRecord } = await supabase
      .from('parents')
      .select('id, user_profile_id')
      .eq('profile_id', profile.id)
      .single()

    if (parentRecord) {
      profile.parent_id = parentRecord.id
      profile.user_profile_id = parentRecord.user_profile_id ?? null
    }
  }

  // Super admin school impersonation via X-School-Id header.
  // No DB lookup needed — super_admin is already fully verified.
  if (profile.role === 'super_admin') {
    if (impersonatedSchoolId) {
      profile.school_id = impersonatedSchoolId
      profile.campus_id = undefined
      profile.impersonating_school_id = impersonatedSchoolId
    }
  }

  // ── School suspension / trial-expiry check + 2FA-required lookup ──────────
  // Independent of each other (both only depend on the profile resolved
  // above) — run concurrently instead of sequentially. Super admins are
  // never blocked by suspension — they need access to fix/investigate
  // suspended or trial-expired schools (including while impersonating one).
  const [school, twoFARequired] = await Promise.all([
    profile.role !== 'super_admin' && profile.school_id
      ? schoolStatus(profile.school_id)
      : Promise.resolve(null),
    twoFAService.isTwoFARequiredForRole(profile.role, profile.school_id, profile.campus_id ?? null),
  ])

  if (school?.status === 'suspended') {
    return {
      profile,
      twoFARequired,
      errorResponse: {
        status: 403,
        body: {
          success: false,
          error: 'This school account has been suspended. Please contact your administrator.',
          code: 'SCHOOL_SUSPENDED'
        }
      }
    }
  }

  if (school?.is_trial && school.trial_ends_at && new Date(school.trial_ends_at) < new Date()) {
    return {
      profile,
      twoFARequired,
      errorResponse: {
        status: 403,
        body: {
          success: false,
          error: 'Your trial period has ended. Please contact us to continue using the system.',
          code: 'TRIAL_EXPIRED'
        }
      }
    }
  }

  return { profile, twoFARequired, errorResponse: null }
}

async function schoolStatus(schoolId: string) {
  const hit = schoolStatusCache.get(schoolId)
  if (hit !== undefined) return hit
  const { data } = await supabase.from('schools').select('status, is_trial, trial_ends_at').eq('id', schoolId).single()
  const row = (data as any) ?? null
  schoolStatusCache.set(schoolId, row)
  return row
}

/** One getUser call per token at a time: parallel requests on a cold token share it. */
function verifyToken(token: string): Promise<{ user: any; error: any }> {
  const key = tokenKey(token)
  const pending = tokenInFlight.get(key)
  if (pending) return pending
  const p = supabaseAuth.auth
    .getUser(token)
    .then((result) => ({ user: result.data?.user ?? null, error: result.error ?? null }))
    .finally(() => tokenInFlight.delete(key))
  if (perfCachesOn()) tokenInFlight.set(key, p)
  return p
}

/** One build per (user, school) at a time; not cached when a write happened while it ran. */
function loadAuthContext(cacheKey: string, user: any, impersonatedSchoolId: string | undefined): Promise<CachedAuthContext | null> {
  const pending = authContextInFlight.get(cacheKey)
  if (pending) return pending
  const generation = authGeneration
  const p = buildAuthContext(user, impersonatedSchoolId)
    .then((built) => {
      if (built && generation === authGeneration) authContextCache.set(cacheKey, built)
      return built
    })
    .finally(() => {
      if (authContextInFlight.get(cacheKey) === p) authContextInFlight.delete(cacheKey)
    })
  if (perfCachesOn()) authContextInFlight.set(cacheKey, p)
  return p
}

/**
 * Middleware to authenticate requests using JWT token
 * Verifies the token and attaches user and profile to request
 */
export const authenticate = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    // Get token from Authorization header
    const authHeader = req.headers.authorization

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: 'No token provided. Please include Authorization header.'
      })
    }

    const token = authHeader.replace('Bearer ', '').trim()

    // Validate token format (JWT should have 3 parts separated by dots)
    if (!token || token.split('.').length !== 3) {
      console.error('❌ Malformed JWT token:', {
        hasToken: !!token,
        tokenLength: token?.length,
        segments: token?.split('.').length,
      })
      return res.status(401).json({
        success: false,
        error: 'Malformed authentication token. Please sign in again.'
      })
    }

    // Verify JWT token with Supabase. A verified token is remembered for a few seconds
    // (verifiedTokenCache): under load every request was a Supabase Auth call, and a 429 from it
    // logged teachers out mid-entry (Jahbadh test report, issue 3).
    let user: any = verifiedTokenCache.get(tokenKey(token)) ?? null
    let userError: any = null
    if (!user) try {
      const result = await verifyToken(token)
      user = result.user
      userError = result.error
      if (user && !userError) rememberVerifiedToken(token, user)
    } catch (fetchErr: any) {
      // Network-level failure (ECONNRESET, ETIMEDOUT, fetch failed, etc.)
      // This is NOT an auth failure — the token may be perfectly valid.
      const msg = fetchErr?.message || String(fetchErr)
      const isNetworkError =
        msg.includes('fetch failed') ||
        msg.includes('ECONNRESET') ||
        msg.includes('ETIMEDOUT') ||
        msg.includes('ENOTFOUND') ||
        msg.includes('network') ||
        msg.includes('socket')
      console.error('❌ Auth service unreachable (network error):', msg)
      if (isNetworkError) {
        return res.status(503).json({
          success: false,
          error: 'Auth service temporarily unreachable. Please retry.',
          retryable: true
        })
      }
      throw fetchErr
    }

    if (userError || !user) {
      // Distinguish transient Supabase network errors from real auth errors
      const errMsg = userError?.message || ''
      const status = Number(userError?.status ?? 0)
      const isNetworkError =
        errMsg.includes('fetch failed') ||
        errMsg.includes('ECONNRESET') ||
        errMsg.includes('ETIMEDOUT') ||
        errMsg.includes('network') ||
        errMsg.includes('socket') ||
        userError?.status === 0 ||
        // Rate limited or Supabase Auth down: the token may be valid, so not a 401 (which signs out).
        status === 429 ||
        status >= 500
      if (isNetworkError) {
        console.error('❌ Auth service network error (not a bad token):', errMsg)
        return res.status(503).json({
          success: false,
          error: 'Auth service temporarily unreachable. Please retry.',
          retryable: true
        })
      }
      console.error('❌ Token verification failed:', {
        error: userError?.message,
        errorCode: userError?.code,
        hasUser: !!user
      })
      return res.status(401).json({
        success: false,
        error: 'Invalid or expired token',
        details: process.env.NODE_ENV === 'development' ? userError?.message : undefined
      })
    }

    // Cache key includes the impersonation header so that a super_admin
    // switching between schools never serves one school's cached
    // profile/campus/suspension context for another school's requests.
    const rawImpersonationHeader = req.headers['x-school-id'] as string | undefined
    const impersonatedSchoolId = rawImpersonationHeader && UUID_RE.test(rawImpersonationHeader)
      ? rawImpersonationHeader
      : undefined
    const cacheKey = `${user.id}:${impersonatedSchoolId ?? ''}`

    let authContext = authContextCache.get(cacheKey)
    if (authContext === undefined) {
      const built = await loadAuthContext(cacheKey, user, impersonatedSchoolId)
      if (!built) {
        return res.status(401).json({
          success: false,
          error: 'User profile not found. Please contact administrator to set up your account.'
        })
      }
      authContext = built
    }

    if (authContext.errorResponse) {
      return res.status(authContext.errorResponse.status).json(authContext.errorResponse.body)
    }

    // Shallow-copy the cached profile per request — the cached object is
    // shared across concurrent/future requests for this user, and downstream
    // route handlers are not guaranteed not to mutate req.profile.
    const profile = { ...authContext.profile }

    // Attach user and profile to request
    req.user = user
    req.profile = profile

    // ── 2FA enforcement ──────────────────────────────────────────────────────
    // Integrated here so it runs for every authenticated route without modifying
    // individual route files. Skipped for 2FA action paths and other excluded paths.
    // Session verification is deliberately NOT cached above — it's tied to this
    // specific token/session and must be checked fresh every request.
    try {
      const path = req.originalUrl.split('?')[0]  // full path, no query string
      const skipPaths = ['/two-fa/', '/auth/change-password', '/auth/language',
        '/user-agreements/check', '/user-agreements/accept', '/user-agreements/reject']
      // GET /auth/me reports the 2FA state instead of being blocked by it (exact match only).
      const isMe = /\/auth\/me\/?$/.test(path)
      const should2FACheck = !isMe && !skipPaths.some(p => path.includes(p))

      if (should2FACheck && authContext.twoFARequired) {
        // Check skip grace period
        const skipUntil = profile.totp_skip_until ? new Date(profile.totp_skip_until) : null
        const inGrace = skipUntil && skipUntil > new Date()

        if (!inGrace) {
          if (!profile.totp_enabled) {
            return res.status(403).json({ success: false, code: 'TWO_FA_SETUP_REQUIRED', error: '2FA setup is required' })
          }

          const bearerToken = (req.headers.authorization || '').replace('Bearer ', '')
          const sessionId = twoFAService.extractSessionId(bearerToken)
          if (!sessionId) {
            return res.status(403).json({ success: false, code: 'TWO_FA_REQUIRED', error: '2FA verification required' })
          }

          const verified = await twoFAService.isSessionVerified(profile.id, sessionId)
          if (!verified) {
            return res.status(403).json({ success: false, code: 'TWO_FA_REQUIRED', error: '2FA verification required' })
          }
        }
      }
    } catch (twoFAErr) {
      // Fail closed: this block only does lookups for users who must use 2FA, so an error here
      // must not let an unverified session through. 503 + retryable lets clients retry.
      console.error('⚠️ 2FA check error (failing closed):', twoFAErr)
      return res.status(503).json({ success: false, retryable: true, error: 'Could not verify two-factor authentication' })
    }
    // ── End 2FA enforcement ──────────────────────────────────────────────────

    // ── Campus scope ─────────────────────────────────────────────────────────
    // Many handlers use ?campus_id / ?school_id (or the same in the body) directly as the school to
    // read or write. It must belong to the caller's own school family (main school + branches);
    // super admins may target any school.
    if (profile.role !== 'super_admin') {
      const campusIds = requestedCampusIds(req.query, req.body)
      if (campusIds.length > 0) {
        try {
          if (!(await campusIdsAllowed(profile.school_id, campusIds))) {
            return res.status(403).json({ success: false, code: 'CAMPUS_FORBIDDEN', error: 'You do not have access to this campus' })
          }
        } catch (campusErr) {
          console.error('Campus scope check error:', campusErr)
          return res.status(503).json({ success: false, retryable: true, error: 'Could not verify campus access' })
        }
      }
    }

    return next()
  } catch (error) {
    console.error('Authentication error:', error)
    return res.status(500).json({
      success: false,
      error: 'Authentication failed'
    })
  }
}

// Paths excluded from 2FA enforcement
const TWO_FA_SKIP_PATHS = [
  '/api/two-fa/',
  '/two-fa/',
  '/api/auth/change-password',
  '/auth/change-password',
  '/api/auth/language',
  '/auth/language',
  '/api/user-agreements/check',
  '/user-agreements/check',
  '/api/user-agreements/accept',
  '/user-agreements/accept',
  '/api/user-agreements/reject',
  '/user-agreements/reject',
  '/api/public',
  '/public',
  '/api/health',
  '/health',
  '/api/status',
]

/**
 * Global 2FA enforcement middleware.
 * Applied after authenticate() — only runs if profile exists and 2FA is required for their role.
 * Returns 403 with code TWO_FA_REQUIRED or TWO_FA_SETUP_REQUIRED.
 * Add to app.ts after all route registration but before the 404 handler.
 */
export const requireTwoFA = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const profile = (req as AuthRequest).profile
    // No profile = unauthenticated route — let the route's own auth handle it
    if (!profile) { next(); return }

    // Skip 2FA check for excluded paths
    if (TWO_FA_SKIP_PATHS.some(p => req.path.startsWith(p))) { next(); return }

    const isRequired = await twoFAService.isTwoFARequiredForRole(
      profile.role,
      profile.school_id,
      profile.campus_id ?? null
    )
    if (!isRequired) { next(); return }

    // Check skip grace period
    if (profile.totp_skip_until) {
      const skipUntil = new Date(profile.totp_skip_until)
      if (skipUntil > new Date()) { next(); return }
    }

    if (!profile.totp_enabled) {
      res.status(403).json({ success: false, code: 'TWO_FA_SETUP_REQUIRED', error: '2FA setup required' })
      return
    }

    const token = req.headers.authorization || ''
    const sessionId = twoFAService.extractSessionId(token)
    if (!sessionId) {
      res.status(403).json({ success: false, code: 'TWO_FA_REQUIRED', error: '2FA verification required' })
      return
    }

    const verified = await twoFAService.isSessionVerified(profile.id, sessionId)
    if (!verified) {
      res.status(403).json({ success: false, code: 'TWO_FA_REQUIRED', error: '2FA verification required' })
      return
    }

    next()
  } catch (error) {
    console.error('requireTwoFA error:', error)
    // Fail closed (see the 2FA block in authenticate): never pass an unverified session on errors.
    res.status(503).json({ success: false, retryable: true, error: 'Could not verify two-factor authentication' })
  }
}
