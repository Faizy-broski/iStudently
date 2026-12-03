// Push routes: sign-in, admin-only stats/test, web-push endpoint validation, phone (Expo) token
// registration into mobile_push_tokens.
const mockDb: Record<string, any[]> = {}

jest.mock('../config/supabase', () => {
  const { createFakeSupabase } = require('../test-utils/fake-db')
  return { supabase: createFakeSupabase(mockDb), supabaseAuth: {} }
})
jest.mock('../services/module-access.service', () => ({
  ...jest.requireActual('../services/module-access.service'),
  loadProfilePermissions: async () => [],
}))
jest.mock('../middlewares/auth.middleware', () => ({
  authenticate: (require('../test-utils/fake-db') as typeof import('../test-utils/fake-db')).stubAuthenticate,
}))

import pushRouter from './push-notifications.routes'
import { serve } from '../test-utils/fake-db'

let srv: ReturnType<typeof serve>
beforeAll(() => { srv = serve(pushRouter, '/api/push') })
afterAll(() => srv.close())
beforeEach(() => {
  for (const k of Object.keys(mockDb)) delete mockDb[k]
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => jest.restoreAllMocks())

const as = (role: string, id = `p-${role}`) => ({ 'x-test-role': role, 'x-test-profile': id, 'x-test-school': 'school1' })
const TOKEN = 'ExponentPushToken[abc123_-XYZ]'

describe('push: authentication and admin routes', () => {
  it('401 on every route without a sign-in', async () => {
    const routes: Array<[string, string]> = [
      ['GET', '/vapid-public-key'], ['POST', '/subscribe'], ['DELETE', '/subscribe'], ['POST', '/devices'],
      ['DELETE', '/devices'], ['GET', '/stats'], ['POST', '/test'],
    ]
    for (const [m, p] of routes) {
      const r = await srv.call(m, `/api/push${p}`, { body: m === 'GET' ? undefined : {} })
      if (r.status !== 401) throw new Error(`${m} ${p} gave ${r.status}`)
    }
  })

  it('stats and test are admin only', async () => {
    for (const role of ['teacher', 'student', 'parent', 'librarian', 'staff', 'inspector']) {
      expect((await srv.call('GET', '/api/push/stats', { headers: as(role) })).status).toBe(403)
      expect((await srv.call('POST', '/api/push/test', { headers: as(role), body: {} })).status).toBe(403)
    }
  })
})

describe('push: web subscribe validation', () => {
  const keys = { p256dh: 'k', auth: 'a' }
  const sub = (body: unknown) => srv.call('POST', '/api/push/subscribe', { headers: as('student'), body: body as any })

  it('400 for missing endpoint/keys and for non-https, local or private endpoints (SSRF guard)', async () => {
    expect((await sub({})).status).toBe(400)
    expect((await sub({ endpoint: 'https://push.example.com/x' })).status).toBe(400)
    for (const endpoint of [
      'http://push.example.com/x', 'https://localhost/x', 'https://127.0.0.1/x', 'https://10.0.0.5/x', 'https://192.168.1.1/x',
      'https://169.254.169.254/latest', 'https://172.16.0.1/x', 'https://intranet/x', 'not a url', 'https://[::1]/x', 5,
    ]) {
      const r = await sub({ endpoint, keys })
      if (r.status !== 400) throw new Error(`endpoint ${String(endpoint)} gave ${r.status}`)
    }
    expect(mockDb.push_subscriptions ?? []).toHaveLength(0)
  })

  it('unsubscribe needs an endpoint', async () => {
    expect((await srv.call('DELETE', '/api/push/subscribe', { headers: as('student'), body: {} })).status).toBe(400)
  })
})

describe('push: phone token registration (mobile_push_tokens)', () => {
  const reg = (body: unknown, role = 'parent', id?: string) => srv.call('POST', '/api/push/devices', { headers: as(role, id), body: body as any })

  it('400 for a bad token shape or platform, and nothing is stored', async () => {
    for (const body of [
      {}, { token: TOKEN }, { token: TOKEN, platform: 'web' }, { token: 'abc', platform: 'ios' },
      { token: 'ExponentPushToken[]', platform: 'ios' }, { token: 'Bearer secret', platform: 'android' },
      { token: ['ExponentPushToken[a]'], platform: 'ios' }, { token: `${TOKEN}; DROP TABLE x`, platform: 'ios' },
    ]) {
      const r = await reg(body)
      if (r.status !== 400) throw new Error(`${JSON.stringify(body)} gave ${r.status}`)
    }
    expect(mockDb.mobile_push_tokens ?? []).toHaveLength(0)
  })

  it('stores the token against the signed-in profile and school, from the token not from the body', async () => {
    const r = await reg({ token: TOKEN, platform: 'ios', device_name: 'iPhone', app_version: '1.0.0', profile_id: 'someone-else', school_id: 'evil' }, 'parent', 'par1')
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ success: true })
    expect(mockDb.mobile_push_tokens).toHaveLength(1)
    expect(mockDb.mobile_push_tokens[0]).toMatchObject({ profile_id: 'par1', school_id: 'school1', token: TOKEN, platform: 'ios', is_active: true })
  })

  it('works for every role (students, parents, teachers, librarians, ...)', async () => {
    for (const role of ['student', 'parent', 'teacher', 'librarian', 'inspector', 'staff', 'admin', 'super_admin']) {
      expect((await reg({ token: TOKEN, platform: 'android' }, role)).status).toBe(200)
    }
  })

  it('unregister deactivates only the caller\'s own row', async () => {
    mockDb.mobile_push_tokens = [
      { profile_id: 'par1', token: TOKEN, is_active: true },
      { profile_id: 'par2', token: 'ExponentPushToken[other]', is_active: true },
    ]
    expect((await srv.call('DELETE', '/api/push/devices', { headers: as('parent', 'par1'), body: {} })).status).toBe(400)
    expect((await srv.call('DELETE', '/api/push/devices', { headers: as('parent', 'par2'), body: { token: TOKEN } })).status).toBe(200)
    expect(mockDb.mobile_push_tokens[0].is_active).toBe(true) // par2 cannot switch off par1's phone
    expect((await srv.call('DELETE', '/api/push/devices', { headers: as('parent', 'par1'), body: { token: TOKEN } })).status).toBe(200)
    expect(mockDb.mobile_push_tokens[0].is_active).toBe(false)
    expect(mockDb.mobile_push_tokens[1].is_active).toBe(true)
  })

  it('a save failure is a generic 500 with no internals', async () => {
    mockDb.mobile_push_tokens = undefined as any
    const spy = jest.spyOn(require('../services/push-notifications.service').pushNotificationsService, 'registerDevice').mockRejectedValue(new Error('SECRET db detail'))
    const r = await reg({ token: TOKEN, platform: 'ios' })
    spy.mockRestore()
    expect(r.status).toBe(500)
    expect(await r.text()).not.toContain('SECRET')
  })
})
