// Jahbadh Lab: access (beta roles / school switch), device limit and the real router guards,
// against an in-memory fake of the few Supabase calls used. Auth is stubbed.
const mockDb: Record<string, any[]> = {}
const mockFail: Record<string, { code?: string; message: string } | undefined> = {}
let mockClock = 0
let mockSeq = 0

jest.mock('../config/supabase', () => ({
  supabase: {
    from: (table: string) => {
      let op: 'select' | 'insert' | 'update' | 'delete' = 'select'
      let payload: any
      let order: { c: string; asc: boolean } | undefined
      let lim: number | undefined
      const filters: Array<(r: any) => boolean> = []
      const rows = () => (mockDb[table] ??= [])
      const run = (): { data: any; error: any } => {
        const fail = mockFail[table]
        if (fail) return { data: null, error: fail }
        const match = (r: any) => filters.every((f) => f(r))
        if (op === 'insert') {
          const row = { id: `00000000-0000-4000-8000-${String(++mockSeq).padStart(12, '0')}`, first_seen_at: new Date(++mockClock * 1000).toISOString(), last_seen_at: new Date(mockClock * 1000).toISOString(), ...payload }
          if (table === 'jahbadh_lab_devices' && rows().some((r) => r.profile_id === row.profile_id && r.device_id === row.device_id)) {
            return { data: null, error: { code: '23505', message: 'duplicate key' } }
          }
          rows().push(row)
          return { data: [row], error: null }
        }
        if (op === 'update') {
          const hit = rows().filter(match)
          hit.forEach((r) => Object.assign(r, payload))
          return { data: hit, error: null }
        }
        if (op === 'delete') {
          const hit = rows().filter(match)
          mockDb[table] = rows().filter((r) => !hit.includes(r))
          return { data: hit, error: null }
        }
        let out = rows().filter(match)
        if (order) out = [...out].sort((a, b) => (a[order!.c] < b[order!.c] ? -1 : 1) * (order!.asc ? 1 : -1))
        if (lim !== undefined) out = out.slice(0, lim)
        return { data: out, error: null }
      }
      const b: any = {
        select: () => b,
        insert: (p: any) => { op = 'insert'; payload = p; return b },
        update: (p: any) => { op = 'update'; payload = p; return b },
        delete: () => { op = 'delete'; return b },
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b },
        is: (c: string, v: unknown) => { filters.push((r) => (r[c] ?? null) === v); return b },
        in: (c: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[c])); return b },
        order: (c: string, o?: { ascending?: boolean }) => { order = { c, asc: o?.ascending !== false }; return b },
        limit: (n: number) => { lim = n; return b },
        maybeSingle: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error } },
        single: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error } },
        then: (resolve: any) => resolve(run()),
      }
      return b
    },
  },
}))

// Campus helpers: 'campus1' belongs to 'school1'.
jest.mock('./campus-validation', () => ({
  schoolRootId: async (id: string) => (id === 'campus1' ? 'school1' : id),
  schoolScopeIds: async (id: string) => (id === 'school1' ? ['school1', 'campus1'] : [id]),
}))
jest.mock('../middlewares/auth.middleware', () => ({
  authenticate: (req: any, _res: any, next: any) => {
    const role = req.headers['x-test-role']
    if (role) req.profile = { id: req.headers['x-test-profile'] ?? 'u1', role, school_id: req.headers['x-test-school'] ?? 'school1' }
    next()
  },
}))

import express from 'express'
import type { AddressInfo } from 'net'
import labRouter from '../routes/jahbadh-lab.routes'
import { checkAndRegisterLabDevice } from './lab-devices'

const SCHOOL = '11111111-1111-4111-8111-111111111111'
const A = 'device-aaaaaaaa'
const B = 'device-bbbbbbbb'

const check = (deviceId: string | null, over: Partial<Parameters<typeof checkAndRegisterLabDevice>[0]> = {}) =>
  checkAndRegisterLabDevice({ schoolId: 'school1', profileId: 'u1', role: 'student', deviceId, userAgent: 'Chrome Android', ...over })

beforeEach(() => {
  for (const k of Object.keys(mockDb)) delete mockDb[k]
  for (const k of Object.keys(mockFail)) delete mockFail[k]
  mockClock = 0
  mockSeq = 0
  process.env.JAHBADH_LAB_LINK_SECRET = 'secret'
  delete process.env.JAHBADH_LAB_BETA_ROLES
  mockDb.school_settings = [{ id: 's-set-1', school_id: 'school1', campus_id: null, jahbadh_lab_enabled: true, jahbadh_lab_device_limit: 1 }]
  mockDb.schools = [{ id: SCHOOL }]
})

describe('checkAndRegisterLabDevice', () => {
  it('registers up to the limit, refuses the next device and lets a known one back in', async () => {
    expect(await check(A)).toEqual({ allowed: true })
    const refused: any = await check(B)
    expect(refused).toMatchObject({ allowed: false, code: 'LAB_DEVICE_LIMIT', limit: 1 })
    expect(refused.devices).toHaveLength(1)
    expect(await check(A)).toEqual({ allowed: true })
    expect(mockDb.jahbadh_lab_devices).toHaveLength(1)
  })

  it('has no limit when the setting is empty and never limits a super admin', async () => {
    mockDb.school_settings[0].jahbadh_lab_device_limit = null
    expect(await check(A)).toEqual({ allowed: true })
    expect(await check(B)).toEqual({ allowed: true })
    expect(mockDb.jahbadh_lab_devices ?? []).toHaveLength(0)
    mockDb.school_settings[0].jahbadh_lab_device_limit = 1
    expect(await check(A, { role: 'super_admin' })).toEqual({ allowed: true })
    expect(await check(B, { role: 'super_admin' })).toEqual({ allowed: true })
    expect(mockDb.jahbadh_lab_devices ?? []).toHaveLength(0)
  })

  it('asks for a device id when a limit applies', async () => {
    expect(await check(null)).toMatchObject({ allowed: false, code: 'LAB_DEVICE_ID_REQUIRED' })
    expect(await check('short')).toMatchObject({ allowed: false, code: 'LAB_DEVICE_ID_REQUIRED' })
  })

  it('fails open only before the migration', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    mockFail.school_settings = { code: '42703', message: 'column does not exist' }
    expect(await check(A)).toEqual({ allowed: true })
    mockFail.school_settings = { code: '57014', message: 'statement timeout' }
    await expect(check(A)).rejects.toMatchObject({ code: '57014' })
    warn.mockRestore()
  })
})

describe('jahbadh-lab router', () => {
  let server: ReturnType<typeof app.listen>
  let base = ''
  const app = express()
  app.use(express.json())
  app.use('/api/jahbadh-lab', labRouter)
  beforeAll((done) => {
    server = app.listen(0, () => {
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/jahbadh-lab`
      done()
    })
  })
  afterAll((done) => { server.close(() => done()) })

  type Reply = { status: number; json: () => Promise<any> }
  const call = (method: string, path: string, role: string | null, extra: Record<string, string> = {}, body?: unknown): Promise<Reply> =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(role ? { 'x-test-role': role } : {}), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    }) as unknown as Promise<Reply>

  it('refuses a school that is not switched on, and a role outside the lab', async () => {
    mockDb.school_settings[0].jahbadh_lab_enabled = false
    const r = await call('GET', '/link?file=P-E-001.html', 'student', { 'x-device-id': A })
    expect(r.status).toBe(403)
    expect((await r.json()).code).toBe('LAB_BETA')
    mockDb.school_settings[0].jahbadh_lab_enabled = true
    expect((await call('GET', '/link?file=P-E-001.html', 'librarian', { 'x-device-id': A })).status).toBe(403)
    expect((await call('GET', '/link?file=P-E-001.html', 'super_admin')).status).toBe(200)
  })

  it('signs only real lab files and sends a signed link', async () => {
    const ok = await (await call('GET', '/link?file=P-E-001.html&lang=ar', 'student', { 'x-device-id': A })).json()
    expect(ok.data.url).toMatch(/\/P-E-001\.html\?lang=ar&md5=[\w-]+&expires=\d+$/)
    expect((await call('GET', '/link?file=index.html', 'student', { 'x-device-id': A })).status).toBe(400)
    expect((await call('GET', '/link?file=..%2Fx.html', 'student', { 'x-device-id': A })).status).toBe(400)
  })

  it('answers 409 LAB_DEVICE_LIMIT with the devices for a second device; the catalog never counts', async () => {
    expect((await call('GET', '/link?file=P-E-001.html', 'student', { 'x-device-id': A })).status).toBe(200)
    const over = await call('GET', '/link?file=P-E-002.html', 'student', { 'x-device-id': B })
    expect(over.status).toBe(409)
    const body = await over.json()
    expect(body.code).toBe('LAB_DEVICE_LIMIT')
    expect(body.data.limit).toBe(1)
    expect(body.data.devices).toHaveLength(1)
    expect((await call('GET', '/link?file=catalog.json', 'student', { 'x-device-id': B })).status).toBe(200)
  })

  it('lets a user release their own device and then open on the new one', async () => {
    await call('GET', '/link?file=P-E-001.html', 'student', { 'x-device-id': A })
    const mine = await (await call('GET', '/my-devices', 'student', { 'x-device-id': B })).json()
    expect(mine.data.limit).toBe(1)
    expect(mine.data.devices).toHaveLength(1)
    const id = mine.data.devices[0].id
    expect((await call('DELETE', `/my-devices/${id}`, 'student')).status).toBe(200)
    expect((await call('DELETE', `/my-devices/${id}`, 'student')).status).toBe(404)
    expect((await call('GET', '/link?file=P-E-001.html', 'student', { 'x-device-id': B })).status).toBe(200)
  })

  it('keeps the device-limit endpoints for the super admin only, and validates the limit', async () => {
    for (const role of ['admin', 'teacher', 'student', 'parent']) {
      expect((await call('GET', `/device-limit?school_id=${SCHOOL}`, role)).status).toBe(403)
      expect((await call('PUT', '/device-limit', role, {}, { school_id: SCHOOL, limit: 3 })).status).toBe(403)
      expect((await call('GET', `/devices?school_id=${SCHOOL}`, role)).status).toBe(403)
    }
    const set = await call('PUT', '/device-limit', 'super_admin', {}, { school_id: SCHOOL, limit: 3 })
    expect(set.status).toBe(200)
    expect((await (await call('GET', `/device-limit?school_id=${SCHOOL}`, 'super_admin')).json()).data.limit).toBe(3)
    for (const limit of [0, 21, 1.5, '3', undefined]) {
      expect((await call('PUT', '/device-limit', 'super_admin', {}, { school_id: SCHOOL, limit })).status).toBe(400)
    }
    expect((await call('PUT', '/device-limit', 'super_admin', {}, { school_id: SCHOOL, limit: null })).status).toBe(200)
    mockFail.school_settings = { code: '42703', message: 'column does not exist' }
    const res = await call('PUT', '/device-limit', 'super_admin', {}, { school_id: SCHOOL, limit: 2 })
    expect(res.status).toBe(503)
    expect((await res.json()).code).toBe('not_migrated')
  })

  it('lets the super admin list, remove and reset devices', async () => {
    const U = '00000000-0000-4000-8000-0000000000b1'
    mockDb.school_settings = [{ id: 'x', school_id: SCHOOL, campus_id: null, jahbadh_lab_device_limit: 5 }]
    mockDb.profiles = [{ id: U, first_name: 'Ali', last_name: 'Khan', role: 'student' }]
    mockDb.jahbadh_lab_devices = [
      { id: '00000000-0000-4000-8000-0000000000a1', school_id: SCHOOL, profile_id: U, device_id: A, label: 'Chrome on Android', platform: 'android', first_seen_at: '2026-01-01T00:00:00Z', last_seen_at: '2026-01-02T00:00:00Z' },
      { id: '00000000-0000-4000-8000-0000000000a2', school_id: SCHOOL, profile_id: U, device_id: B, label: 'Edge on Windows', platform: 'windows', first_seen_at: '2026-01-01T00:00:00Z', last_seen_at: '2026-01-03T00:00:00Z' },
    ]
    const list = await (await call('GET', `/devices?school_id=${SCHOOL}`, 'super_admin')).json()
    expect(list.data[0]).toMatchObject({ user_name: 'Ali Khan', label: 'Edge on Windows' })
    expect(list.data[0].user_agent).toBeUndefined()
    expect((await call('DELETE', '/devices/00000000-0000-4000-8000-0000000000a1', 'super_admin')).status).toBe(200)
    expect((await call('DELETE', '/devices/00000000-0000-4000-8000-0000000000a1', 'super_admin')).status).toBe(404)
    const reset = await (await call('DELETE', `/devices/user/${U}?school_id=${SCHOOL}`, 'super_admin')).json()
    expect(reset.data.deleted).toBe(1)
  })

  it('manages the school switch for the super admin only', async () => {
    mockDb.school_settings = [{ id: 'x', school_id: SCHOOL, campus_id: null, jahbadh_lab_enabled: false }]
    expect((await call('PUT', '/school-access', 'admin', {}, { school_id: SCHOOL, enabled: true })).status).toBe(403)
    expect((await call('PUT', '/school-access', 'super_admin', {}, { school_id: SCHOOL, enabled: 'yes' })).status).toBe(400)
    expect((await call('PUT', '/school-access', 'super_admin', {}, { school_id: SCHOOL, enabled: true })).status).toBe(200)
    expect((await (await call('GET', `/school-access?school_id=${SCHOOL}`, 'super_admin')).json()).data.enabled).toBe(true)
  })
})
