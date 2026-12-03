// Public report-card verification: no sign-in, per-IP limit 60 / 15 min, and the answer is only the
// summary printed on the card (never ids, fingerprint or the raw summary row).
const mockDb: Record<string, any[]> = {}

jest.mock('../config/supabase', () => {
  const { createFakeSupabase } = require('../test-utils/fake-db')
  return { supabase: createFakeSupabase(mockDb), supabaseAuth: {} }
})

// puppeteer (ESM) is only used for PDF printing, which this route never touches.
jest.mock('../utils/html-pdf.util', () => ({}))

import verifyRouter from './jahbadh-verify.routes'
import { serve } from '../test-utils/fake-db'

let srv: ReturnType<typeof serve>
beforeAll(() => { srv = serve(verifyRouter, '/api/jahbadh-verify') })
afterAll(() => srv.close())

const CODE = '1234567890'
beforeEach(() => {
  mockDb.jg_verification_codes = [{
    code: CODE, school_id: 'sch1', section_id: 'sec1', academic_year_id: 'ay1', student_id: 'student-secret-id',
    scope: 'final', fingerprint: 'FINGERPRINT-SECRET', issued_at: '2026-06-01T00:00:00Z',
    summary: { name: 'Sara A.', grade: '9', section: 'A', year: '2025-2026', decision: 'pass', national_id: '1199-SECRET', marks: [1, 2, 3] },
  }]
  mockDb.schools = [{ id: 'sch1', name: 'Demo School', address: 'SECRET ADDRESS' }]
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => jest.restoreAllMocks())

describe('GET /api/jahbadh-verify/:code', () => {
  it('needs no sign-in and returns only the printed summary', async () => {
    const r = await srv.call('GET', `/api/jahbadh-verify/${CODE}`)
    expect(r.status).toBe(200)
    const text = await r.text()
    const body = JSON.parse(text)
    expect(body.success).toBe(true)
    expect(Object.keys(body.data).sort()).toEqual(['grade', 'issued_at', 'name', 'result', 'school', 'section', 'status', 'year'])
    expect(body.data).toMatchObject({ school: 'Demo School', name: 'Sara A.', grade: '9', result: 'pass', issued_at: '2026-06-01T00:00:00Z' })
    for (const secret of ['FINGERPRINT-SECRET', 'student-secret-id', '1199-SECRET', 'SECRET ADDRESS', 'sec1', 'ay1', 'sch1']) expect(text).not.toContain(secret)
  })

  it('a card whose marks can no longer be recomputed is "outdated", never "matches"', async () => {
    const body = await (await srv.call('GET', `/api/jahbadh-verify/${CODE}`)).json()
    expect(body.data.status).toBe('outdated')
  })

  it('wrong-format and unknown codes give the same minimal not_found answer, with no data', async () => {
    for (const code of ['abc', '123', '12345678901', "1234567890'--", '%20']) {
      const r = await srv.call('GET', `/api/jahbadh-verify/${encodeURIComponent(code)}`)
      expect(r.status).toBe(200)
      expect(await r.json()).toEqual({ success: true, data: { status: 'not_found' } })
    }
    expect(await (await srv.call('GET', '/api/jahbadh-verify/0000000000')).json()).toEqual({ success: true, data: { status: 'not_found' } })
  })

  it('has no write routes', async () => {
    for (const m of ['POST', 'PUT', 'DELETE']) expect((await srv.call(m, `/api/jahbadh-verify/${CODE}`, { body: {} })).status).toBe(404)
  })

  it('rate limit: 60 requests per window per IP, the 61st is 429 RATE_LIMITED', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 62; i++) statuses.push((await srv.call('GET', '/api/jahbadh-verify/9999999999')).status)
    // earlier tests in this file already used some of the budget
    const firstBlocked = statuses.indexOf(429)
    expect(firstBlocked).toBeGreaterThan(40)
    expect(statuses.slice(firstBlocked).every((s) => s === 429)).toBe(true)
    const r = await srv.call('GET', `/api/jahbadh-verify/${CODE}`)
    expect(r.status).toBe(429)
    expect(await r.json()).toMatchObject({ success: false, code: 'RATE_LIMITED' })
  })
})
