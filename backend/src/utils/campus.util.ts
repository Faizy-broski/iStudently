import { supabase } from '../config/supabase'
import { TtlCache } from './ttl-cache'
import { onTableWrite, perfCachesOn } from './write-invalidation'

// ============================================================================
// HELPER: Get main school ID (handles campus hierarchy)
// ============================================================================
// Shared across services. Previously duplicated locally in
// timetable.service.ts, teacher.service.ts, rooms.service.ts,
// scheduling.service.ts, schedule-requests.service.ts, and
// student-dashboard.service.ts — consolidated here.

export const getMainSchoolId = async (schoolId: string): Promise<string> => {
  // If this school has a parent, return the parent (main school); otherwise it is the main school.
  const parent = await parentSchoolOf(schoolId)
  return parent || schoolId
}

/**
 * parent_school_id of a school (null for a main school, undefined when the row is missing or the read
 * failed). Cached: this lookup ran on almost every request (about 230 call sites); any backend write
 * to `schools` clears it. Off in tests, whose fake databases change between cases.
 */
const parentCache = new TtlCache<string | null>(10 * 60 * 1000)
onTableWrite(['schools'], () => parentCache.clear())
const cacheOn = () => perfCachesOn() && !process.env.JEST_WORKER_ID

export async function parentSchoolOf(schoolId: string): Promise<string | null | undefined> {
  if (cacheOn()) {
    const hit = parentCache.get(schoolId)
    if (hit !== undefined) return hit
  }
  const { data: school, error } = await supabase.from('schools').select('id, parent_school_id').eq('id', schoolId).single()
  if (error || !school) return undefined
  const parent = (school as any).parent_school_id ?? null
  if (cacheOn()) {
    if (parentCache.size > 5_000) parentCache.clear()
    parentCache.set(schoolId, parent)
  }
  return parent
}
