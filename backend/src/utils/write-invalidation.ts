/**
 * Clears in-process caches when the backend writes to the tables they were built from.
 *
 * The auth context, school roots, plugin gates and settings are cached to save Supabase round trips
 * on every request. Instead of hooking every write path by hand (easy to miss one → a stale role,
 * a suspended school still let in), every non-GET Supabase request the backend sends is inspected
 * here (`/rest/v1/<table>`, `/rest/v1/rpc/<fn>`, `/auth/v1/admin/...`) and the caches that depend
 * on that table are cleared, before and after the write. The browser and the app never write these
 * tables directly (they go through this API). Single process (pm2 single instance), see RUNBOOK.
 * Writes made outside this process (SQL editor, Supabase dashboard) are covered by the caches' TTLs.
 */

type Listener = () => void

const listeners = new Map<string, Set<Listener>>()
const rpcMatchers: { re: RegExp; fn: Listener }[] = []

/** Runs `fn` whenever the backend writes to one of `tables` ('auth:admin' = Supabase Auth admin API). */
export function onTableWrite(tables: string[], fn: Listener): void {
  for (const t of tables) {
    let set = listeners.get(t)
    if (!set) listeners.set(t, (set = new Set()))
    set.add(fn)
  }
}

/** Runs `fn` when an RPC whose name matches `re` is called (RPCs that update the watched tables). */
export function onRpcCall(re: RegExp, fn: Listener): void {
  rpcMatchers.push({ re, fn })
}

/** The written target of a Supabase request URL, or null for anything else. */
export function writeTarget(url: string): { table?: string; rpc?: string; authAdmin?: boolean } | null {
  let path: string
  try {
    path = new URL(url).pathname
  } catch {
    return null
  }
  if (path.startsWith('/auth/v1/admin/')) return { authAdmin: true }
  if (path.startsWith('/auth/v1/logout')) return { authAdmin: true }
  const rpc = path.match(/^\/rest\/v1\/rpc\/([^/?]+)/)
  if (rpc) return { rpc: decodeURIComponent(rpc[1]) }
  const table = path.match(/^\/rest\/v1\/([^/?]+)/)
  return table ? { table: decodeURIComponent(table[1]) } : null
}

/** Called by the Supabase fetch wrapper for every non-GET/HEAD request. */
export function noteSupabaseWrite(url: string): void {
  const target = writeTarget(url)
  if (!target) return
  const run = (set?: Set<Listener>) => set?.forEach((fn) => safe(fn))
  if (target.authAdmin) run(listeners.get('auth:admin'))
  if (target.table) run(listeners.get(target.table))
  if (target.rpc) for (const m of rpcMatchers) if (m.re.test(target.rpc)) safe(m.fn)
}

function safe(fn: Listener) {
  try {
    fn()
  } catch (e) {
    console.error('cache invalidation listener failed', e)
  }
}

/** Kill switch: PERF_CACHES=off turns the new caches back to their old short lifetimes. */
export const perfCachesOn = () => process.env.PERF_CACHES !== 'off'

/** A TTL from the environment (ms), within [min, max], else the default. */
export function envTtl(name: string, fallback: number, min = 0, max = 3_600_000): number {
  const v = Number(process.env[name])
  return Number.isFinite(v) && v >= min && v <= max ? v : fallback
}
