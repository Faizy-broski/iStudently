// school_settings rows: { school_id, campus_id, on }. MAIN_X has the plugin only on its campus row (like the
// Plugins page saves it); MAIN_OFF has it nowhere. Distinct ids per case because the gate caches 60s.
const ROWS: { school_id: string; campus_id: string | null; on: boolean }[] = [
  { school_id: 'main-campus-only', campus_id: 'campus-1', on: true },
  { school_id: 'main-campus-only', campus_id: null, on: false },
  { school_id: 'main-campus-only-2', campus_id: 'campus-2', on: true },
  { school_id: 'main-campus-only-2', campus_id: 'campus-3', on: false },
  { school_id: 'main-campus-only-2', campus_id: null, on: false },
  { school_id: 'main-off', campus_id: 'campus-4', on: false },
  { school_id: 'main-off', campus_id: null, on: false },
]

jest.mock('../config/supabase', () => ({
  supabase: {
    from: () => {
      const f: { school_id?: string; campus_id?: string | null } = {}
      const rows = () =>
        ROWS.filter((r) => r.school_id === f.school_id && (f.campus_id === undefined || r.campus_id === f.campus_id))
          .map((r) => ({ active_plugins: { jahbadh_grades: r.on } }))
      const b: any = {
        select: () => b,
        eq: (c: 'school_id' | 'campus_id', v: string) => ((f[c] = v), b),
        is: (c: 'campus_id', v: null) => ((f[c] = v), b),
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(ok, ko),
      }
      return b
    },
  },
}))

import { requireJahbadhGradesEnabled } from './jahbadh-grades-enabled.middleware'

async function run(profile: any, query: Record<string, string> = {}) {
  const req: any = { profile, query, body: {} }
  const res: any = { statusCode: 200, status(c: number) { this.statusCode = c; return this }, json() { return this } }
  const next = jest.fn()
  await requireJahbadhGradesEnabled(req, res, next)
  return { allowed: next.mock.calls.length === 1, status: res.statusCode }
}

describe('requireJahbadhGradesEnabled', () => {
  it('lets a main-school admin call school-level routes (no campus_id) when a campus has the plugin', async () => {
    expect((await run({ role: 'admin', school_id: 'main-campus-only' })).allowed).toBe(true)
  })

  it('still checks the requested campus when campus_id is given', async () => {
    expect((await run({ role: 'admin', school_id: 'main-campus-only-2' }, { campus_id: 'campus-2' })).allowed).toBe(true)
    expect(await run({ role: 'admin', school_id: 'main-campus-only-2' }, { campus_id: 'campus-3' })).toEqual({ allowed: false, status: 403 })
  })

  it('checks the campus of campus-bound users (teachers) instead of any campus', async () => {
    expect(await run({ role: 'teacher', school_id: 'main-campus-only-2', campus_id: 'campus-3' })).toEqual({ allowed: false, status: 403 })
  })

  it('blocks when the plugin is off everywhere', async () => {
    expect(await run({ role: 'admin', school_id: 'main-off' })).toEqual({ allowed: false, status: 403 })
  })
})
