import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import * as clientIndex from './index'
import { createApiClient } from './client'

// Whole-surface contract: builds the backend route table from app.ts (registerRoutes + the router
// files, following nested router.use mounts), then checks that
//   1. every call any api-client module makes (the app's calls) hits a mounted route, method included;
//   2. every endpoint string in frontend/src/lib/api/*.ts (static scan; `${...}` becomes `:param`)
//      hits a mounted route (path only: the web's method sits in fetch options).

const ROOT = join(__dirname, '../../..')
const BACKEND_SRC = join(ROOT, 'backend/src')
const APP_TS = join(BACKEND_SRC, 'app.ts')
const WEB_API = join(ROOT, 'frontend/src/lib/api')

type Route = { method: string; re: RegExp; path: string }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const read = (f: string) => readFileSync(f, 'utf8')

function resolveImport(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec)
  for (const c of [`${base}.ts`, join(base, 'index.ts')]) if (existsSync(c)) return c
  return null
}

/** import name -> file, for default and named imports of relative modules. */
function importMap(file: string): Map<string, string> {
  const map = new Map<string, string>()
  const src = read(file)
  for (const m of src.matchAll(/import\s+(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*['"](\.[^'"]+)['"]/g)) {
    const target = resolveImport(file, m[3])
    if (!target) continue
    if (m[1]) map.set(m[1], target)
    for (const part of (m[2] ?? '').split(',')) {
      const [orig, alias] = part.trim().split(/\s+as\s+/)
      if (orig) map.set(alias ?? orig, target)
    }
  }
  return map
}

function joinPath(prefix: string, p: string) {
  return `${prefix}/${p}`.replace(/\/+/g, '/').replace(/(.)\/$/, '$1')
}

const routerFileCache = new Map<string, { method: string; path: string }[]>()
/** Routes of one router file (paths relative to its mount), following `x.use('/p', child)` mounts. */
function fileRoutes(file: string, seen = new Set<string>()): { method: string; path: string }[] {
  if (seen.has(file)) return []
  seen.add(file)
  const src = read(file)
  const out: { method: string; path: string }[] = []
  for (const m of src.matchAll(/\b\w*[rR]outer\w*\.(get|post|put|patch|delete|all)\(\s*['"`]([^'"`]*)['"`]/g)) out.push({ method: m[1].toUpperCase(), path: m[2] })
  for (const m of src.matchAll(/\b\w*[rR]outer\w*\.route\(\s*['"`]([^'"`]*)['"`]\)((?:\s*\.(?:get|post|put|patch|delete|all)\([^)]*\))+)/g))
    for (const v of m[2].matchAll(/\.(get|post|put|patch|delete|all)\(/g)) out.push({ method: v[1].toUpperCase(), path: m[1] })
  const imports = importMap(file)
  for (const m of src.matchAll(/\b\w*[rR]outer\w*\.use\(\s*['"`]([^'"`]+)['"`]\s*,[^;]*?\b(\w+)\s*\)/g)) {
    const child = imports.get(m[2])
    if (child) for (const r of fileRoutes(child, seen)) out.push({ method: r.method, path: joinPath(m[1], r.path) })
  }
  return out
}

function buildRouteTable(): Route[] {
  const src = read(APP_TS)
  const imports = importMap(APP_TS)
  const table: Route[] = []
  const mounts: [string, string][] = []
  for (const m of src.matchAll(/registerRoutes\(\s*['"`]([^'"`]*)['"`]\s*,\s*(\w+)\s*\)/g)) mounts.push([m[1], m[2]])
  const alias: Record<string, string> = { rolloverOnly: 'rolloverRoutes' }
  for (const [mount, name] of mounts) {
    const file = imports.get(alias[name] ?? name)
    if (!file) continue
    for (const r of (routerFileCache.get(file) ?? (routerFileCache.set(file, fileRoutes(file)), routerFileCache.get(file)!))) {
      const full = joinPath(mount, r.path)
      table.push({ method: r.method, path: full, re: new RegExp(`^${esc(full).replace(/:\w+/g, '[^/]+').replace(/\\\*/g, '.*')}/?$`) })
    }
  }
  return table
}

const TABLE = buildRouteTable()
const hasRoute = (method: string, path: string) => TABLE.some((r) => (r.method === 'ALL' || method === '*' || r.method === method) && r.re.test(path))

describe('backend route table', () => {
  it('is built from app.ts', () => {
    expect(TABLE.length).toBeGreaterThan(1500)
    expect(hasRoute('GET', '/auth/me')).toBe(true)
    expect(hasRoute('GET', '/fees/categories')).toBe(true)
    expect(hasRoute('GET', '/definitely/not/a/route')).toBe(false)
    expect(hasRoute('DELETE', '/auth/me')).toBe(false)
  })
})

// ---------------------------------------------------------------------------------------------
// 1. api-client (mobile) calls
// ---------------------------------------------------------------------------------------------

/** Modules whose helpers build URLs for downloads/links rather than calling the API, or that need typed args. */
const NON_CALLS = new Set(['templatePath', 'exportPath', 'mediaPath', 'rawMediaPath'])

async function recordModule(factory: (api: any) => Record<string, any>) {
  const calls: { method: string; path: string }[] = []
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', path: new URL(url).pathname.replace(/^\/api/, '') })
    return new Response(JSON.stringify({ success: true, data: null }), { status: 200 })
  })
  const api = createApiClient({ baseUrl: 'https://api.test/api', getToken: async () => 't', fetch: fetch as any })
  const mod = factory(api)
  for (const [name, fn] of Object.entries(mod)) {
    if (typeof fn !== 'function' || NON_CALLS.has(name)) continue
    for (const args of [['campus-1', 'x', 1], ['x', 'x', 'x'], [{}, {}, {}]]) {
      const before = calls.length
      try {
        await fn(...args)
      } catch {
        /* args of the wrong shape: try the next set */
      }
      if (calls.length > before) break
    }
  }
  return calls
}

const factories = Object.entries(clientIndex).filter(([k, v]) => /Api$/.test(k) && typeof v === 'function') as [string, (api: any) => Record<string, any>][]

describe('every api-client module call resolves to a mounted backend route', () => {
  it('finds the modules', () => {
    expect(factories.length).toBeGreaterThan(80)
  })

  // Calls the generic dummy arguments cannot shape correctly (path segments built from enum args):
  // these modules are covered by the dedicated tests in contract.test.ts / admin.contract.test.ts.
  const ARG_SENSITIVE = new Set(['adminAccountingApi', 'adminGroupAssignApi', 'adminEmployeesApi'])

  it.each(factories.filter(([k]) => !ARG_SENSITIVE.has(k)))('%s', async (_name, factory) => {
    const calls = await recordModule(factory)
    expect(calls.length).toBeGreaterThan(0)
    const missing = calls.filter((c) => !hasRoute(c.method, c.path)).map((c) => `${c.method} ${c.path}`)
    expect([...new Set(missing)]).toEqual([])
  })
})

// ---------------------------------------------------------------------------------------------
// 2. web (frontend/src/lib/api) endpoint strings
// ---------------------------------------------------------------------------------------------

/** `${...}` inside an endpoint literal -> `:param`; a trailing `${query}` glued to a segment is dropped. */
export function normalizeEndpoint(raw: string): string {
  // Brace-aware replacement: `${qs ? `?${qs}` : ''}` nests. A whole segment becomes :param, a
  // suffix glued to a segment end is dropped, one inside a segment becomes :param.
  let p = ''
  for (let i = 0; i < raw.length; ) {
    if (raw[i] === '$' && raw[i + 1] === '{') {
      let depth = 1
      let k = i + 2
      while (k < raw.length && depth > 0) {
        if (raw[k] === '{') depth++
        else if (raw[k] === '}') depth--
        k++
      }
      const atSegmentStart = p === '' || p.endsWith('/')
      p += atSegmentStart ? ':param' : '\u0000'
      i = k
    } else p += raw[i++]
  }
  p = p.split('?')[0].replace(/\u0000+$/, '').replace(/\u0000/g, ':param')
  return p.replace(/\/+/g, '/').replace(/(.)\/$/, '$1')
}

type WebCall = { file: string; line: number; path: string }

/** Reads a '…', "…" or `…` literal starting at src[i] (a quote); template `${…}` may nest braces and strings. */
function readLiteral(src: string, i: number): { text: string; end: number } | null {
  const q = src[i]
  if (q !== "'" && q !== '"' && q !== '`') return null
  let j = i + 1
  let text = ''
  while (j < src.length) {
    const c = src[j]
    if (c === '\\') { text += src[j + 1]; j += 2; continue }
    if (c === q) return { text, end: j + 1 }
    if (q === '`' && c === '$' && src[j + 1] === '{') {
      let depth = 1
      let k = j + 2
      while (k < src.length && depth > 0) {
        if (src[k] === '{') depth++
        else if (src[k] === '}') depth--
        k++
      }
      text += src.slice(j, k)
      j = k
      continue
    }
    if (q !== '`' && c === '\n') return null
    text += c
    j++
  }
  return null
}

/** `${API_URL}/prefix${endpoint}` inside a file's own request helper -> "/prefix". */
function localPrefix(src: string): string {
  return src.match(/\$\{API_URL\}(\/[A-Za-z0-9/_-]*)\$\{endpoint\}/)?.[1] ?? ''
}

// Web endpoint strings that have no backend route today (dead helpers with no callers). Remove an
// entry when the function is deleted or the route exists; the test fails if an entry is stale.
const KNOWN_DEAD_WEB_CALLS = new Set([
  'frontend/src/lib/api/accounting.ts /accounting/salaries', // getSalaries/createSalary: salaries moved to /salary/records (backend/src/routes/accounting.routes.ts note)
  'frontend/src/lib/api/accounting.ts /accounting/salaries/staff/:param',
  'frontend/src/lib/api/accounting.ts /accounting/salaries/totals/:param',
  'frontend/src/lib/api/accounting.ts /accounting/salaries/:param',
])

export function scanWebCalls(): WebCall[] {
  const out: WebCall[] = []
  const starters = /\b(?:apiRequest|apiFetch|authFetch|fetch|simpleFetch)\s*(?:<[^()]*?>)?\(\s*(?=['"`])/g
  const urlAssign = /\b(?:url|endpoint)\s*=\s*(?=`\$\{API_URL\})/g
  for (const f of readdirSync(WEB_API).filter((f) => f.endsWith('.ts'))) {
    const src = read(join(WEB_API, f))
    const prefix = localPrefix(src)
    for (const re of [starters, urlAssign]) {
      re.lastIndex = 0
      for (const m of src.matchAll(re)) {
        const lit = readLiteral(src, m.index! + m[0].length)
        if (!lit) continue
        let t = lit.text
        if (t.startsWith('${API_URL}')) t = t.slice('${API_URL}'.length)
        else if (!t.startsWith('/')) continue
        else if (/\b(?:fetch|simpleFetch)\s*(?:<[^()]*?>)?\($/.test(m[0]) && !t.startsWith('/api/')) continue // fetch('/x'): not the API
        if (!t.startsWith('/')) continue // e.g. `${API_URL}${endpoint}` inside a generic helper
        // The routes are mounted at /api/x and /x, so a leading /api is the same route.
        const path = normalizeEndpoint((re === starters && !m[0].includes('API_URL') && /^\/api\//.test(t) ? '' : prefix) + t).replace(/^\/api(?=\/)/, '')
        out.push({ file: `frontend/src/lib/api/${f}`, line: src.slice(0, m.index).split('\n').length, path })
      }
    }
  }
  return out
}

describe('normalizeEndpoint', () => {
  it('maps template segments to :param and drops query strings', () => {
    expect(normalizeEndpoint('/students/${id}/grades?x=${y}')).toBe('/students/:param/grades')
    expect(normalizeEndpoint('/students${qs}')).toBe('/students')
    expect(normalizeEndpoint('/a/${b}/${c}/')).toBe('/a/:param/:param')
    expect(normalizeEndpoint('/a/x-${b}')).toBe('/a/x-')
    expect(normalizeEndpoint('/quiz${qs({ a: b })}')).toBe('/quiz')
  })
})

describe('web API files call mounted backend routes', () => {
  const calls = scanWebCalls()
  it('finds the web calls', () => {
    expect(calls.length).toBeGreaterThan(500)
  })
  it('every endpoint has a backend route', () => {
    const missing = calls.filter((c) => !hasRoute('*', c.path))
    const unexpected = missing.filter((c) => !KNOWN_DEAD_WEB_CALLS.has(`${c.file} ${c.path}`)).map((c) => `${c.file}:${c.line} ${c.path}`)
    expect(unexpected).toEqual([])
    // Stale allow-list entries must go.
    const stale = [...KNOWN_DEAD_WEB_CALLS].filter((k) => !missing.some((c) => `${c.file} ${c.path}` === k))
    expect(stale).toEqual([])
  })
})
