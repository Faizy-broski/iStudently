import { supabase } from '../config/supabase'
import { schoolRootId, schoolScopeIds } from './campus-validation'
import {
  DEVICE_ID_RE, UUID_RE, describeDevice, isMissingSchema, toView,
  type AdminDeviceRow, type DeviceView, type VlabyDeviceRow,
} from './vlaby-devices'

/**
 * Jahbadh Lab concurrent-device limit: same rules as the VLaby one (utils/vlaby-devices.ts) with its
 * own table and setting, so the super admin sets the two limits independently.
 *   school_settings.jahbadh_lab_device_limit  (1-20, null = unlimited)
 *   jahbadh_lab_devices                       (one row per user + device)
 * A user keeps the first `limit` devices they registered (oldest first); a new device beyond the
 * limit is refused until the user releases one (or the super admin resets them). Super admins are
 * exempt. Before the migration the check fails open.
 */

export type LabDeviceCheck =
  | { allowed: true }
  | { allowed: false; code: 'LAB_DEVICE_LIMIT' | 'LAB_DEVICE_ID_REQUIRED'; limit: number; devices: DeviceView[] }

const TABLE = 'jahbadh_lab_devices'
const COLUMNS = 'id, school_id, profile_id, device_id, platform, label, first_seen_at, last_seen_at'

let warnedMissing = false
function warnMissingOnce(): void {
  if (warnedMissing) return
  warnedMissing = true
  console.warn('[lab-devices] jahbadh_lab_devices table or school_settings.jahbadh_lab_device_limit is missing: run backend/migrations/jahbadh_lab_devices.sql. The lab device limit is NOT enforced until then.')
}

/** The limit that applies to a school: its own setting, else its main school's. null = unlimited. */
export async function getLabDeviceLimit(schoolId: string): Promise<number | null> {
  const root = await schoolRootId(schoolId)
  const ids = [...new Set([schoolId, root].filter((x): x is string => !!x))]
  for (const id of ids) {
    const { data, error } = await supabase
      .from('school_settings').select('jahbadh_lab_device_limit').eq('school_id', id).is('campus_id', null).maybeSingle()
    if (error) throw error
    const limit = (data as { jahbadh_lab_device_limit?: number | null } | null)?.jahbadh_lab_device_limit
    if (typeof limit === 'number') return limit
  }
  return null
}

export async function setLabDeviceLimit(schoolId: string, limit: number | null): Promise<void> {
  const { data: existing, error: findErr } = await supabase
    .from('school_settings').select('id').eq('school_id', schoolId).is('campus_id', null).maybeSingle()
  if (findErr) throw findErr
  if (existing?.id) {
    const { error } = await supabase.from('school_settings').update({ jahbadh_lab_device_limit: limit }).eq('id', existing.id)
    if (error) throw error
  } else {
    const { error } = await supabase.from('school_settings').insert({ school_id: schoolId, campus_id: null, jahbadh_lab_device_limit: limit })
    if (error) throw error
  }
}

export async function listUserLabDevices(profileId: string): Promise<VlabyDeviceRow[]> {
  const { data, error } = await supabase.from(TABLE).select(COLUMNS).eq('profile_id', profileId).order('first_seen_at', { ascending: true })
  if (error) throw error
  return (data ?? []) as VlabyDeviceRow[]
}

/** Called before an experiment link is signed. Registers the device if it fits, else refuses with the user's list. */
export async function checkAndRegisterLabDevice(input: {
  schoolId: string | null | undefined
  profileId: string
  role: string
  deviceId: string | null | undefined
  userAgent?: string | null
}): Promise<LabDeviceCheck> {
  const { schoolId, profileId, role, userAgent } = input
  if (role === 'super_admin' || !schoolId) return { allowed: true }

  try {
    const limit = await getLabDeviceLimit(schoolId)
    if (limit === null) return { allowed: true }

    const deviceId = input.deviceId && DEVICE_ID_RE.test(input.deviceId) ? input.deviceId : null
    const devices = await listUserLabDevices(profileId)

    if (!deviceId) return { allowed: false, code: 'LAB_DEVICE_ID_REQUIRED', limit, devices: devices.map((d) => toView(d)) }

    const index = devices.findIndex((d) => d.device_id === deviceId)
    if (index >= 0) {
      if (index >= limit) return { allowed: false, code: 'LAB_DEVICE_LIMIT', limit, devices: devices.map((d) => toView(d, deviceId)) }
      const { error } = await supabase.from(TABLE).update({ last_seen_at: new Date().toISOString() }).eq('id', devices[index].id)
      if (error) throw error
      return { allowed: true }
    }

    if (devices.length >= limit) return { allowed: false, code: 'LAB_DEVICE_LIMIT', limit, devices: devices.map((d) => toView(d, deviceId)) }

    const { label, platform } = describeDevice(userAgent)
    const { data: inserted, error: insertErr } = await supabase
      .from(TABLE)
      .insert({ school_id: schoolId, profile_id: profileId, device_id: deviceId, platform, label, user_agent: (userAgent ?? '').slice(0, 300) || null })
      .select('id')
      .single()
    if (insertErr) {
      if (insertErr.code === '23505') return { allowed: true } // same new device twice at once
      throw insertErr
    }

    // Two different new devices racing past the count: keep the earlier one, drop this one.
    const insertedId = (inserted as { id: string }).id
    const after = await listUserLabDevices(profileId)
    if (after.length > limit && after.findIndex((d) => d.id === insertedId) >= limit) {
      await supabase.from(TABLE).delete().eq('id', insertedId)
      return { allowed: false, code: 'LAB_DEVICE_LIMIT', limit, devices: after.filter((d) => d.id !== insertedId).map((d) => toView(d, deviceId)) }
    }
    return { allowed: true }
  } catch (err) {
    if (isMissingSchema(err)) {
      warnMissingOnce()
      return { allowed: true }
    }
    throw err
  }
}

export async function releaseOwnLabDevice(profileId: string, id: string): Promise<boolean> {
  if (!UUID_RE.test(id)) return false
  const { data, error } = await supabase.from(TABLE).delete().eq('id', id).eq('profile_id', profileId).select('id')
  if (error) throw error
  return (data ?? []).length > 0
}

/** Super admin: newest-first devices of a school and its campuses (max 500) with the user's name. */
export async function listSchoolLabDevices(schoolId: string): Promise<AdminDeviceRow[]> {
  const scope = await schoolScopeIds(schoolId)
  const { data, error } = await supabase.from(TABLE).select(COLUMNS).in('school_id', scope).order('last_seen_at', { ascending: false }).limit(500)
  if (error) throw error
  const rows = (data ?? []) as VlabyDeviceRow[]
  const ids = [...new Set(rows.map((r) => r.profile_id))]
  const people = new Map<string, { name: string; role: string | null }>()
  if (ids.length) {
    const { data: profiles, error: pErr } = await supabase.from('profiles').select('id, first_name, last_name, role').in('id', ids)
    if (pErr) throw pErr
    for (const p of (profiles ?? []) as Array<{ id: string; first_name: string | null; last_name: string | null; role: string | null }>) {
      people.set(p.id, { name: `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim(), role: p.role })
    }
  }
  return rows.map((r) => ({ ...r, user_name: people.get(r.profile_id)?.name ?? '', role: people.get(r.profile_id)?.role ?? null }))
}

export async function removeLabDevice(id: string): Promise<boolean> {
  if (!UUID_RE.test(id)) return false
  const { data, error } = await supabase.from(TABLE).delete().eq('id', id).select('id')
  if (error) throw error
  return (data ?? []).length > 0
}

export async function resetUserLabDevices(schoolId: string, profileId: string): Promise<number> {
  const scope = await schoolScopeIds(schoolId)
  const { data, error } = await supabase.from(TABLE).delete().eq('profile_id', profileId).in('school_id', scope).select('id')
  if (error) throw error
  return (data ?? []).length
}

export { isMissingSchema as isLabDevicesMissing }
