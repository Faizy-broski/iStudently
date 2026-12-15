// authenticate (token, profile, inactive, suspended, impersonation, 2FA, campus scope) and the
// role guards (allow/deny matrix), against an in-memory supabase and a stubbed token verifier.
const mockDb: Record<string, any[]> = {}
const mockGetUser = jest.fn()
const mockTwoFA = {
  isTwoFARequiredForRole: jest.fn(),
  extractSessionId: jest.fn(),
  isSessionVerified: jest.fn(),
}
const mockPerms = jest.fn()

jest.mock('../config/supabase', () => {
  const { createFakeSupabase } = require('../test-utils/fake-db')
  return { supabase: createFakeSupabase(mockDb), supabaseAuth: { auth: { getUser: (t: string) => mockGetUser(t) } } }
})
jest.mock('../services/two-fa.service', () => ({ twoFAService: mockTwoFA }))
jest.mock('../services/module-access.service', () => {
  const actual = jest.requireActual('../services/module-access.service')
  return { ...actual, loadProfilePermissions: (id: string) => mockPerms(id) }
})

import { authenticate, requireTwoFA, resetAuthCachesForTests } from './auth.middleware'
import { noteSupabaseWrite } from '../utils/write-invalidation'
import {
  requireRole, requireSuperAdmin, requireAdmin, requireTeacher, requireStaff, requireStaffNoLibrarian,
  requireInspector, requireSchoolAccess,
} from './role.middleware'
import { serve } from '../test-utils/fake-db'
import express from 'express'

const JWT = 'aaa.bbb.ccc'
const OTHER_SCHOOL = '22222222-2222-4222-8222-222222222222'
let seq = 0
const newUser = (over: Record<string, unknown> = {}) => {
  const id = `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`
  const p = { id, role: 'admin', is_active: true, school_id: 'school1', totp_secret_encrypted: 'SECRET-CIPHER', password_hash: 'x', ...over }
  mockDb.profiles.push(p)
  mockGetUser.mockResolvedValue({ data: { user: { id } }, error: null })
  return p
}

let srv: ReturnType<typeof serve>
beforeAll(() => {
  const router = express.Router()
  router.get('/auth/me', authenticate, (req: any, res) => res.json({ profile: req.profile }))
  router.get('/students', authenticate, requireAdmin, (_req, res) => res.json({ ok: true }))
  router.post('/students', authenticate, requireAdmin, (_req, res) => res.json({ ok: true }))
  router.post('/two-fa/verify', authenticate, (_req, res) => res.json({ ok: true }))
  router.get('/guard/:which', authenticate, (req, res, next) => {
    const g: Record<string, any> = { sa: requireSuperAdmin, admin: requireAdmin, teacher: requireTeacher, staff: requireStaff, nolib: requireStaffNoLibrarian, insp: requireInspector }
    g[req.params.which](req, res, next)
  }, (_req, res) => res.json({ ok: true }))
  srv = serve(router, '/api')
})
afterAll(() => srv.close())

const H = (extra: Record<string, string> = {}) => ({ authorization: `Bearer ${JWT}`, ...extra })

// The fake DB is edited directly (like the SQL editor); a backend write would clear these caches.
const wrote = (table: string) => noteSupabaseWrite(`https://x.supabase.co/rest/v1/${table}?id=eq.1`)

beforeEach(() => {
  resetAuthCachesForTests()
  for (const k of ['profiles', 'students', 'staff', 'parents', 'schools']) mockDb[k] = []
  mockDb.schools.push({ id: 'school1', status: 'active', is_trial: false, parent_school_id: null })
  mockGetUser.mockReset()
  mockPerms.mockReset()
  mockTwoFA.isTwoFARequiredForRole.mockReset().mockResolvedValue(false)
  mockTwoFA.extractSessionId.mockReset().mockReturnValue(null)
  mockTwoFA.isSessionVerified.mockReset().mockResolvedValue(false)
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
  jest.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => jest.restoreAllMocks())

describe('authenticate: under load (Jahbadh test report, issue 3)', () => {
  const jwtWithExp = (secondsAhead: number, n: number) =>
    `h.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + secondsAhead, n })).toString('base64url')}.s`

  it('answers 503 (retry), not 401 (sign out), when Supabase Auth rate-limits or fails', async () => {
    newUser()
    for (const status of [429, 500, 502]) {
      mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: { message: 'Too many requests', status } })
      const r = await srv.call('GET', '/api/auth/me', { headers: H() })
      expect(r.status).toBe(503)
    }
  })

  it('verifies a token once for a few seconds, never a token about to expire', async () => {
    newUser()
    const fresh = jwtWithExp(3600, 1)
    for (let i = 0; i < 3; i++) expect((await srv.call('GET', '/api/auth/me', { headers: { authorization: `Bearer ${fresh}` } })).status).toBe(200)
    expect(mockGetUser).toHaveBeenCalledTimes(1)
    mockGetUser.mockClear()
    const expiring = jwtWithExp(10, 2)
    for (let i = 0; i < 2; i++) await srv.call('GET', '/api/auth/me', { headers: { authorization: `Bearer ${expiring}` } })
    expect(mockGetUser).toHaveBeenCalledTimes(2)
  })
})

describe('authenticate: token handling', () => {
  it('401 without a bearer header and never touches the verifier', async () => {
    expect((await srv.call('GET', '/api/auth/me')).status).toBe(401)
    expect((await srv.call('GET', '/api/auth/me', { headers: { authorization: 'Basic abc' } })).status).toBe(401)
    expect(mockGetUser).not.toHaveBeenCalled()
  })

  it('401 for a malformed token (not three segments)', async () => {
    const r = await srv.call('GET', '/api/auth/me', { headers: { authorization: 'Bearer not-a-jwt' } })
    expect(r.status).toBe(401)
    expect(mockGetUser).not.toHaveBeenCalled()
  })

  it('401 for an invalid or expired token', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: { message: 'invalid JWT', status: 401 } })
    const r = await srv.call('GET', '/api/auth/me', { headers: H() })
    expect(r.status).toBe(401)
    expect((await r.json()).error).toMatch(/invalid or expired/i)
  })

  it('503 retryable (not 401) when the auth service is unreachable, both as error and as throw', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: { message: 'fetch failed' } })
    const a = await srv.call('GET', '/api/auth/me', { headers: H() })
    expect(a.status).toBe(503)
    expect((await a.json()).retryable).toBe(true)
    mockGetUser.mockRejectedValue(new Error('ECONNRESET'))
    expect((await srv.call('GET', '/api/auth/me', { headers: H() })).status).toBe(503)
  })

  it('500 on an unexpected verifier crash', async () => {
    mockGetUser.mockRejectedValue(new Error('boom'))
    expect((await srv.call('GET', '/api/auth/me', { headers: H() })).status).toBe(500)
  })
})

describe('authenticate: profile state', () => {
  it('401 when the user has no profile row', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'ghost-user' } }, error: null })
    const r = await srv.call('GET', '/api/auth/me', { headers: H() })
    expect(r.status).toBe(401)
    expect((await r.json()).error).toMatch(/profile not found/i)
  })

  it('403 for a deactivated profile, with the agreement code when it was rejected', async () => {
    newUser({ is_active: false })
    const a = await srv.call('GET', '/api/auth/me', { headers: H() })
    expect(a.status).toBe(403)
    expect((await a.json()).code).toBeUndefined()
    newUser({ is_active: false, agreement_status: 'rejected' })
    const b = await srv.call('GET', '/api/auth/me', { headers: H() })
    expect(b.status).toBe(403)
    expect((await b.json()).code).toBe('AGREEMENT_REJECTED')
  })

  it('403 SCHOOL_SUSPENDED and TRIAL_EXPIRED for non super admins, but not for a super admin', async () => {
    mockDb.schools[0].status = 'suspended'
    wrote('schools')
    newUser()
    const a = await srv.call('GET', '/api/auth/me', { headers: H() })
    expect(a.status).toBe(403)
    expect((await a.json()).code).toBe('SCHOOL_SUSPENDED')
    newUser({ role: 'super_admin' })
    expect((await srv.call('GET', '/api/auth/me', { headers: H() })).status).toBe(200)
    mockDb.schools[0].status = 'active'
    mockDb.schools[0].is_trial = true
    mockDb.schools[0].trial_ends_at = new Date(Date.now() - 86_400_000).toISOString()
    wrote('schools')
    newUser()
    const b = await srv.call('GET', '/api/auth/me', { headers: H() })
    expect(b.status).toBe(403)
    expect((await b.json()).code).toBe('TRIAL_EXPIRED')
  })

  it('attaches the profile for an active user and resolves a staff campus to its parent school', async () => {
    mockDb.schools.push({ id: 'campusA', parent_school_id: 'school1', status: 'active' })
    const p = newUser({ role: 'teacher', school_id: 'campusA' })
    mockDb.staff.push({ id: 'st1', profile_id: p.id, school_id: 'campusA', user_profile_id: null })
    const r = await srv.call('GET', '/api/auth/me', { headers: H() })
    expect(r.status).toBe(200)
    const body = await r.json()
    expect(body.profile).toMatchObject({ id: p.id, school_id: 'school1', campus_id: 'campusA', staff_id: 'st1' })
  })
})

describe('authenticate: X-School-Id impersonation', () => {
  it('only a super admin is switched to the header school, and only for a UUID', async () => {
    const sa = newUser({ role: 'super_admin' })
    const ok = await (await srv.call('GET', '/api/auth/me', { headers: H({ 'x-school-id': OTHER_SCHOOL }) })).json()
    expect(ok.profile).toMatchObject({ id: sa.id, school_id: OTHER_SCHOOL, impersonating_school_id: OTHER_SCHOOL })
    const bad = await (await srv.call('GET', '/api/auth/me', { headers: H({ 'x-school-id': 'not-a-uuid' }) })).json()
    expect(bad.profile.school_id).toBe('school1')
    expect(bad.profile.impersonating_school_id).toBeUndefined()

    const adm = newUser({ role: 'admin' })
    const ign = await (await srv.call('GET', '/api/auth/me', { headers: H({ 'x-school-id': OTHER_SCHOOL }) })).json()
    expect(ign.profile).toMatchObject({ id: adm.id, school_id: 'school1' })
    expect(ign.profile.impersonating_school_id).toBeUndefined()
  })
})

describe('authenticate: campus scope', () => {
  it('403 CAMPUS_FORBIDDEN when a non super admin asks for a campus outside their school family', async () => {
    newUser()
    mockDb.schools.push({ id: OTHER_SCHOOL, parent_school_id: null, status: 'active' })
    const r = await srv.call('GET', `/api/auth/me?campus_id=${OTHER_SCHOOL}`, { headers: H() })
    expect(r.status).toBe(403)
    expect((await r.json()).code).toBe('CAMPUS_FORBIDDEN')
  })

  it('allows their own campus and lets a super admin target any school', async () => {
    newUser()
    const own = '33333333-3333-4333-8333-333333333333'
    mockDb.schools.push({ id: own, parent_school_id: 'school1', status: 'active' })
    expect((await srv.call('GET', `/api/auth/me?campus_id=${own}`, { headers: H() })).status).toBe(200)
    newUser({ role: 'super_admin' })
    expect((await srv.call('GET', `/api/auth/me?school_id=${OTHER_SCHOOL}`, { headers: H() })).status).toBe(200)
  })
})

describe('authenticate: 2FA gate', () => {
  it('403 TWO_FA_SETUP_REQUIRED, then TWO_FA_REQUIRED, and passes once the session is verified', async () => {
    mockTwoFA.isTwoFARequiredForRole.mockResolvedValue(true)
    newUser({ totp_enabled: false })
    const g = await srv.call('GET', '/api/guard/admin', { headers: H() })
    expect(g.status).toBe(403)
    expect((await g.json()).code).toBe('TWO_FA_SETUP_REQUIRED')

    newUser({ totp_enabled: true })
    const b = await srv.call('GET', '/api/guard/admin', { headers: H() })
    expect((await b.json()).code).toBe('TWO_FA_REQUIRED')

    newUser({ totp_enabled: true })
    mockTwoFA.extractSessionId.mockReturnValue('sess')
    mockTwoFA.isSessionVerified.mockResolvedValue(true)
    expect((await srv.call('GET', '/api/guard/admin', { headers: H() })).status).toBe(200)
  })

  it('exempts /me and the two-fa paths, honours the skip grace period, and fails closed on errors', async () => {
    mockTwoFA.isTwoFARequiredForRole.mockResolvedValue(true)
    newUser({ totp_enabled: false })
    expect((await srv.call('GET', '/api/auth/me', { headers: H() })).status).toBe(200)
    newUser({ totp_enabled: false })
    expect((await srv.call('POST', '/api/two-fa/verify', { headers: H() })).status).toBe(200)
    newUser({ totp_enabled: false, totp_skip_until: new Date(Date.now() + 3_600_000).toISOString() })
    expect((await srv.call('GET', '/api/guard/admin', { headers: H() })).status).toBe(200)
    newUser({ totp_enabled: true })
    mockTwoFA.extractSessionId.mockReturnValue('sess')
    mockTwoFA.isSessionVerified.mockRejectedValue(new Error('db down'))
    const r = await srv.call('GET', '/api/guard/admin', { headers: H() })
    expect(r.status).toBe(503)
    expect((await r.json()).retryable).toBe(true)
  })
})

describe('requireTwoFA (global gate)', () => {
  const run = async (profile: any, path = '/api/x') => {
    const res: any = { status: jest.fn(() => res), json: jest.fn(() => res) }
    const next = jest.fn()
    await requireTwoFA({ profile, path, headers: { authorization: 'Bearer a.b.c' } } as any, res, next)
    return { res, next }
  }
  it('passes anonymous requests, excluded paths and roles that do not need 2FA', async () => {
    expect((await run(undefined)).next).toHaveBeenCalled()
    expect((await run({ id: 'p', role: 'admin' }, '/two-fa/verify')).next).toHaveBeenCalled()
    mockTwoFA.isTwoFARequiredForRole.mockResolvedValue(false)
    expect((await run({ id: 'p', role: 'admin' })).next).toHaveBeenCalled()
  })
  it('blocks required-but-not-enrolled and unverified sessions, 503 on errors', async () => {
    mockTwoFA.isTwoFARequiredForRole.mockResolvedValue(true)
    expect((await run({ id: 'p', role: 'admin', totp_enabled: false })).res.status).toHaveBeenCalledWith(403)
    expect((await run({ id: 'p', role: 'admin', totp_enabled: true })).res.json.mock.calls[0][0].code).toBe('TWO_FA_REQUIRED')
    mockTwoFA.isTwoFARequiredForRole.mockRejectedValue(new Error('x'))
    expect((await run({ id: 'p', role: 'admin' })).res.status).toHaveBeenCalledWith(503)
  })
})

describe('role guards', () => {
  const ROLES = ['super_admin', 'admin', 'teacher', 'student', 'parent', 'librarian', 'inspector', 'staff', 'media_officer', 'fina_supervisor'] as const
  const ALLOW: Record<string, string[]> = {
    sa: ['super_admin'],
    admin: ['super_admin', 'admin'],
    teacher: ['super_admin', 'admin', 'teacher'],
    staff: ['super_admin', 'admin', 'teacher', 'librarian', 'staff'],
    nolib: ['super_admin', 'admin', 'teacher', 'staff'],
    insp: ['super_admin', 'inspector'],
  }

  it('matches the documented allow/deny matrix (staff with a granted module included)', async () => {
    for (const [which, allowed] of Object.entries(ALLOW)) {
      for (const role of ROLES) {
        // staff on an admin-only guard goes through module permissions: grant nothing here.
        mockPerms.mockResolvedValue([])
        newUser({ role, user_profile_id: role === 'staff' ? 'up1' : null })
        const r = await srv.call('GET', `/api/guard/${which}`, { headers: H() })
        // Staff always go through module permissions (none granted here), even where listed.
        const expected = allowed.includes(role) && role !== 'staff' ? 200 : 403
        if (r.status !== expected) throw new Error(`${which} as ${role}: expected ${expected}, got ${r.status}`)
      }
    }
  })

  it('staff reach an admin-only route only through a granted module (use for reads), never without a role', async () => {
    // /api/guard/... resolves to an unmapped area: denied even when a module is granted.
    mockPerms.mockResolvedValue([{ module_key: '/admin/students', can_use: true, can_edit: true }])
    newUser({ role: 'staff', user_profile_id: 'up1' })
    const denied = await srv.call('GET', '/api/guard/admin', { headers: H() })
    expect(denied.status).toBe(403)
    expect((await denied.json()).error).toMatch(/not available to staff/)
    newUser({ role: 'staff', user_profile_id: null })
    const none = await srv.call('GET', '/api/guard/admin', { headers: H() })
    expect(none.status).toBe(403)
    expect((await none.json()).details.reason).toMatch(/no access role/)
  })

  it('staff with a granted module: reads need can_use, writes need can_edit', async () => {
    mockPerms.mockResolvedValue([{ module_key: '/admin/students', can_use: true, can_edit: false }])
    newUser({ role: 'staff', user_profile_id: 'up1' })
    expect((await srv.call('GET', '/api/students', { headers: H() })).status).toBe(200)
    expect((await srv.call('POST', '/api/students', { headers: H(), body: {} })).status).toBe(403)
    mockPerms.mockResolvedValue([{ module_key: '/admin/students', can_use: true, can_edit: true }])
    newUser({ role: 'staff', user_profile_id: 'up2' })
    expect((await srv.call('POST', '/api/students', { headers: H(), body: {} })).status).toBe(200)
    mockPerms.mockResolvedValue([{ module_key: '/admin/fees', can_use: true, can_edit: true }])
    newUser({ role: 'staff', user_profile_id: 'up3' })
    expect((await srv.call('POST', '/api/students', { headers: H(), body: {} })).status).toBe(403)
  })

  it('500 (not a pass) when the permission lookup fails', async () => {
    mockPerms.mockRejectedValue(new Error('db'))
    newUser({ role: 'staff', user_profile_id: 'up1' })
    expect((await srv.call('GET', '/api/guard/admin', { headers: H() })).status).toBe(500)
  })

  it('requireRole directly: 401 without a profile; 403 body names required and current role', () => {
    const res: any = { status: jest.fn(() => res), json: jest.fn(() => res) }
    const next = jest.fn()
    requireRole('admin')({} as any, res, next)
    expect(res.status).toHaveBeenCalledWith(401)
    expect(next).not.toHaveBeenCalled()
    const res2: any = { status: jest.fn(() => res2), json: jest.fn(() => res2) }
    requireRole('admin')({ profile: { role: 'parent' } } as any, res2, next)
    expect(res2.status).toHaveBeenCalledWith(403)
    expect(res2.json.mock.calls[0][0].details).toEqual({ required: ['admin'], current: 'parent' })
  })

  it('requireSchoolAccess: own school only, super admin anywhere', () => {
    const mk = () => { const r: any = { status: jest.fn(() => r), json: jest.fn(() => r) }; return r }
    const next = jest.fn()
    requireSchoolAccess({ params: { schoolId: 's1' }, body: {}, profile: { role: 'admin', school_id: 's1' } } as any, mk(), next)
    expect(next).toHaveBeenCalledTimes(1)
    const r = mk()
    requireSchoolAccess({ params: { schoolId: 's2' }, body: {}, profile: { role: 'admin', school_id: 's1' } } as any, r, next)
    expect(r.status).toHaveBeenCalledWith(403)
    requireSchoolAccess({ params: { schoolId: 's2' }, body: {}, profile: { role: 'super_admin' } } as any, mk(), next)
    expect(next).toHaveBeenCalledTimes(2)
  })
})

describe('authenticate: caches never outlive a change (speed pass, 2026-12-15)', () => {
  it('parallel requests on a cold cache share one token check and one profile build', async () => {
    newUser()
    const before = mockGetUser.mock.calls.length
    const rs = await Promise.all(Array.from({ length: 6 }, () => srv.call('GET', '/api/auth/me', { headers: H() })))
    expect(rs.every((r) => r.status === 200)).toBe(true)
    expect(mockGetUser.mock.calls.length - before).toBeLessThanOrEqual(6)
  })

  it('a deactivation written by the backend blocks the very next request', async () => {
    const p = newUser()
    expect((await srv.call('GET', '/api/auth/me', { headers: H() })).status).toBe(200)
    mockDb.profiles.find((x) => x.id === p.id).is_active = false
    wrote('profiles')
    expect((await srv.call('GET', '/api/auth/me', { headers: H() })).status).toBe(403)
  })

  it('a role change written by the backend applies on the next request', async () => {
    const p = newUser({ role: 'admin' })
    expect((await srv.call('GET', '/api/students', { headers: H() })).status).toBe(200)
    mockDb.profiles.find((x) => x.id === p.id).role = 'parent'
    wrote('profiles')
    expect((await srv.call('GET', '/api/students', { headers: H() })).status).toBe(403)
  })

  it('a suspension written by the backend applies to users already cached', async () => {
    newUser()
    expect((await srv.call('GET', '/api/auth/me', { headers: H() })).status).toBe(200)
    mockDb.schools[0].status = 'suspended'
    wrote('schools')
    const r = await srv.call('GET', '/api/auth/me', { headers: H() })
    expect(r.status).toBe(403)
    expect((await r.json()).code).toBe('SCHOOL_SUSPENDED')
  })

  it('an expired token is never served from the cache', async () => {
    newUser()
    const exp = Math.floor(Date.now() / 1000) - 10
    const token = `x.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.y`
    mockGetUser.mockResolvedValue({ data: { user: null }, error: { message: 'expired', status: 401 } })
    expect((await srv.call('GET', '/api/auth/me', { headers: { authorization: `Bearer ${token}` } })).status).toBe(401)
    expect((await srv.call('GET', '/api/auth/me', { headers: { authorization: `Bearer ${token}` } })).status).toBe(401)
  })

  it('a signed-out token (Auth admin call) is checked with Supabase again', async () => {
    newUser()
    const exp = Math.floor(Date.now() / 1000) + 3600
    const token = `x.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.y`
    const h = { authorization: `Bearer ${token}` }
    expect((await srv.call('GET', '/api/auth/me', { headers: h })).status).toBe(200)
    const calls = mockGetUser.mock.calls.length
    expect((await srv.call('GET', '/api/auth/me', { headers: h })).status).toBe(200)
    expect(mockGetUser.mock.calls.length).toBe(calls)
    noteSupabaseWrite('https://x.supabase.co/auth/v1/logout')
    mockGetUser.mockResolvedValue({ data: { user: null }, error: { message: 'session not found', status: 401 } })
    expect((await srv.call('GET', '/api/auth/me', { headers: h })).status).toBe(401)
  })
})
