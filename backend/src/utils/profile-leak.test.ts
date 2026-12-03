import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

jest.mock('../config/supabase', () => ({ supabase: { from: jest.fn(), auth: { admin: {} } } }))
jest.mock('../services/two-fa.service', () => ({ twoFAService: { isTwoFARequiredForRole: jest.fn(async () => false), extractSessionId: jest.fn(), isSessionVerified: jest.fn() } }))
jest.mock('../services/user-agreement.service', () => ({ userAgreementService: { checkUser: jest.fn(async () => null) } }))
jest.mock('../utils/campus-validation', () => ({ campusIdsAllowed: jest.fn() }))
jest.mock('../services/push-notifications.service', () => ({ pushNotificationsService: {} }))

import { supabase } from '../config/supabase'
import { SAFE_PROFILE_COLUMNS } from './profile-columns'
import { getMe } from '../controllers/auth.controller'
import { createInspector, setInspectorActive, updateInspector } from '../services/inspector-directory.service'

// Columns of `profiles` that must never reach a client (see CLAUDE.md "Do not"): the real names in use
// in src (two-fa.service, username.service, student/teacher services).
const SECRET_COLUMNS = ['totp_secret_encrypted', 'totp_recovery_hash', 'totp_secret', 'totp_recovery_codes', 'system_password', 'login_password_enc']
const SECRET_KEY = /totp|password|recovery|secret|2fa/i
// Non-secret flags a client may legitimately get (sign-in gates on /auth/me).
const ALLOWED_FLAG_KEYS = new Set(['force_password_change'])

function keysDeep(v: unknown, out: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x) => keysDeep(x, out))
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.push(k); keysDeep(x, out) }
  return out
}
function leaks(body: unknown) {
  const json = JSON.stringify(body)
  const badKeys = keysDeep(body).filter((k) => SECRET_KEY.test(k) && !ALLOWED_FLAG_KEYS.has(k))
  const badValues = json.includes('LEAK-ME')
  return { badKeys, badValues }
}

/** A profile row as `select('*')` returns it in the auth middleware: every column, secrets included. */
const FULL_PROFILE = {
  id: 'p1', role: 'admin', email: 'a@b.c', username: 'adm', first_name: 'A', last_name: 'B', phone: null,
  avatar_url: null, profile_photo_url: null, language_preference: 'ar', school_id: 's1', campus_id: null,
  student_id: null, parent_id: null, staff_id: null, section_id: null, gender: null, created_at: 'x',
  force_password_change: false, totp_enabled: true, totp_enabled_at: 'x', totp_skip_until: null,
  totp_secret_encrypted: 'LEAK-ME', totp_recovery_hash: 'LEAK-ME', system_password: 'LEAK-ME', login_password_enc: 'LEAK-ME',
}

function res() {
  const r: any = {}
  r.status = jest.fn(() => r)
  r.json = jest.fn(() => r)
  return r
}

/** Supabase chain double: every call returns the chain; awaiting it yields `row`; select() arguments are recorded. */
function chain(row: any, selects: Array<string | undefined>) {
  const p: any = new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === 'then') return (resolve: any) => resolve({ data: row, error: null })
      if (prop === 'select') return (arg?: string) => { selects.push(arg); return p }
      return () => p
    },
    apply: () => p,
  })
  return p
}

describe('profile columns', () => {
  it('SAFE_PROFILE_COLUMNS has no secret-looking column', () => {
    const cols = SAFE_PROFILE_COLUMNS.split(',').map((c) => c.trim())
    expect(cols.filter((c) => SECRET_KEY.test(c))).toEqual([])
    for (const secret of SECRET_COLUMNS) expect(cols).not.toContain(secret)
    expect(cols).not.toContain('*')
  })
})

describe('GET /auth/me', () => {
  it('never returns TOTP / password / recovery columns, even though req.profile has them', async () => {
    ;(supabase.from as jest.Mock).mockImplementation(() => chain(null, []))
    const r = res()
    await getMe({ profile: { ...FULL_PROFILE }, headers: {} } as any, r)
    const body = r.json.mock.calls[0][0]
    expect(body.success).toBe(true)
    expect(leaks(body.data.profile)).toEqual({ badKeys: [], badValues: false })
    expect(leaks(body)).toEqual({ badKeys: [], badValues: false })
  })
})

describe('inspector directory responses', () => {
  const caller = { role: 'admin', schoolId: 's1', profileId: 'p1' } as any
  it('create / update / activate select safe columns, never * or the whole row', async () => {
    const selects: Array<string | undefined> = []
    ;(supabase.from as jest.Mock).mockImplementation(() => chain({ ...FULL_PROFILE, role: 'inspector' }, selects))
    ;(supabase as any).auth.admin = { createUser: jest.fn(async () => ({ data: { user: { id: 'u1' } }, error: null })), deleteUser: jest.fn() }
    await updateInspector(caller, 'u1', { first_name: 'X' }).catch(() => undefined)
    await setInspectorActive(caller, 'u1', false).catch(() => undefined)
    await createInspector(caller, { email: 'i@x.y', first_name: 'I', last_name: 'J', home_school_id: 's1', password: 'abcdefgh1' } as any).catch(() => undefined)
    const profileSelects = selects.filter((s) => s !== 'id, role')
    expect(profileSelects.length).toBeGreaterThanOrEqual(2)
    for (const s of profileSelects) {
      expect(s).toBeDefined()
      expect(s).not.toContain('*')
      expect(SECRET_COLUMNS.some((c) => (s as string).includes(c))).toBe(false)
      expect(/totp|password_enc|system_password|recovery|secret/i.test(s as string)).toBe(false)
    }
  })
})

// ---------------------------------------------------------------------------------------------
// Static guard: forbidden patterns anywhere in src outside an allow-list.
// ---------------------------------------------------------------------------------------------
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') && !p.endsWith('.test.ts') ? [p] : []
  })
}
const SRC = join(__dirname, '..')

/** Files allowed to read a whole profile row, with the reason. */
const WHOLE_ROW_ALLOW: Record<string, string> = {
  'src/middlewares/auth.middleware.ts': 'builds req.profile (never sent to clients; GET /auth/me picks fields)',
  'src/check-student.ts': 'offline debug script',
  'src/services/pending-signups.service.ts': 'upsert result used only for ids inside approveSignup',
}

describe('static profile-leak guard', () => {
  const all = files(SRC).map((f) => ({ rel: f.replace(SRC, 'src'), text: readFileSync(f, 'utf8') }))

  it('no profiles(*) / profiles!fk(*) embeds anywhere in src', () => {
    expect(all.filter((f) => /profiles?(![\w]+)?\s*\(\s*\*\s*\)/.test(f.text)).map((f) => f.rel).filter((r) => r !== 'src/utils/profile-columns.ts')).toEqual([])
  })

  it("no .from('profiles') select('*') / select() outside the allow-list", () => {
    const offenders: string[] = []
    for (const f of all) {
      if (WHOLE_ROW_ALLOW[f.rel]) continue
      for (const m of f.text.matchAll(/from\(\s*['"]profiles['"]\s*\)/g)) {
        let seg = f.text.slice(m.index! + m[0].length, m.index! + m[0].length + 1500)
        const cut = seg.search(/\.from\(/)
        if (cut >= 0) seg = seg.slice(0, cut)
        for (const s of seg.matchAll(/\.select\(\s*(?:(['"`])([\s\S]*?)\1)?\s*\)/g)) {
          if (s[2] === undefined || s[2].includes('*')) offenders.push(`${f.rel}:${f.text.slice(0, m.index).split('\n').length}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('no response carries req.profile itself', () => {
    const offenders = all
      .filter((f) => /\.(json|send)\(\s*(?:\{[^;]{0,200}?)?\b(?:req|authReq|request)\.profile\s*[,})]/.test(f.text))
      .map((f) => f.rel)
    expect(offenders).toEqual([])
  })

  it('the allow-list has no stale entries', () => {
    for (const rel of Object.keys(WHOLE_ROW_ALLOW)) expect(all.some((f) => f.rel === rel)).toBe(true)
  })
})
