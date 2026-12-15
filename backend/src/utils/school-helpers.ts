import { supabase } from '../config/supabase'
import { parentSchoolOf } from './campus.util'
import { TtlCache } from './ttl-cache'
import { onTableWrite, perfCachesOn } from './write-invalidation'

/**
 * Gets the effective school ID for querying school-wide resources
 * If the school is a campus, returns the parent school ID
 * Otherwise, returns the school ID itself
 * 
 * Use this for resources that should be shared across all campuses:
 * - Academic Years
 * - Fee Structures (school-wide)
 * - School-level Settings
 * 
 * @param schoolId - The school ID to check
 * @returns The effective school ID (parent if campus, otherwise original)
 */
export async function getEffectiveSchoolId(schoolId: string): Promise<string> {
  // Cached parent lookup (utils/campus.util.ts, cleared on any `schools` write).
  return (await parentSchoolOf(schoolId)) || schoolId
}

/**
 * Gets all campus IDs for a given school (including the school itself)
 * Used when admins need to see aggregated data from all campuses
 * 
 * @param schoolId - The parent school ID
 * @returns Array of school IDs (parent + all campuses)
 */
export async function getAllCampusIds(schoolId: string): Promise<string[]> {
  const hit = campusIdsOn() ? campusIdsCache.get(schoolId) : undefined
  if (hit) return [...hit]
  const { data, error } = await supabase
    .from('schools')
    .select('id')
    .or(`id.eq.${schoolId},parent_school_id.eq.${schoolId}`)

  if (error || !data) {
    return [schoolId]
  }

  const ids = data.map(school => school.id)
  if (campusIdsOn()) {
    if (campusIdsCache.size > 5_000) campusIdsCache.clear()
    campusIdsCache.set(schoolId, ids)
  }
  return [...ids]
}

/** Campus lists per main school; cleared on any backend `schools` write. Off in tests. */
const campusIdsCache = new TtlCache<string[]>(10 * 60 * 1000)
onTableWrite(['schools'], () => campusIdsCache.clear())
const campusIdsOn = () => perfCachesOn() && !process.env.JEST_WORKER_ID

/**
 * Checks if a school is a campus (has a parent school)
 * 
 * @param schoolId - The school ID to check
 * @returns True if the school is a campus, false otherwise
 */
export async function isCampus(schoolId: string): Promise<boolean> {
  // Cached parent lookup (cleared on any `schools` write); a missing school is not a campus.
  return !!(await parentSchoolOf(schoolId))
}
