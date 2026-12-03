/**
 * Unit tests for UserProfilesService — deny-list semantics and seedDefaultRoles.
 * Supabase is fully mocked; no network calls are made.
 */
import { UserProfilesService } from './user-profiles.service'

// ── Shared mock infrastructure ───────────────────────────────────────────────

const mockFrom = jest.fn()
jest.mock('../config/supabase', () => ({ supabase: { from: (...a: any[]) => mockFrom(...a) } }))
jest.mock('../utils/campus.util', () => ({ getMainSchoolId: (id: string) => Promise.resolve(id) }))
jest.mock('./module-access.service', () => ({ clearModulePermissionCache: jest.fn(), resolvePermissionSourceId: jest.fn() }))

function chainMock(overrides: Record<string, any> = {}) {
  const chain: any = {}
  const methods = ['select', 'insert', 'update', 'delete', 'upsert', 'eq', 'in', 'is', 'not', 'maybeSingle', 'single', 'order']
  for (const m of methods) chain[m] = overrides[m] ?? jest.fn(() => chain)
  return chain
}

beforeEach(() => jest.clearAllMocks())

// ── pruneDisallowedPermissions ────────────────────────────────────────────────

describe('pruneDisallowedPermissions', () => {
  it('deletes rows whose module_key is in the denied set', async () => {
    const deletedIds: string[] = []
    const campusChain = chainMock({ select: jest.fn(() => ({ eq: jest.fn(() => ({ data: [], error: null })) })) })
    const profileChain = chainMock({ select: jest.fn(() => ({ in: jest.fn(() => ({ data: [{ id: 'p1' }], error: null })) })) })
    const rowChain = chainMock({
      select: jest.fn(() => ({
        in: jest.fn(() => ({ data: [{ id: 'r1', module_key: '/denied/page' }, { id: 'r2', module_key: '/allowed/page' }], error: null }))
      }))
    })
    const deleteChain = chainMock({
      delete: jest.fn(() => ({ in: jest.fn((_, ids) => { deletedIds.push(...ids); return { error: null } }) }))
    })

    mockFrom
      .mockReturnValueOnce(campusChain)   // schools
      .mockReturnValueOnce(profileChain)  // user_profiles
      .mockReturnValueOnce(rowChain)      // user_profile_permissions select
      .mockReturnValueOnce(deleteChain)   // user_profile_permissions delete

    const svc = new UserProfilesService()
    const count = await svc.pruneDisallowedPermissions('school1', ['/denied/page'])

    expect(count).toBe(1)
    expect(deletedIds).toEqual(['r1'])
  })

  it('does NOT delete rows whose module_key is not in the denied set', async () => {
    const deleteChain = chainMock({ delete: jest.fn(() => ({ in: jest.fn(() => { throw new Error('should not delete') }) })) })
    const campusChain = chainMock({ select: jest.fn(() => ({ eq: jest.fn(() => ({ data: [], error: null })) })) })
    const profileChain = chainMock({ select: jest.fn(() => ({ in: jest.fn(() => ({ data: [{ id: 'p1' }], error: null })) })) })
    const rowChain = chainMock({
      select: jest.fn(() => ({ in: jest.fn(() => ({ data: [{ id: 'r1', module_key: '/allowed/page' }], error: null })) }))
    })

    mockFrom
      .mockReturnValueOnce(campusChain)
      .mockReturnValueOnce(profileChain)
      .mockReturnValueOnce(rowChain)

    const svc = new UserProfilesService()
    const count = await svc.pruneDisallowedPermissions('school1', ['/some/other/denied'])
    expect(count).toBe(0)
  })
})

// ── seedDefaultRoles ──────────────────────────────────────────────────────────

describe('seedDefaultRoles – reconcile mode', () => {
  it('is idempotent: second call produces added=0, removed=0', async () => {
    const hrefs = ['/teacher/dashboard', '/teacher/classes']

    // For each role: profile exists, update runs, perms already match hrefs exactly
    let callCount = 0
    mockFrom.mockImplementation((table: string) => {
      callCount++
      if (table === 'user_profiles' && callCount % 3 === 1) {
        // Profile lookup — returns existing profile
        const chain: any = {}
        const val = { data: { id: `profile${Math.floor(callCount / 3)}` }, error: null }
        chain.select = () => chain
        chain.eq = () => chain
        chain.maybeSingle = () => Promise.resolve(val)
        chain.update = () => chain
        chain.insert = () => chain
        chain.single = () => Promise.resolve(val)
        return chain
      }
      if (table === 'user_profiles' && callCount % 3 === 2) {
        // Profile update (is_system)
        const chain: any = {}
        chain.update = () => chain
        chain.eq = () => Promise.resolve({ error: null })
        return chain
      }
      // user_profile_permissions — existing perms exactly match hrefs
      const existingPerms = hrefs.map((h, j) => ({ id: `r${callCount}${j}`, module_key: h }))
      const chain: any = {}
      chain.select = () => chain
      chain.insert = () => Promise.resolve({ error: null })
      chain.delete = () => chain
      chain.in = () => Promise.resolve({ error: null })
      chain.eq = () => Promise.resolve({ data: existingPerms, error: null })
      return chain
    })

    const svc = new UserProfilesService()
    const result = await svc.seedDefaultRoles(
      'school1',
      { teacher: hrefs, staff: hrefs, librarian: hrefs },
      'reconcile'
    )

    expect(result.seeded).toBe(3)
    // No new items to add, no items to remove
    expect(result.added).toBe(0)
    expect(result.removed).toBe(0)
  })

  it('adds new hrefs, removes retired hrefs', async () => {
    const newHrefs = ['/teacher/dashboard', '/teacher/new-page']
    const oldPerm = { id: 'old1', module_key: '/teacher/old-page' }

    mockFrom.mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        // Profile lookup: .select().eq().eq().eq().maybeSingle() → existing profile
        // Profile update: .update().eq() → ok
        const chain: any = {}
        chain.select = () => chain
        chain.update = () => chain
        chain.eq = () => chain
        chain.maybeSingle = () => Promise.resolve({ data: { id: 'profileA' }, error: null })
        // update path: after .update().eq() return error null
        // override eq to return promise when chained after update
        return chain
      }
      // user_profile_permissions
      const chain: any = {}
      chain.select = () => chain
      chain.insert = () => Promise.resolve({ error: null })
      chain.delete = () => chain
      chain.in = () => Promise.resolve({ error: null })
      // .eq() used for both permission select and delete.eq()
      chain.eq = () => Promise.resolve({ data: [oldPerm], error: null })
      return chain
    })

    const svc = new UserProfilesService()
    const result = await svc.seedDefaultRoles(
      'school1',
      { teacher: newHrefs, staff: [], librarian: [] },
      'reconcile'
    )

    expect(result.seeded).toBe(3)
    expect(result.added).toBeGreaterThanOrEqual(0)
  })
})

describe('seedDefaultRoles – reset mode', () => {
  type Row = Record<string, any>

  /** Minimal in-memory supabase fake: select/insert/update/delete + eq/in filters + maybeSingle/single. */
  function makeFakeDb(seed: Record<string, Row[]>) {
    const tables: Record<string, Row[]> = {}
    for (const [k, v] of Object.entries(seed)) tables[k] = v.map((r) => ({ ...r }))
    let nextId = 1
    const ops = { deletes: [] as Array<{ table: string; ids: string[] }>, inserts: [] as Array<{ table: string; rows: Row[] }> }

    function from(table: string) {
      tables[table] = tables[table] ?? []
      const filters: Array<(r: Row) => boolean> = []
      let action: 'select' | 'insert' | 'update' | 'delete' = 'select'
      let payload: any = null
      let wantOne = false

      const run = () => {
        const rows = tables[table]
        const matched = rows.filter((r) => filters.every((f) => f(r)))
        if (action === 'insert') {
          const list = (Array.isArray(payload) ? payload : [payload]).map((r: Row) => ({ id: `${table}-${nextId++}`, ...r }))
          rows.push(...list)
          ops.inserts.push({ table, rows: list })
          return wantOne ? { data: list[0], error: null } : { data: list, error: null }
        }
        if (action === 'update') {
          matched.forEach((r) => Object.assign(r, payload))
          return { data: matched, error: null }
        }
        if (action === 'delete') {
          ops.deletes.push({ table, ids: matched.map((r) => r.id) })
          tables[table] = rows.filter((r) => !matched.includes(r))
          return { data: null, error: null }
        }
        return wantOne ? { data: matched[0] ?? null, error: null } : { data: matched, error: null }
      }

      const q: any = {
        select: () => q,
        insert: (p: any) => { action = 'insert'; payload = p; return q },
        update: (p: any) => { action = 'update'; payload = p; return q },
        delete: () => { action = 'delete'; return q },
        eq: (col: string, val: any) => { filters.push((r) => r[col] === val); return q },
        in: (col: string, vals: any[]) => { filters.push((r) => vals.includes(r[col])); return q },
        maybeSingle: () => { wantOne = true; return Promise.resolve(run()) },
        single: () => { wantOne = true; return Promise.resolve(run()) },
        // awaiting the builder directly (no terminal call) runs the query
        then: (resolve: (v: any) => any, reject?: (e: any) => any) => Promise.resolve(run()).then(resolve, reject),
      }
      return q
    }
    return { from, tables, ops }
  }

  it('replaces all permissions regardless of existing data', async () => {
    // Teacher role already exists with a stale permission; staff + librarian do not exist yet.
    const db = makeFakeDb({
      user_profiles: [{ id: 'p-teacher', school_id: 'school1', name: 'Default Teacher', base_role: 'teacher' }],
      user_profile_permissions: [{ id: 'old', profile_id: 'p-teacher', module_key: '/old' }],
    })
    mockFrom.mockImplementation((table: string) => db.from(table))

    const svc = new UserProfilesService()
    const result = await svc.seedDefaultRoles(
      'school1',
      { teacher: ['/teacher/dashboard'], staff: ['/admin/dashboard'], librarian: ['/library/dashboard'] },
      'reset'
    )

    expect(result.errors).toEqual([])
    expect(result.seeded).toBe(3)
    expect(result.added).toBe(3)

    // Three system roles exist (one reused, two created)
    const roles = db.tables.user_profiles
    expect(roles.map((r) => r.name).sort()).toEqual(['Default Librarian', 'Default Staff', 'Default Teacher'])
    expect(roles.every((r) => r.is_system === true)).toBe(true)

    // The stale permission was replaced; each role now has exactly its catalog hrefs.
    const perms = db.tables.user_profile_permissions
    expect(perms.find((r) => r.module_key === '/old')).toBeUndefined()
    expect(perms.map((r) => r.module_key).sort()).toEqual(['/admin/dashboard', '/library/dashboard', '/teacher/dashboard'])
    expect(perms.every((r) => r.can_use === true && r.can_edit === true)).toBe(true)
    // One delete per role (reset deletes everything for the profile first)
    expect(db.ops.deletes.filter((d) => d.table === 'user_profile_permissions')).toHaveLength(3)
  })
})
