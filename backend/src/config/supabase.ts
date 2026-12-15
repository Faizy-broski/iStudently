import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import { trackDb } from '../utils/perf-context'
import { noteSupabaseWrite } from '../utils/write-invalidation'

dotenv.config()

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌ CRITICAL ERROR: Missing Supabase environment variables!')
  console.error('Required variables:')
  console.error('  - SUPABASE_URL:', process.env.SUPABASE_URL ? '✓ Set' : '✗ MISSING')
  console.error('  - SUPABASE_SERVICE_ROLE_KEY:', process.env.SUPABASE_SERVICE_ROLE_KEY ? '✓ Set' : '✗ MISSING')
  console.error('\nPlease check your .env file or cPanel environment variables.')
  throw new Error('Missing Supabase environment variables')
}

/**
 * fetch for the Supabase clients: a read (GET/HEAD) that fails at the network level ("TypeError:
 * fetch failed", ECONNRESET under load) is tried once more after a short pause. Writes are never
 * repeated here (an insert could land twice); their callers report the error (Jahbadh test report,
 * issue 3: "500 TypeError: fetch failed" while teachers were saving).
 */
export const retryingFetch: typeof fetch = async (input, init) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  // Writes clear the caches built from the written table, before and after (utils/write-invalidation).
  const isWrite = method !== 'GET' && method !== 'HEAD'
  const url = isWrite ? (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url) : ''
  if (isWrite) noteSupabaseWrite(url)
  return trackDb(async () => {
    try {
      return await fetch(input, init)
    } catch (e) {
      if (method !== 'GET' && method !== 'HEAD') throw e
      if (init?.signal?.aborted) throw e
      await new Promise((r) => setTimeout(r, 250))
      return fetch(input, init)
    } finally {
      if (isWrite) noteSupabaseWrite(url)
    }
  })
}

// Backend client with SERVICE_ROLE_KEY (bypasses RLS, full access)
export const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    },
    db: {
      schema: 'public'
    },
    global: {
      headers: {
        'x-supabase-role': 'service_role'
      },
      fetch: retryingFetch,
    }
  }
)

// Auth client for token verification - use SERVICE_ROLE_KEY for server-side verification
export const supabaseAuth = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    },
    global: { fetch: retryingFetch },
  }
)
