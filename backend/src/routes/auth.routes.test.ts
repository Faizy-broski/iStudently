// Real auth router: sign-in required everywhere, rate-limit wiring on change-password and
// delete-account, admin-only force-password-change routes, last-login self-or-admin.
const mockCalls: string[] = []

jest.mock('../config/supabase', () => ({ supabase: { from: jest.fn() }, supabaseAuth: {} }))
jest.mock('../services/module-access.service', () => ({
  ...jest.requireActual('../services/module-access.service'),
  loadProfilePermissions: async () => [],
}))
jest.mock('../middlewares/auth.middleware', () => ({
  authenticate: (require('../test-utils/fake-db') as typeof import('../test-utils/fake-db')).stubAuthenticate,
}))
jest.mock('../controllers/auth.controller', () => {
  const h = (name: string) => (req: any, res: any) => {
    mockCalls.push(name)
    if (req.body?.fail) return res.status(400).json({ success: false, error: 'nope' })
    res.json({ success: true, handler: name })
  }
  return {
    changePassword: h('changePassword'), deleteAccount: h('deleteAccount'), getMe: h('getMe'),
    getMyContext: h('getMyContext'), updateProfile: h('updateProfile'), updateLanguage: h('updateLanguage'),
    forcePasswordChangeStatus: h('fpcStatus'), forcePasswordChange: h('fpc'), resetForcePasswordChange: h('fpcReset'),
    getLastLogin: h('getLastLogin'),
  }
})

import authRouter from './auth.routes'
import { serve } from '../test-utils/fake-db'

let srv: ReturnType<typeof serve>
beforeAll(() => { srv = serve(authRouter, '/api/auth') })
afterAll(() => srv.close())
beforeEach(() => { mockCalls.length = 0 })

const as = (role: string, id = `p-${role}-${Math.random()}`) => ({ 'x-test-role': role, 'x-test-profile': id })

describe('auth routes: authentication required', () => {
  it('401 on every route without a sign-in, and no handler runs', async () => {
    const routes: Array<[string, string]> = [
      ['POST', '/change-password'], ['POST', '/delete-account'], ['GET', '/me'], ['GET', '/me/context'],
      ['PUT', '/profile'], ['PATCH', '/language'], ['GET', '/force-password-change/status'],
      ['POST', '/force-password-change'], ['POST', '/force-password-change/reset'], ['GET', '/last-login/abc'],
    ]
    for (const [m, p] of routes) {
      const r = await srv.call(m, `/api/auth${p}`, { body: m === 'GET' ? undefined : {} })
      if (r.status !== 401) throw new Error(`${m} ${p} gave ${r.status}`)
    }
    expect(mockCalls).toEqual([])
  })
})

describe('change-password and delete-account rate limits', () => {
  it('change-password: only failed attempts count; the 6th failure in the window is a 429 RATE_LIMITED', async () => {
    const h = as('student', 'cp-user')
    for (let i = 0; i < 8; i++) expect((await srv.call('POST', '/api/auth/change-password', { headers: h, body: {} })).status).toBe(200)
    for (let i = 0; i < 5; i++) expect((await srv.call('POST', '/api/auth/change-password', { headers: h, body: { fail: true } })).status).toBe(400)
    const blocked = await srv.call('POST', '/api/auth/change-password', { headers: h, body: { fail: true } })
    expect(blocked.status).toBe(429)
    expect(await blocked.json()).toMatchObject({ success: false, code: 'RATE_LIMITED' })
    // The limit is per account: another user is unaffected, and the blocked one never reaches the handler.
    const before = mockCalls.length
    expect((await srv.call('POST', '/api/auth/change-password', { headers: h, body: {} })).status).toBe(429)
    expect(mockCalls.length).toBe(before)
    expect((await srv.call('POST', '/api/auth/change-password', { headers: as('student', 'cp-other'), body: {} })).status).toBe(200)
  })

  it('delete-account: every call counts, the 4th in an hour is a 429', async () => {
    const h = as('parent', 'del-user')
    for (let i = 0; i < 3; i++) expect((await srv.call('POST', '/api/auth/delete-account', { headers: h, body: {} })).status).toBe(200)
    expect((await srv.call('POST', '/api/auth/delete-account', { headers: h, body: {} })).status).toBe(429)
    expect(mockCalls.filter((c) => c === 'deleteAccount')).toHaveLength(3)
  })
})

describe('own-profile routes work for any signed-in role', () => {
  it('me, me/context, profile, language', async () => {
    for (const role of ['student', 'parent', 'teacher', 'librarian', 'inspector']) {
      const h = as(role)
      expect((await srv.call('GET', '/api/auth/me', { headers: h })).status).toBe(200)
      expect((await srv.call('GET', '/api/auth/me/context', { headers: h })).status).toBe(200)
      expect((await srv.call('PUT', '/api/auth/profile', { headers: h, body: {} })).status).toBe(200)
      expect((await srv.call('PATCH', '/api/auth/language', { headers: h, body: {} })).status).toBe(200)
    }
  })
})

describe('force-password-change is admin only', () => {
  const routes: Array<[string, string]> = [
    ['GET', '/force-password-change/status'], ['POST', '/force-password-change'], ['POST', '/force-password-change/reset'],
  ]
  it('403 for every non-admin role (staff with no module grant included)', async () => {
    for (const role of ['teacher', 'student', 'parent', 'librarian', 'inspector', 'staff', 'media_officer']) {
      for (const [m, p] of routes) {
        const r = await srv.call(m, `/api/auth${p}`, { headers: as(role), body: m === 'GET' ? undefined : {} })
        if (r.status !== 403) throw new Error(`${role} ${m} ${p} gave ${r.status}`)
      }
    }
    expect(mockCalls).toEqual([])
  })
  it('admin and super admin reach the handlers', async () => {
    for (const role of ['admin', 'super_admin']) {
      for (const [m, p] of routes) {
        expect((await srv.call(m, `/api/auth${p}`, { headers: as(role), body: m === 'GET' ? undefined : {} })).status).toBe(200)
      }
    }
    expect(mockCalls).toHaveLength(6)
  })
})

describe('last-login: self or admin', () => {
  it('a user may read only their own; admins any', async () => {
    expect((await srv.call('GET', '/api/auth/last-login/me-1', { headers: as('teacher', 'me-1') })).status).toBe(200)
    expect((await srv.call('GET', '/api/auth/last-login/someone-else', { headers: as('teacher', 'me-1') })).status).toBe(403)
    expect((await srv.call('GET', '/api/auth/last-login/someone-else', { headers: as('student', 'me-2') })).status).toBe(403)
    expect((await srv.call('GET', '/api/auth/last-login/someone-else', { headers: as('admin') })).status).toBe(200)
  })
})
