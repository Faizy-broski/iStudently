// Two-factor routes with the real service: real TOTP codes (otplib), real AES-GCM secret storage and
// bcrypt recovery hash, against an in-memory supabase. Auth only loads the profile row by header.
const mockDb: Record<string, any[]> = {}

jest.mock('../config/supabase', () => {
  const { createFakeSupabase } = require('../test-utils/fake-db')
  return { supabase: createFakeSupabase(mockDb), supabaseAuth: {} }
})
// otplib's own dependency (@scure/base) is ESM-only and jest cannot load it, so stand in a small
// RFC 6238-style TOTP (HMAC-SHA1, 30s step, +-1 step window) with the same call shapes.
jest.mock('otplib', () => {
  const crypto = require('crypto')
  const code = (secret: string, step: number) => {
    const buf = Buffer.alloc(8)
    buf.writeBigUInt64BE(BigInt(step))
    const h = crypto.createHmac('sha1', secret).update(buf).digest()
    const o = h[h.length - 1] & 0xf
    return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0')
  }
  const now = () => Math.floor(Date.now() / 30000)
  return {
    generateSecret: async () => crypto.randomBytes(10).toString('hex'),
    generateURI: async ({ label, issuer, secret }: any) => `otpauth://totp/${issuer}:${label}?secret=${secret}&issuer=${issuer}`,
    generate: async ({ secret }: any) => code(secret, now()),
    verify: async ({ token, secret }: any) => ({ valid: [-1, 0, 1].some((d) => code(secret, now() + d) === token) }),
  }
})
jest.mock('../middlewares/auth.middleware', () => ({
  authenticate: (req: any, res: any, next: any) => {
    const id = req.headers['x-test-profile']
    const p = id && mockDb.profiles.find((r) => r.id === id)
    if (!p) return res.status(401).json({ success: false, error: 'No token provided.' })
    req.profile = { ...p }
    req.user = { id: p.id }
    next()
  },
}))

import { generate, generateSecret } from 'otplib'
import twoFaRouter from './two-fa.routes'
import { serve } from '../test-utils/fake-db'

process.env.TOTP_ENCRYPTION_KEY_V1 = 'ab'.repeat(32)

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (sessionId: string | null) => `Bearer ${b64({ alg: 'none' })}.${b64(sessionId ? { session_id: sessionId, exp: Math.floor(Date.now() / 1000) + 3600 } : { exp: 1 })}.sig`

let srv: ReturnType<typeof serve>
beforeAll(() => { srv = serve(twoFaRouter, '/api/two-fa') })
afterAll(() => srv.close())

let n = 0
const newProfile = (over: Record<string, unknown> = {}) => {
  const p = { id: `prof-${++n}`, email: `u${n}@example.com`, role: 'teacher', school_id: 'school1', campus_id: null, totp_enabled: false, ...over }
  mockDb.profiles.push(p)
  return p
}
const hdr = (p: { id: string }, session: string | null = 'sess-1') => ({ 'x-test-profile': p.id, authorization: jwt(session) })
const call = (m: string, path: string, p: { id: string } | null, body?: unknown, session: string | null = 'sess-1') =>
  srv.call(m, `/api/two-fa${path}`, { headers: p ? hdr(p, session) : {}, body })

beforeEach(() => {
  for (const k of ['profiles', 'two_fa_sessions', 'school_settings']) mockDb[k] = []
  mockDb.school_settings.push({ id: 's', school_id: 'school1', campus_id: null, two_fa_config: { roles_required: ['teacher'], setup_skippable: true, skip_grace_days: 3 } })
})

/** Run the whole enable flow and return what the client received plus the stored row. */
async function enable(p: { id: string }) {
  const begin = await (await call('POST', '/setup/begin', p, {})).json()
  const token = await generate({ secret: begin.data.secret })
  const done = await call('POST', '/setup/complete', p, { secret: begin.data.secret, token, recoveryCode: begin.data.recoveryCode })
  return { begin, done }
}

describe('two-fa: authentication', () => {
  it('401 on every user and admin route without a sign-in', async () => {
    const routes: Array<[string, string]> = [
      ['GET', '/status'], ['POST', '/setup/begin'], ['POST', '/setup/complete'], ['POST', '/skip'], ['POST', '/verify'],
      ['POST', '/recovery'], ['DELETE', '/disable'], ['GET', '/admin/config'], ['POST', '/admin/config'],
      ['GET', '/admin/users'], ['POST', '/admin/reset/x'],
    ]
    for (const [m, p] of routes) {
      const r = await call(m, p, null, m === 'GET' ? undefined : {})
      if (r.status !== 401) throw new Error(`${m} ${p} gave ${r.status}`)
    }
  })
})

describe('two-fa: enable, verify, disable', () => {
  it('begin returns a fresh secret, QR and recovery code; nothing is stored yet', async () => {
    const p = newProfile()
    const r = await call('POST', '/setup/begin', p, {})
    expect(r.status).toBe(200)
    const d = (await r.json()).data
    expect(d.secret).toBeTruthy()
    expect(d.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/)
    expect(d.recoveryCode).toMatch(/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/)
    expect(mockDb.profiles.find((x) => x.id === p.id)!.totp_enabled).toBe(false)
    expect(mockDb.profiles.find((x) => x.id === p.id)!.totp_secret_encrypted).toBeUndefined()
  })

  it('complete: 400 for missing fields and for a wrong code, enabled and session marked on a right one', async () => {
    const p = newProfile()
    expect((await call('POST', '/setup/complete', p, { secret: 'x' })).status).toBe(400)
    const secret = await generateSecret()
    const wrong = await call('POST', '/setup/complete', p, { secret, token: '000000', recoveryCode: 'AAAA-BBBB-CCCC-DDDD' })
    expect(wrong.status).toBe(400)
    expect(mockDb.profiles.find((x) => x.id === p.id)!.totp_enabled).toBe(false)

    const { begin, done } = await enable(p)
    expect(done.status).toBe(200)
    const row = mockDb.profiles.find((x) => x.id === p.id)!
    expect(row.totp_enabled).toBe(true)
    expect(row.totp_secret_encrypted).toMatch(/^v1:/)
    expect(row.totp_secret_encrypted).not.toContain(begin.data.secret)
    expect(row.totp_recovery_hash).not.toContain(begin.data.recoveryCode)
    expect(mockDb.two_fa_sessions).toHaveLength(1)
  })

  it('no response ever carries the stored secret, ciphertext or recovery hash', async () => {
    const p = newProfile()
    const { done } = await enable(p)
    const row = () => mockDb.profiles.find((x) => x.id === p.id)!
    const secrets = [row().totp_secret_encrypted, row().totp_recovery_hash]
    const bodies: string[] = [await done.text().catch(() => '')]
    p.totp_enabled = true
    ;(p as any).totp_secret_encrypted = row().totp_secret_encrypted
    for (const [m, path, body] of [
      ['GET', '/status', undefined], ['POST', '/verify', { token: '111111' }], ['POST', '/verify', {}], ['POST', '/recovery', { code: 'bad' }],
      ['DELETE', '/disable', { token: '111111' }], ['POST', '/skip', {}], ['GET', '/admin/users', undefined],
    ] as const) {
      const r = await call(m, path, p, body)
      bodies.push(await r.text())
    }
    for (const b of bodies) for (const s of secrets) expect(b).not.toContain(s)
    expect(bodies.join('')).not.toMatch(/totp_secret|totp_recovery_hash|password/i)
  })

  it('verify: 400 without token / not enrolled / wrong code; right code marks the session', async () => {
    const p = newProfile()
    expect((await call('POST', '/verify', p, {})).status).toBe(400)
    expect((await call('POST', '/verify', p, { token: '123456' })).status).toBe(400) // not set up
    const { begin } = await enable(p)
    mockDb.two_fa_sessions.length = 0
    const stored = mockDb.profiles.find((x) => x.id === p.id)!
    const prof = { id: p.id }
    // the auth stub reloads the row, so the stored cipher is used
    const wrong = await call('POST', '/verify', prof, { token: '000000' })
    expect(wrong.status).toBe(400)
    expect((await wrong.json()).error).toMatch(/invalid or expired/i)
    expect(mockDb.two_fa_sessions).toHaveLength(0)
    const ok = await call('POST', '/verify', prof, { token: await generate({ secret: begin.data.secret }) }, 'sess-9')
    expect(ok.status).toBe(200)
    expect(mockDb.two_fa_sessions.map((s) => s.supabase_session_id)).toEqual(['sess-9'])
    expect(stored.totp_enabled).toBe(true)
  })

  it('verify with a token that has no session id fails instead of passing', async () => {
    const p = newProfile()
    const { begin } = await enable(p)
    mockDb.two_fa_sessions.length = 0
    const r = await call('POST', '/verify', p, { token: await generate({ secret: begin.data.secret }) }, null)
    expect(r.status).toBe(400)
    expect(mockDb.two_fa_sessions).toHaveLength(0)
  })

  it('disable: needs a valid code; then 2FA and all sessions are gone', async () => {
    const p = newProfile()
    const { begin } = await enable(p)
    expect((await call('DELETE', '/disable', p, {})).status).toBe(400)
    expect((await call('DELETE', '/disable', p, { token: '000000' })).status).toBe(400)
    expect(mockDb.profiles.find((x) => x.id === p.id)!.totp_enabled).toBe(true)
    const ok = await call('DELETE', '/disable', p, { token: await generate({ secret: begin.data.secret }) })
    expect(ok.status).toBe(200)
    expect(mockDb.profiles.find((x) => x.id === p.id)).toMatchObject({ totp_enabled: false, totp_secret_encrypted: null, totp_recovery_hash: null })
    expect(mockDb.two_fa_sessions).toHaveLength(0)
    expect((await call('DELETE', '/disable', p, { token: '123456' })).status).toBe(400) // not enabled any more
  })

  it('recovery: wrong code 400, right code (spacing/case tolerant) disables 2FA', async () => {
    const p = newProfile()
    const { begin } = await enable(p)
    expect((await call('POST', '/recovery', p, {})).status).toBe(400)
    expect((await call('POST', '/recovery', p, { code: 'AAAA-AAAA-AAAA-AAAA' })).status).toBe(400)
    expect(mockDb.profiles.find((x) => x.id === p.id)!.totp_enabled).toBe(true)
    const ok = await call('POST', '/recovery', p, { code: begin.data.recoveryCode.toLowerCase() })
    expect(ok.status).toBe(200)
    expect(mockDb.profiles.find((x) => x.id === p.id)!.totp_enabled).toBe(false)
    expect((await call('POST', '/recovery', p, { code: begin.data.recoveryCode })).status).toBe(400) // single use
  })

  it('status reports enabled/required/session without secrets; skip honours setup_skippable', async () => {
    const p = newProfile()
    const s = (await (await call('GET', '/status', p)).json()).data
    expect(s).toMatchObject({ enabled: false, required: true, setup_skippable: true, skip_grace_days: 3, session_verified: false })
    expect((await call('POST', '/skip', p, {})).status).toBe(200)
    expect(mockDb.profiles.find((x) => x.id === p.id)!.totp_skip_until).toBeTruthy()
    mockDb.school_settings[0].two_fa_config.setup_skippable = false
    const no = await call('POST', '/skip', p, {})
    expect(no.status).toBe(400)
  })
})

describe('two-fa: brute-force limits (failed attempts only)', () => {
  it('verify: 10 wrong codes allowed, the 11th is a 429 even with the right code', async () => {
    const p = newProfile()
    const { begin } = await enable(p)
    for (let i = 0; i < 10; i++) expect((await call('POST', '/verify', p, { token: '000000' })).status).toBe(400)
    const blocked = await call('POST', '/verify', p, { token: await generate({ secret: begin.data.secret }) })
    expect(blocked.status).toBe(429)
    expect(await blocked.json()).toMatchObject({ code: 'RATE_LIMITED' })
    // another account has its own budget
    const q = newProfile()
    expect((await call('POST', '/verify', q, { token: '000000' })).status).toBe(400)
  })

  it('successful verifies never use up the budget', async () => {
    const p = newProfile()
    const { begin } = await enable(p)
    for (let i = 0; i < 14; i++) expect((await call('POST', '/verify', p, { token: await generate({ secret: begin.data.secret }) })).status).toBe(200)
  })

  it('recovery and disable allow 5 failures, then 429', async () => {
    const p = newProfile()
    await enable(p)
    for (let i = 0; i < 5; i++) expect((await call('POST', '/recovery', p, { code: 'WRONG' })).status).toBe(400)
    expect((await call('POST', '/recovery', p, { code: 'WRONG' })).status).toBe(429)
    for (let i = 0; i < 5; i++) expect((await call('DELETE', '/disable', p, { token: '000000' })).status).toBe(400)
    expect((await call('DELETE', '/disable', p, { token: '000000' })).status).toBe(429)
  })

  it('setup/complete allows 10 failures, then 429', async () => {
    const p = newProfile()
    for (let i = 0; i < 10; i++) expect((await call('POST', '/setup/complete', p, { secret: await generateSecret(), token: '000000', recoveryCode: 'X' })).status).toBe(400)
    expect((await call('POST', '/setup/complete', p, { secret: 'x', token: '1', recoveryCode: 'X' })).status).toBe(429)
  })
})

describe('two-fa: admin routes', () => {
  it('403 for non-admin roles', async () => {
    for (const role of ['teacher', 'student', 'parent', 'staff', 'librarian']) {
      const p = newProfile({ role })
      for (const [m, path] of [['GET', '/admin/config'], ['POST', '/admin/config'], ['GET', '/admin/users'], ['POST', '/admin/reset/x']] as const) {
        const r = await call(m, path, p, m === 'GET' ? undefined : { roles_required: [] })
        if (r.status !== 403) throw new Error(`${role} ${m} ${path} gave ${r.status}`)
      }
    }
  })

  it('config: validates roles_required, clamps grace days, keeps only known fields', async () => {
    const a = newProfile({ role: 'admin' })
    expect((await call('POST', '/admin/config', a, { roles_required: 'teacher' })).status).toBe(400)
    const ok = await call('POST', '/admin/config', a, { roles_required: ['admin', 5, 'student'], skip_grace_days: 999, setup_skippable: false, evil: 'x' })
    expect(ok.status).toBe(200)
    expect(mockDb.school_settings[0].two_fa_config).toEqual({ roles_required: ['admin', 'student'], setup_skippable: false, skip_grace_days: 30 })
    const read = await (await call('GET', '/admin/config', a)).json()
    expect(read.data.roles_required).toEqual(['admin', 'student'])
  })

  it('reset: only users of the admin\'s own school; user listing is scoped and secret-free', async () => {
    const a = newProfile({ role: 'admin' })
    const mine = newProfile({ totp_enabled: true, totp_secret_encrypted: 'CIPHER', totp_recovery_hash: 'HASH' })
    const foreign = newProfile({ school_id: 'other', totp_enabled: true, totp_secret_encrypted: 'CIPHER2' })
    expect((await call('POST', `/admin/reset/${foreign.id}`, a, {})).status).toBe(400)
    expect(mockDb.profiles.find((x) => x.id === foreign.id)!.totp_enabled).toBe(true)
    expect((await call('POST', '/admin/reset/nobody', a, {})).status).toBe(400)
    expect((await call('POST', `/admin/reset/${mine.id}`, a, {})).status).toBe(200)
    expect(mockDb.profiles.find((x) => x.id === mine.id)!.totp_enabled).toBe(false)

    const list = await call('GET', '/admin/users', a)
    const text = await list.text()
    expect(text).not.toMatch(/CIPHER|HASH|totp_secret/)
    expect(JSON.parse(text).data.map((u: any) => u.id)).not.toContain(foreign.id)
  })
})
