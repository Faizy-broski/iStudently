// Real router + row-scope middleware; auth, family check, Supabase and the controller stubbed.
// Fees: a direct payment or a fee override could name another school's student or fee category.
jest.mock('../middlewares/auth.middleware', () => ({
  authenticate: (req: any, _res: any, next: any) => {
    const role = req.headers['x-test-role']
    if (role) req.profile = { id: req.headers['x-test-id'] ?? 'p1', role, school_id: 's1', student_id: req.headers['x-test-student'] }
    next()
  },
}))
jest.mock('../services/module-access.service', () => ({
  decideStaffModuleAccess: () => ({ allowed: false }),
  loadProfilePermissions: async () => ({}),
}))
jest.mock('../utils/campus-validation', () => ({
  campusIdsAllowed: async (_own: string, ids: string[]) => ids.every((id) => id === 's1' || id === 'c1'),
}))
const rows: Record<string, any> = {}
jest.mock('../config/supabase', () => ({
  supabase: {
    from: () => {
      const b: any = {}
      let ids: string[] = []
      b.select = () => b
      b.eq = (_c: string, v: string) => ((ids = [v]), b)
      b.in = (_c: string, v: string[]) => ((ids = v), b)
      b.maybeSingle = async () => ({ data: rows[ids[0]] ?? null, error: null })
      b.then = (resolve: any) => resolve({ data: ids.filter((i) => rows[i]).map((i) => ({ id: i, ...rows[i] })), error: null })
      return b
    },
  },
}))
const ok = (_req: any, res: any) => res.json({ success: true })
jest.mock('../controllers/fees.controller', () => ({
  feesController: new Proxy({}, { get: () => jest.fn(ok) }),
}))

import express from 'express'
import type { AddressInfo } from 'net'
import router from './fees.routes'

let base = ''
let server: any
beforeAll((done) => {
  const app = express()
  app.use(express.json())
  app.use('/api/fees', router)
  server = app.listen(0, () => {
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/fees`
    done()
  })
})
afterAll(() => {
  server.close()
})
beforeEach(() => {
  for (const k of Object.keys(rows)) delete rows[k]
  Object.assign(rows, {
    '00000000-0000-4000-8000-000000000001': { school_id: 'c1' },
    '00000000-0000-4000-8000-000000000002': { school_id: 's9' },
    '00000000-0000-4000-8000-000000000003': { school_id: 's1' },
    '00000000-0000-4000-8000-000000000004': { school_id: 's9' },
    '00000000-0000-4000-8000-000000000005': { school_id: 's1' },
    '00000000-0000-4000-8000-000000000006': { school_id: 's9' },
    '00000000-0000-4000-8000-000000000007': { school_id: 'c1' },
    '00000000-0000-4000-8000-000000000008': { school_id: 's9' },
  })
})

const post = (path: string, body: unknown) =>
  fetch(`${base}${path}`, { method: 'POST', headers: { 'x-test-role': 'admin', 'content-type': 'application/json' }, body: JSON.stringify(body) })

describe('fees routes', () => {
  it("rejects another school's student on a direct payment", async () => {
    expect((await post('/payments/record', { student_id: '00000000-0000-4000-8000-000000000002', amount: 10 })).status).toBe(404)
    expect((await post('/payments/record', { student_id: '00000000-0000-4000-8000-000000000001', amount: 10 })).status).toBe(200)
  })

  it("rejects another school's student or category on an override", async () => {
    expect((await post('/overrides', { student_id: '00000000-0000-4000-8000-000000000002', fee_category_id: '00000000-0000-4000-8000-000000000003', override_amount: 1, academic_year: '2026-2027' })).status).toBe(404)
    expect((await post('/overrides', { student_id: '00000000-0000-4000-8000-000000000001', fee_category_id: '00000000-0000-4000-8000-000000000004', override_amount: 1, academic_year: '2026-2027' })).status).toBe(404)
    expect((await post('/overrides', { student_id: '00000000-0000-4000-8000-000000000001', fee_category_id: '00000000-0000-4000-8000-000000000003', override_amount: 1, academic_year: '2026-2027' })).status).toBe(200)
  })

  it("rejects another school's student, grades or sections when generating fees", async () => {
    expect((await post('/generate-for-student', { student_id: '00000000-0000-4000-8000-000000000002', grade_id: '00000000-0000-4000-8000-000000000005', academic_year: 'y', fee_month: '2026-01', due_date: '2026-01-05' })).status).toBe(404)
    expect((await post('/generate-for-student', { student_id: '00000000-0000-4000-8000-000000000001', grade_id: '00000000-0000-4000-8000-000000000006', academic_year: 'y', fee_month: '2026-01', due_date: '2026-01-05' })).status).toBe(404)
    expect((await post('/generate-for-student', { student_id: '00000000-0000-4000-8000-000000000001', grade_id: '00000000-0000-4000-8000-000000000005', academic_year: 'y', fee_month: '2026-01', due_date: '2026-01-05' })).status).toBe(200)
    expect((await post('/generate-monthly', { grade_level_id: ['00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000006'] })).status).toBe(404)
    expect((await post('/generate-monthly', { grade_level_id: ['00000000-0000-4000-8000-000000000005'], section_id: ['00000000-0000-4000-8000-000000000008'] })).status).toBe(404)
    expect((await post('/generate-monthly', { grade_level_id: ['00000000-0000-4000-8000-000000000005'], section_id: ['00000000-0000-4000-8000-000000000007'] })).status).toBe(200)
  })
})
