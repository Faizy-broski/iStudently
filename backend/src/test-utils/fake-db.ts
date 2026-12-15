// Shared test helpers: an in-memory stand-in for the few supabase-js calls the routes use, and a
// tiny HTTP harness (real express app on an ephemeral port, fetch as the client).
// Use inside jest.mock factories with `require('../test-utils/fake-db')` (factories cannot import).
import express from 'express'
import type { AddressInfo } from 'net'

export type FakeDb = Record<string, any[]>

export function createFakeSupabase(db: FakeDb) {
  return {
    from: (table: string) => {
      let op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
      let payload: any
      let lim: number | undefined
      let head = false
      let wantCount = false
      let rng: [number, number] | undefined
      const filters: Array<(r: any) => boolean> = []
      const rows = () => (db[table] ??= [])
      const run = (): { data: any; error: any } => {
        const match = (r: any) => filters.every((f) => f(r))
        if (op === 'insert' || op === 'upsert') {
          const list = (Array.isArray(payload) ? payload : [payload]).map((p) => ({ ...p }))
          rows().push(...list)
          return { data: list, error: null }
        }
        if (op === 'update') {
          const hit = rows().filter(match)
          hit.forEach((r) => Object.assign(r, payload))
          return { data: hit, error: null }
        }
        if (op === 'delete') {
          const hit = rows().filter(match)
          db[table] = rows().filter((r) => !hit.includes(r))
          return { data: hit, error: null }
        }
        let out = rows().filter(match).map((r) => ({ ...r }))
        const count = out.length
        if (rng) out = out.slice(rng[0], rng[1] + 1)
        if (lim !== undefined) out = out.slice(0, lim)
        return { data: head ? null : out, error: null, ...(wantCount ? { count } : {}) } as any
      }
      const b: any = {
        select: (_cols?: string, opts?: { count?: string; head?: boolean }) => {
          if (opts?.count) wantCount = true
          if (opts?.head) head = true
          return b
        },
        insert: (p: any) => { op = 'insert'; payload = p; return b },
        upsert: (p: any) => { op = 'upsert'; payload = p; return b },
        update: (p: any) => { op = 'update'; payload = p; return b },
        delete: () => { op = 'delete'; return b },
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b },
        neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return b },
        is: (c: string, v: unknown) => { filters.push((r) => (r[c] ?? null) === v); return b },
        in: (c: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[c])); return b },
        lt: (c: string, v: any) => { filters.push((r) => r[c] < v); return b },
        gt: (c: string, v: any) => { filters.push((r) => r[c] > v); return b },
        gte: (c: string, v: any) => { filters.push((r) => r[c] >= v); return b },
        lte: (c: string, v: any) => { filters.push((r) => r[c] <= v); return b },
        range: (from: number, to: number) => { rng = [from, to]; return b },
        not: (c: string, o: string, v: any) => {
          if (o === 'is') filters.push((r) => (r[c] ?? null) !== v)
          else if (o === 'in') filters.push((r) => !String(v).replace(/[()]/g, '').split(',').includes(r[c]))
          else filters.push((r) => r[c] !== v)
          return b
        },
        order: () => b,
        or: () => b,
        limit: (n: number) => { lim = n; return b },
        maybeSingle: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error } },
        single: async () => {
          const r = run()
          return r.data?.[0] ? { data: r.data[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } }
        },
        then: (resolve: any) => resolve(run()),
      }
      return b
    },
  }
}

export interface Reply { status: number; headers: Headers; json: () => Promise<any>; text: () => Promise<string> }

/** Mount `router` at `path` on a fresh app and return a `call` helper; `close()` when done. */
export function serve(router: express.Router | express.RequestHandler, path = '/', pre?: express.RequestHandler) {
  const app = express()
  app.set('trust proxy', true) // tests pick the client IP (and so the rate-limit bucket) with x-forwarded-for
  app.use(express.json())
  if (pre) app.use(pre)
  app.use(path, router)
  const server = app.listen(0)
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const call = (method: string, url: string, opts: { headers?: Record<string, string>; body?: unknown } = {}): Promise<Reply> =>
    fetch(`${base}${url}`, {
      method,
      headers: { 'content-type': 'application/json', ...(opts.headers ?? {}) },
      body: opts.body === undefined ? undefined : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body),
    }) as unknown as Promise<Reply>
  return { call, close: () => { server.close() } }
}

/** Stub for `authenticate`: reads x-test-role / x-test-profile / x-test-school headers (no role = 401). */
export function stubAuthenticate(req: any, res: any, next: any) {
  const role = req.headers['x-test-role']
  if (!role) return res.status(401).json({ success: false, error: 'No token provided.' })
  req.profile = {
    id: req.headers['x-test-profile'] ?? 'u1',
    role,
    school_id: req.headers['x-test-school'] ?? 'school1',
    email: 'u1@example.com',
  }
  req.user = { id: req.profile.id }
  next()
}
