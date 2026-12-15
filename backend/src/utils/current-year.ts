import { supabase } from '../config/supabase'
import { TtlCache } from './ttl-cache'
import { onTableWrite, perfCachesOn } from './write-invalidation'

/**
 * The current academic year id of a (main) school, cached 60 s and cleared by any backend write to
 * academic_years. Dashboards looked it up on every request. Off in tests (fake DBs change per case).
 */
const cache = new TtlCache<string | null>(60_000)
onTableWrite(['academic_years'], () => cache.clear())
const on = () => perfCachesOn() && !process.env.JEST_WORKER_ID

export async function currentAcademicYearId(mainSchoolId: string): Promise<{ id: string | null; error: unknown }> {
  if (on()) {
    const hit = cache.get(mainSchoolId)
    if (hit !== undefined) return { id: hit, error: null }
  }
  const { data, error } = await supabase.from('academic_years').select('id').eq('school_id', mainSchoolId).eq('is_current', true).maybeSingle()
  if (error) return { id: null, error }
  const id = (data as any)?.id ?? null
  if (on()) cache.set(mainSchoolId, id)
  return { id, error: null }
}
