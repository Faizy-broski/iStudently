// Signed tokens, OAuth state, agreement re-accept (email proof) and public rate limits.
const mockDb: Record<string, any[]> = {}
const mockSent: any[] = []

jest.mock('../config/supabase', () => ({
  supabase: {
    from: (table: string) => {
      let op = 'select'
      let payload: any
      const filters: Array<(r: any) => boolean> = []
      const rows = () => (mockDb[table] ??= [])
      const run = () => {
        const hit = rows().filter((r) => filters.every((f) => f(r)))
        if (op === 'update') hit.forEach((r) => Object.assign(r, payload))
        return { data: hit, error: null }
      }
      const b: any = {
        select: () => b,
        update: (p: any) => { op = 'update'; payload = p; return b },
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b },
        maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
        then: (resolve: any) => resolve(run()),
      }
      return b
    },
  },
}))
jest.mock('../services/mail', () => ({ sendEmail: async (o: any) => { mockSent.push(o) } }))
jest.mock('../services/email.service', () => ({ getSchoolMailer: async () => { throw new Error('no smtp') } }))
jest.mock('../controllers/public-signup.controller', () => ({
  getSignupLinkInfo: (_req: any, res: any) => res.json({ ok: true }),
  submitSignup: (_req: any, res: any) => res.json({ ok: true }),
}))

import express from 'express'
import type { AddressInfo } from 'net'
import { signToken, verifyToken } from './signed-token'
import { encodeOAuthState, decodeOAuthState } from '../services/social-auth.service'
import { userAgreementService } from '../services/user-agreement.service'
import publicSignupRouter from '../routes/public-signup.routes'

beforeEach(() => {
  for (const k of Object.keys(mockDb)) delete mockDb[k]
  mockSent.length = 0
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key'
})

describe('signed tokens', () => {
  it('round-trips, and rejects tamper, wrong purpose and expiry', () => {
    const t = signToken('p1', 'X_SECRET', { a: 1 }, 60)
    expect(verifyToken('p1', 'X_SECRET', t)).toMatchObject({ a: 1 })
    expect(verifyToken('p2', 'X_SECRET', t)).toBeNull()
    const [d, s] = t.split('.')
    const forged = Buffer.from(JSON.stringify({ a: 2, exp: 9999999999 })).toString('base64url')
    expect(verifyToken('p1', 'X_SECRET', `${forged}.${s}`)).toBeNull()
    expect(verifyToken('p1', 'X_SECRET', d)).toBeNull()
    expect(verifyToken('p1', 'X_SECRET', signToken('p1', 'X_SECRET', {}, -5))).toBeNull()
  })
})

describe('OAuth state', () => {
  it('accepts its own state and rejects unsigned, tampered, expired or cross-purpose state', () => {
    const st = encodeOAuthState({ school_id: 's1', provider: 'google' })
    expect(decodeOAuthState(st)).toMatchObject({ school_id: 's1', provider: 'google' })
    const old = Buffer.from(JSON.stringify({ school_id: 's1', provider: 'google', csrf: 'x', ts: Date.now() })).toString('base64url')
    expect(decodeOAuthState(old)).toBeNull()
    const [, sig] = st.split('.')
    const forged = Buffer.from(JSON.stringify({ school_id: 'other', provider: 'google', exp: 9999999999 })).toString('base64url')
    expect(decodeOAuthState(`${forged}.${sig}`)).toBeNull()
    expect(decodeOAuthState(signToken('agreement-reaccept', 'OAUTH_STATE_SECRET', { school_id: 's1', provider: 'google' }, 60))).toBeNull()
    jest.useFakeTimers().setSystemTime(Date.now() + 11 * 60 * 1000)
    expect(decodeOAuthState(st)).toBeNull()
    jest.useRealTimers()
  })
})

describe('agreement re-accept needs email proof', () => {
  const seed = () => {
    mockDb.profiles = [
      { id: 'p1', email: 'a@x.com', school_id: 's1', agreement_status: 'rejected', is_active: false },
      { id: 'p2', email: 'b@x.com', school_id: 's1', agreement_status: 'accepted', is_active: true },
    ]
  }
  const flush = () => new Promise((r) => setImmediate(r))

  it('request mails a link, changes nothing, and mails nobody for unknown / non-rejected emails', async () => {
    seed()
    await userAgreementService.requestReaccept('A@x.com')
    await userAgreementService.requestReaccept('nobody@x.com')
    await userAgreementService.requestReaccept('b@x.com')
    await flush()
    expect(mockSent).toHaveLength(1)
    expect(mockSent[0].to).toBe('a@x.com')
    expect(mockDb.profiles[0]).toMatchObject({ is_active: false, agreement_status: 'rejected' })
  })

  it('the emailed token reactivates once; bad tokens do nothing', async () => {
    seed()
    await userAgreementService.requestReaccept('a@x.com')
    await flush()
    const token = decodeURIComponent(/token=([^"\s]+)/.exec(mockSent[0].text)![1])
    expect(await userAgreementService.confirmReaccept('garbage')).toBe(false)
    expect(await userAgreementService.confirmReaccept(signToken('other', 'AGREEMENT_REACCEPT_SECRET', { pid: 'p1' }, 60))).toBe(false)
    expect(mockDb.profiles[0].is_active).toBe(false)
    expect(await userAgreementService.confirmReaccept(token)).toBe(true)
    expect(mockDb.profiles[0]).toMatchObject({ is_active: true, agreement_status: null })
    expect(await userAgreementService.confirmReaccept(token)).toBe(false)
  })
})

describe('public rate limits', () => {
  it('limits POST /submit per IP with the standard JSON error', async () => {
    const app = express()
    app.use(express.json())
    app.use('/api/public-signup', publicSignupRouter)
    const server = app.listen(0)
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/public-signup`
    try {
      const statuses: number[] = []
      let last: any
      for (let i = 0; i < 12; i++) {
        const r = await fetch(`${base}/submit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
        statuses.push(r.status)
        last = await r.json()
      }
      expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true)
      expect(statuses[10]).toBe(429)
      expect(last).toMatchObject({ success: false, code: 'RATE_LIMITED' })
    } finally {
      server.close()
    }
  })
})
