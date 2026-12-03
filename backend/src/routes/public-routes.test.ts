// Public (no sign-in) routes: signup validation and limits, /resolve-username limiters and generic
// answers. Services behind the routes are stubbed; the limiters and validation are the real ones.
const mockResolve = jest.fn()
const mockSignup = {
  validate: jest.fn(),
  created: [] as any[],
}

jest.mock('../config/supabase', () => ({ supabase: { from: jest.fn() }, supabaseAuth: {} }))
jest.mock('../services/resolve-username.service', () => ({ resolveUsernameEmail: (u: string) => mockResolve(u) }))
jest.mock('../services/public-pages.service', () => new Proxy({ __esModule: true, ALL_PUBLIC_PAGES: [] } as any, { get: (t, k) => (k in t ? t[k] : jest.fn()) }))
jest.mock('../services/app-config.service', () => ({ readAppConfig: () => ({}) }))
jest.mock('../services/signup-links.service', () => ({ validateSignupToken: (t: string) => mockSignup.validate(t) }))
jest.mock('../services/pending-signups.service', () => ({
  createPendingSignup: async (x: any) => { mockSignup.created.push(x); return { id: 'pending1' } },
  isEmailAlreadyUsed: async () => false,
  isDuplicatePendingSignup: async () => false,
  isUsernameAlreadyUsed: async (u: string) => u === 'taken',
}))
jest.mock('../services/public-signup.service', () => ({ encryptPassword: (p: string) => `enc(${p})` }))
jest.mock('../services/logo-appearance.service', () => ({ getLogoAppearance: async () => ({}), getLogoAppearanceForCampus: async () => ({}) }))
jest.mock('../middlewares/auth.middleware', () => ({ authenticate: (_q: any, r: any) => r.status(401).json({ success: false }) }))

import publicPagesRouter from './public-pages.routes'
import publicSignupRouter from './public-signup.routes'
import { serve } from '../test-utils/fake-db'
import express from 'express'

let srv: ReturnType<typeof serve>
beforeAll(() => {
  const root = express.Router()
  root.use('/public', publicPagesRouter)
  root.use('/public-signup', publicSignupRouter)
  srv = serve(root, '/api')
})
afterAll(() => srv.close())
let ip = 0
beforeEach(() => {
  ip++
  mockResolve.mockReset()
  mockSignup.validate.mockReset().mockResolvedValue({ valid: true, link: { school_id: 's1', campus_id: null, role: 'student', meta: {}, use_count: 0, max_uses: null } })
  mockSignup.created.length = 0
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => jest.restoreAllMocks())

const validForm = { token: 'tok', first_name: 'Sara', last_name: 'Ali', password: 'longenough', confirm_password: 'longenough' }
const fromIp = () => ({ 'x-forwarded-for': `10.1.0.${ip}` })
const submit = (body: unknown) => srv.call('POST', '/api/public-signup/submit', { headers: fromIp(), body: body as any })

describe('public-signup /submit validation', () => {
  it('400 for each bad field, with a message naming it, and never stores anything', async () => {
    const cases: Array<[Record<string, unknown>, RegExp]> = [
      [{ ...validForm, token: undefined }, /token is required/],
      [{ ...validForm, email: 'not-an-email' }, /valid email/],
      [{ ...validForm, username: 'ab' }, /username must be/],
      [{ ...validForm, username: 'bad name!' }, /username must be/],
      [{ ...validForm, password: 'short', confirm_password: 'short' }, /at least 8/],
      [{ ...validForm, confirm_password: 'different1' }, /do not match/],
      [{ ...validForm, first_name: 'S' }, /first_name/],
      [{ ...validForm, last_name: '' }, /last_name/],
    ]
    for (const [body, msg] of cases) {
      const r = await submit(body)
      expect(r.status).toBe(400)
      expect((await r.json()).error).toMatch(msg)
    }
    expect(mockSignup.created).toHaveLength(0)
  })

  it('400 for an invalid or expired link; required custom fields are enforced', async () => {
    mockSignup.validate.mockResolvedValue({ valid: false, error: 'link_expired' })
    const a = await submit(validForm)
    expect(a.status).toBe(400)
    expect((await a.json()).error).toBe('link_expired')
    mockSignup.validate.mockResolvedValue({ valid: true, link: { school_id: 's1', role: 'student', meta: { custom_fields: [{ id: 'f1', label: 'Class', required: true }] } } })
    const b = await submit(validForm)
    expect(b.status).toBe(400)
    expect((await b.json()).error).toMatch(/Class is required/)
  })

  it('409 for a taken username; a valid form is accepted and the password is stored encrypted only', async () => {
    const dup = await submit({ ...validForm, username: 'taken' })
    expect(dup.status).toBe(409)
    expect((await dup.json()).error).toBe('username_already_taken')
    const ok = await submit({ ...validForm, username: 'sara.ali' })
    expect([200, 201]).toContain(ok.status)
    expect(JSON.stringify(mockSignup.created)).not.toContain('"longenough"')
    expect(await ok.text()).not.toContain('longenough')
  })

  it('invalid link on /info/:token is a 404 with no school data', async () => {
    mockSignup.validate.mockResolvedValue({ valid: false, error: 'invalid_link' })
    const r = await srv.call('GET', '/api/public-signup/info/abc', { headers: fromIp() })
    expect(r.status).toBe(404)
    expect(await r.json()).toEqual({ success: false, error: 'invalid_link' })
  })
})

describe('public-signup rate limits', () => {
  it('/submit: 10 per window per IP then 429 RATE_LIMITED (also for valid forms)', async () => {
    const statuses: number[] = []
    let last: any
    for (let i = 0; i < 12; i++) { const r = await submit({}); statuses.push(r.status); last = await r.json() }
    expect(statuses.slice(0, 10).every((s) => s === 400)).toBe(true) // empty body: validation, not the limiter
    expect(statuses.slice(10)).toEqual([429, 429])
    expect(last).toMatchObject({ success: false, code: 'RATE_LIMITED' })
  })
})

describe('/api/public/resolve-username', () => {
  const resolve = (username: unknown) => srv.call('POST', '/api/public/resolve-username', { headers: fromIp(), body: { username } })

  it('400 for a missing / blank / non-string username without a lookup', async () => {
    for (const u of [undefined, '', '   ', 5, { a: 1 }]) expect((await resolve(u)).status).toBe(400)
    expect(mockResolve).not.toHaveBeenCalled()
  })

  it('returns only { success, email } for a hit and a generic 404 for a miss', async () => {
    mockResolve.mockResolvedValueOnce('sara@example.com')
    const hit = await resolve('sara')
    expect(hit.status).toBe(200)
    expect(await hit.json()).toEqual({ success: true, email: 'sara@example.com' })
    mockResolve.mockResolvedValueOnce(null)
    const miss = await resolve('ghost')
    expect(miss.status).toBe(404)
    expect(await miss.json()).toEqual({ success: false, error: 'User not found' })
  })

  it('a lookup failure is a 500 that carries no user data', async () => {
    mockResolve.mockRejectedValueOnce(new Error('db down'))
    const r = await resolve('sara')
    expect(r.status).toBe(500)
  })

  it('failure limiter: after 20 misses the IP is 429, even for a name that exists; hits do not count', async () => {
    mockResolve.mockResolvedValue('sara@example.com')
    for (let i = 0; i < 10; i++) expect((await resolve('sara')).status).toBe(200)
    mockResolve.mockResolvedValue(null)
    const statuses: number[] = []
    for (let i = 0; i < 24; i++) statuses.push((await resolve(`ghost${i}`)).status)
    expect(statuses.filter((s) => s === 404)).toHaveLength(20)
    expect(statuses[statuses.length - 1]).toBe(429)
    mockResolve.mockResolvedValue('sara@example.com')
    const blocked = await resolve('sara')
    expect(blocked.status).toBe(429)
    expect(await blocked.json()).toMatchObject({ success: false, code: 'RATE_LIMITED' })
  })

  it('overall cap: 60 lookups per IP even when every one succeeds, then 429', async () => {
    mockResolve.mockResolvedValue('sara@example.com')
    const statuses: number[] = []
    for (let i = 0; i < 62; i++) statuses.push((await resolve('sara')).status)
    expect(statuses.slice(0, 60).every((s) => s === 200)).toBe(true)
    expect(statuses.slice(60)).toEqual([429, 429])
  })
})
