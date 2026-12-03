// iCal: the authenticated link route and the public subscribe route (HMAC token, content type,
// what ends up in the file).
const mockDb: Record<string, any[]> = {}

jest.mock('../config/supabase', () => {
  const { createFakeSupabase } = require('../test-utils/fake-db')
  return { supabase: createFakeSupabase(mockDb), supabaseAuth: {} }
})
jest.mock('../middlewares/auth.middleware', () => ({
  authenticate: (require('../test-utils/fake-db') as typeof import('../test-utils/fake-db')).stubAuthenticate,
}))

import icalRouter from './ical.routes'
import { generateToken } from '../services/ical.service'
import { serve } from '../test-utils/fake-db'

process.env.ICAL_SECRET = 'ical-test-secret'

let srv: ReturnType<typeof serve>
beforeAll(() => { srv = serve(icalRouter, '/api') })
afterAll(() => srv.close())
beforeEach(() => {
  for (const k of Object.keys(mockDb)) delete mockDb[k]
  mockDb.schools = [{ id: 'school1', name: 'Demo School' }]
  mockDb.school_settings = [{ school_id: 'school1', campus_id: null, active_plugins: { icalendar: true } }]
  mockDb.school_events = [{ id: 'ev1', school_id: 'school1', title: 'Sports Day', description: 'Bring water', start_at: '2026-12-10T08:00:00Z', end_at: null, is_all_day: false, campus_id: null, created_by: 'SECRET-PROFILE', internal_note: 'SECRET-NOTE' }]
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => jest.restoreAllMocks())

const as = (role: string) => ({ 'x-test-role': role, 'x-test-profile': 'u1', 'x-test-school': 'school1' })

describe('GET /api/ical/link', () => {
  it('401 without a sign-in', async () => {
    expect((await srv.call('GET', '/api/ical/link')).status).toBe(401)
  })

  it('returns a signed subscribe URL for the caller\'s own school; validates type', async () => {
    const r = await srv.call('GET', '/api/ical/link?type=events', { headers: { ...as('admin'), 'x-forwarded-host': 'api.example.com' } })
    expect(r.status).toBe(200)
    const d = (await r.json()).data
    expect(d.url).toBe(`http://api.example.com/api/ical/subscribe/${d.token}`)
    expect(d.token.split('.')).toHaveLength(2)
    expect((await srv.call('GET', '/api/ical/link?type=nope', { headers: as('admin') })).status).toBe(400)
  })

  it('403 PLUGIN_INACTIVE when the school has not switched the plugin on', async () => {
    mockDb.school_settings[0].active_plugins = {}
    const r = await srv.call('GET', '/api/ical/link', { headers: as('admin') })
    expect(r.status).toBe(403)
    expect((await r.json()).error).toBe('PLUGIN_INACTIVE')
  })
})

describe('GET /api/ical/subscribe/:token (public)', () => {
  const token = (type: 'events' | 'schedule' = 'events') => generateToken({ schoolId: 'school1', campusId: null, type })

  it('streams text/calendar with only the event fields that belong in a calendar', async () => {
    const r = await srv.call('GET', `/api/ical/subscribe/${await token()}`)
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toMatch(/^text\/calendar/)
    expect(r.headers.get('content-disposition')).toMatch(/attachment; filename="Demo_School_events\.ics"/)
    expect(r.headers.get('cache-control')).toMatch(/no-store/)
    const ics = await r.text()
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('SUMMARY:Sports Day')
    expect(ics).toContain('DESCRIPTION:Bring water')
    expect(ics).not.toMatch(/SECRET/)
  })

  it('only that school\'s events are in the feed', async () => {
    mockDb.school_events.push({ id: 'ev2', school_id: 'other', title: 'Other School Event', start_at: '2026-12-11T08:00:00Z' })
    const ics = await (await srv.call('GET', `/api/ical/subscribe/${await token()}`)).text()
    expect(ics).not.toContain('Other School Event')
  })

  it('403 for garbage, a tampered payload, a forged signature and a wrong-length signature', async () => {
    const good = await token()
    const [payload, sig] = good.split('.')
    const forgedPayload = Buffer.from(JSON.stringify({ schoolId: 'other-school', campusId: null, type: 'events' })).toString('base64url')
    for (const bad of ['garbage', 'a.b', `${forgedPayload}.${sig}`, `${payload}.${sig.slice(0, -2)}AA`, `${payload}.x`, `${payload}.`, `.${sig}`, `${good}.extra`]) {
      const r = await srv.call('GET', `/api/ical/subscribe/${encodeURIComponent(bad)}`)
      if (r.status !== 403) throw new Error(`token ${bad.slice(0, 20)} gave ${r.status}`)
      expect(await r.json()).toEqual({ error: 'Invalid or expired link' })
    }
  })

  it('a token signed with another secret is refused', async () => {
    const t = await token()
    process.env.ICAL_SECRET = 'rotated-secret'
    try {
      expect((await srv.call('GET', `/api/ical/subscribe/${t}`)).status).toBe(403)
    } finally {
      process.env.ICAL_SECRET = 'ical-test-secret'
    }
  })

  it('the public route is rate limited per IP (60 per window)', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 64; i++) statuses.push((await srv.call('GET', '/api/ical/subscribe/garbage')).status)
    expect(statuses.includes(429)).toBe(true)
    expect(statuses[0]).toBe(403)
  })
})
