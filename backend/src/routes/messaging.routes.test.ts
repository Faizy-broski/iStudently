// Messaging router with the real controller and service: sign-in, validation, the parent /
// librarian / student limits (refused before any recipient is looked up), and admin-only routes.
const mockDb: Record<string, any[]> = {}

jest.mock('../config/supabase', () => {
  const { createFakeSupabase } = require('../test-utils/fake-db')
  return { supabase: createFakeSupabase(mockDb), supabaseAuth: {} }
})
jest.mock('../services/module-access.service', () => ({
  ...jest.requireActual('../services/module-access.service'),
  loadProfilePermissions: async () => [],
}))
jest.mock('../utils/campus-validation', () => ({
  getEffectiveSchoolId: async (schoolId: string) => schoolId,
  schoolScopeIds: async (id: string) => [id],
  schoolRootId: async (id: string) => id,
  requestedCampusIds: () => [],
  campusIdsAllowed: async (_own: string, ids: string[]) => ids.every((i) => i === 'school1'),
}))
jest.mock('../middlewares/auth.middleware', () => ({
  authenticate: (require('../test-utils/fake-db') as typeof import('../test-utils/fake-db')).stubAuthenticate,
}))

import messagingRouter from './messaging.routes'
import { serve } from '../test-utils/fake-db'

let srv: ReturnType<typeof serve>
beforeAll(() => { srv = serve(messagingRouter, '/api/messaging') })
afterAll(() => srv.close())
beforeEach(() => {
  for (const k of Object.keys(mockDb)) delete mockDb[k]
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => jest.restoreAllMocks())

const as = (role: string, id = `p-${role}`) => ({ 'x-test-role': role, 'x-test-profile': id })
const ids = (n: number) => Array.from({ length: n }, (_, i) => `recipient-${i}`)
const send = (role: string, body: Record<string, unknown>, id?: string) =>
  srv.call('POST', '/api/messaging/send', { headers: as(role, id), body: { subject: 'Hi', body: 'Hello', ...body } })

describe('messaging: authentication', () => {
  it('401 on every route without a sign-in', async () => {
    const routes: Array<[string, string]> = [
      ['POST', '/send'], ['GET', '/recipients'], ['GET', '/unread-count'], ['GET', '/'], ['GET', '/templates'],
      ['POST', '/templates'], ['PUT', '/templates/x'], ['DELETE', '/templates/x'], ['GET', '/settings'], ['PUT', '/settings'],
      ['GET', '/teacher-allowed-staff'], ['PUT', '/teacher-allowed-staff'], ['GET', '/abc'], ['PUT', '/abc/archive'], ['DELETE', '/abc'],
    ]
    for (const [m, p] of routes) {
      const r = await srv.call(m, `/api/messaging${p}`, { body: m === 'GET' ? undefined : {} })
      if (r.status !== 401) throw new Error(`${m} ${p} gave ${r.status}`)
    }
  })
})

describe('messaging: send validation', () => {
  it('400 for no recipients, missing subject, missing body, and malformed attachments', async () => {
    expect((await send('admin', { recipient_ids: [] })).status).toBe(400)
    expect((await send('admin', {})).status).toBe(400)
    expect((await send('admin', { recipient_ids: ['a'], subject: '  ' })).status).toBe(400)
    expect((await send('admin', { recipient_ids: ['a'], body: '' })).status).toBe(400)
    expect((await send('admin', { recipient_ids: ['a'], attachments: 'x' })).status).toBe(400)
    expect((await send('admin', { recipient_ids: ['a'], attachments: [{ name: 'x' }] })).status).toBe(400)
    expect((await send('admin', { recipient_ids: ['a'], attachments: [null] })).status).toBe(400)
  })
})

describe('messaging: role limits', () => {
  it('a librarian can neither send nor list recipients', async () => {
    const r = await send('librarian', { recipient_ids: ['a'] })
    expect(r.status).toBe(403)
    expect((await r.json()).error).toMatch(/librarians cannot/i)
    expect(mockDb.messages ?? []).toHaveLength(0)
    const rec = await srv.call('GET', '/api/messaging/recipients?type=teachers', { headers: as('librarian') })
    expect(rec.status).toBe(200)
    expect((await rec.json()).data).toEqual([])
  })

  it('a parent may message at most 20 people at once, counting duplicates once and themselves not at all', async () => {
    const over = await send('parent', { recipient_ids: ids(21) }, 'par1')
    expect(over.status).toBe(403)
    expect((await over.json()).error).toMatch(/at most 20/)
    // 20 distinct + the sender + duplicates is not "over", so it moves on to the allow-list check.
    const edge = await send('parent', { recipient_ids: [...ids(20), 'par1', 'recipient-0'] }, 'par1')
    expect((await edge.json()).error).not.toMatch(/at most 20/)
  })

  it('a parent can only attach http(s) links', async () => {
    for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,x', 'ftp://x/y']) {
      const r = await send('parent', { recipient_ids: ['t1'], attachments: [{ url, name: 'a', mime_type: 'x', size: 1, path: 'p' }] }, 'par1')
      expect(r.status).toBe(403)
      expect((await r.json()).error).toMatch(/invalid attachment/i)
    }
  })

  it('a parent cannot message someone who is not their child\'s teacher, an admin or approved staff', async () => {
    mockDb.parent_student_links = []
    mockDb.parents = [{ id: 'pr1', profile_id: 'par1', school_id: 'school1' }]
    const r = await send('parent', { recipient_ids: ['some-student-profile'] }, 'par1')
    expect(r.status).toBe(403)
    expect((await r.json()).error).toMatch(/children's teachers/)
  })

  it('a student cannot message a profile outside their school family', async () => {
    mockDb.profiles = [{ id: 'outsider', school_id: 'other-school', role: 'teacher' }]
    const r = await send('student', { recipient_ids: ['outsider'] }, 'stu1')
    expect(r.status).toBe(403)
  })
})

describe('messaging: reads and admin-only routes', () => {
  it('400 for an invalid inbox view or recipient type', async () => {
    expect((await srv.call('GET', '/api/messaging/?view=trash', { headers: as('teacher') })).status).toBe(400)
    expect((await srv.call('GET', '/api/messaging/recipients?type=everyone', { headers: as('teacher') })).status).toBe(400)
  })

  it('settings are super-admin only; the teacher whitelist is admin only', async () => {
    for (const role of ['admin', 'teacher', 'student', 'parent', 'librarian', 'staff']) {
      for (const [m, p] of [['GET', '/settings'], ['PUT', '/settings']] as const) {
        const r = await srv.call(m, `/api/messaging${p}`, { headers: as(role), body: m === 'PUT' ? {} : undefined })
        if (r.status !== 403) throw new Error(`${role} ${m} ${p} gave ${r.status}`)
      }
    }
    for (const role of ['teacher', 'student', 'parent', 'librarian', 'staff']) {
      for (const m of ['GET', 'PUT']) {
        const r = await srv.call(m, '/api/messaging/teacher-allowed-staff', { headers: as(role), body: m === 'PUT' ? {} : undefined })
        if (r.status !== 403) throw new Error(`${role} ${m} whitelist gave ${r.status}`)
      }
    }
  })
})
