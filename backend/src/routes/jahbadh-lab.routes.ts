import { Router, Request, Response } from 'express'
import { supabase } from '../config/supabase'
import { authenticate } from '../middlewares/auth.middleware'
import { requireSuperAdmin } from '../middlewares/role.middleware'
import {
  checkAndRegisterLabDevice, getLabDeviceLimit, isLabDevicesMissing, listSchoolLabDevices, listUserLabDevices,
  releaseOwnLabDevice, removeLabDevice, resetUserLabDevices, setLabDeviceLimit,
} from '../utils/lab-devices'
import { MAX_DEVICE_LIMIT, UUID_RE, toView } from '../utils/vlaby-devices'
import {
  canOpenLab, isLabColumnMissing, isLabEnabledForSchool, isLabFile, setLabEnabledForSchool, signLabLink,
} from '../services/jahbadh-lab.service'

const router = Router()
router.use(authenticate)


async function guard(req: Request, res: Response): Promise<boolean> {
  let ok = false
  try {
    ok = await canOpenLab((req as any).profile)
  } catch (e) {
    console.error('[jahbadh-lab] access check failed', (e as Error).message)
  }
  if (!ok) {
    res.status(403).json({ success: false, error: 'Jahbadh Lab is in testing and not available for your account yet', code: 'LAB_BETA' })
  }
  return ok
}

router.get('/access', async (req, res) => {
  if (!(await guard(req, res))) return
  res.json({ success: true, data: { allowed: true } })
})

function deviceIdOf(req: Request): string | null {
  const raw = req.headers['x-device-id']
  return typeof raw === 'string' && raw ? raw : null
}

// A short-lived signed address for the catalog or one experiment. Opening an experiment counts the
// device against the school's device limit (the catalog does not).
router.get('/link', async (req, res) => {
  if (!(await guard(req, res))) return
  const file = req.query.file
  if (!isLabFile(file)) return res.status(400).json({ success: false, error: 'Invalid file' })
  if (file !== 'catalog.json') {
    const profile = (req as any).profile
    try {
      const check = await checkAndRegisterLabDevice({
        schoolId: profile?.school_id,
        profileId: profile?.id,
        role: profile?.role,
        deviceId: deviceIdOf(req),
        userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
      })
      if (check.allowed === false) {
        return res.status(409).json({
          success: false,
          code: check.code,
          error: 'This account is using Jahbadh Lab on the maximum number of devices',
          data: { limit: check.limit, devices: check.devices },
        })
      }
    } catch (e) {
      console.error('[jahbadh-lab] device check failed', (e as Error).message)
      return res.status(500).json({ success: false, error: 'Failed to check the device limit' })
    }
  }
  const lang = typeof req.query.lang === 'string' ? req.query.lang : undefined
  try {
    res.json({ success: true, data: { url: signLabLink(file, lang) } })
  } catch (e) {
    console.error('[jahbadh-lab] link signing failed', (e as Error).message)
    res.status(503).json({ success: false, error: 'Jahbadh Lab is not configured on this server' })
  }
})

// Super admin: switch the testing access on or off for a school.
router.get('/school-access', requireSuperAdmin, async (req, res) => {
  const schoolId = req.query.school_id
  if (typeof schoolId !== 'string' || !UUID_RE.test(schoolId)) return res.status(400).json({ success: false, error: 'school_id is required' })
  try {
    res.json({ success: true, data: { school_id: schoolId, enabled: await isLabEnabledForSchool(schoolId) } })
  } catch (e) {
    console.error('[jahbadh-lab] read failed', (e as Error).message)
    res.status(500).json({ success: false, error: 'Failed to read the lab access' })
  }
})

router.put('/school-access', requireSuperAdmin, async (req, res) => {
  const schoolId = req.body?.school_id
  const enabled = req.body?.enabled
  if (typeof schoolId !== 'string' || !UUID_RE.test(schoolId) || typeof enabled !== 'boolean') {
    return res.status(400).json({ success: false, error: 'school_id and enabled (true/false) are required' })
  }
  try {
    const { data: school } = await supabase.from('schools').select('id').eq('id', schoolId).maybeSingle()
    if (!school) return res.status(404).json({ success: false, error: 'School not found' })
    await setLabEnabledForSchool(schoolId, enabled)
    res.json({ success: true, data: { school_id: schoolId, enabled } })
  } catch (e) {
    if (isLabColumnMissing(e)) return res.status(503).json({ success: false, code: 'not_migrated', error: 'Run backend/migrations/jahbadh_lab_access.sql first.' })
    console.error('[jahbadh-lab] write failed', (e as Error).message)
    res.status(500).json({ success: false, error: 'Failed to save the lab access' })
  }
})

// The caller's own devices (to release one when over the limit).
router.get('/my-devices', async (req, res) => {
  const profile = (req as any).profile
  if (!profile) return res.status(401).json({ success: false, error: 'Unauthorized' })
  try {
    const limit = profile.role === 'super_admin' || !profile.school_id ? null : await getLabDeviceLimit(profile.school_id)
    const rows = await listUserLabDevices(profile.id)
    const current = deviceIdOf(req)
    res.json({ success: true, data: { limit, devices: rows.map((r) => toView(r, current)) } })
  } catch (e) {
    if (isLabDevicesMissing(e)) return res.json({ success: true, data: { limit: null, devices: [] } })
    console.error('[jahbadh-lab] my-devices failed', (e as Error).message)
    res.status(500).json({ success: false, error: 'Failed to load your devices' })
  }
})

router.delete('/my-devices/:id', async (req, res) => {
  const profile = (req as any).profile
  if (!profile) return res.status(401).json({ success: false, error: 'Unauthorized' })
  try {
    if (!(await releaseOwnLabDevice(profile.id, req.params.id))) return res.status(404).json({ success: false, error: 'Device not found' })
    res.json({ success: true })
  } catch (e) {
    console.error('[jahbadh-lab] release device failed', (e as Error).message)
    res.status(500).json({ success: false, error: 'Failed to release the device' })
  }
})

// Super admin: the per-school device limit and the registered devices.
function notMigrated(res: Response) {
  return res.status(503).json({ success: false, code: 'not_migrated', error: 'Run backend/migrations/jahbadh_lab_devices.sql first.' })
}
function uuidParam(v: unknown): string | null {
  return typeof v === 'string' && UUID_RE.test(v) ? v : null
}

router.get('/device-limit', requireSuperAdmin, async (req, res) => {
  const schoolId = uuidParam(req.query.school_id)
  if (!schoolId) return res.status(400).json({ success: false, error: 'school_id is required' })
  try {
    res.json({ success: true, data: { school_id: schoolId, limit: await getLabDeviceLimit(schoolId) } })
  } catch (e) {
    if (isLabDevicesMissing(e)) return notMigrated(res)
    console.error('[jahbadh-lab] device-limit read failed', (e as Error).message)
    res.status(500).json({ success: false, error: 'Failed to read the device limit' })
  }
})

router.put('/device-limit', requireSuperAdmin, async (req, res) => {
  const schoolId = uuidParam(req.body?.school_id)
  if (!schoolId) return res.status(400).json({ success: false, error: 'school_id is required' })
  const limit = req.body?.limit
  if (limit !== null && !(typeof limit === 'number' && Number.isInteger(limit) && limit >= 1 && limit <= MAX_DEVICE_LIMIT)) {
    return res.status(400).json({ success: false, error: `limit must be a whole number from 1 to ${MAX_DEVICE_LIMIT}, or null for unlimited` })
  }
  try {
    const { data: school } = await supabase.from('schools').select('id').eq('id', schoolId).maybeSingle()
    if (!school) return res.status(404).json({ success: false, error: 'School not found' })
    await setLabDeviceLimit(schoolId, limit)
    res.json({ success: true, data: { school_id: schoolId, limit } })
  } catch (e) {
    if (isLabDevicesMissing(e)) return notMigrated(res)
    console.error('[jahbadh-lab] device-limit write failed', (e as Error).message)
    res.status(500).json({ success: false, error: 'Failed to save the device limit' })
  }
})

router.get('/devices', requireSuperAdmin, async (req, res) => {
  const schoolId = uuidParam(req.query.school_id)
  if (!schoolId) return res.status(400).json({ success: false, error: 'school_id is required' })
  try {
    const rows = await listSchoolLabDevices(schoolId)
    res.json({
      success: true,
      data: rows.map((r) => ({
        id: r.id, profile_id: r.profile_id, user_name: r.user_name, role: r.role,
        label: r.label, platform: r.platform, first_seen_at: r.first_seen_at, last_seen_at: r.last_seen_at,
      })),
    })
  } catch (e) {
    if (isLabDevicesMissing(e)) return notMigrated(res)
    console.error('[jahbadh-lab] devices list failed', (e as Error).message)
    res.status(500).json({ success: false, error: 'Failed to list devices' })
  }
})

// Written before ':id' so "user" is never read as a device id.
router.delete('/devices/user/:profileId', requireSuperAdmin, async (req, res) => {
  const schoolId = uuidParam(req.query.school_id)
  const profileId = uuidParam(req.params.profileId)
  if (!schoolId || !profileId) return res.status(400).json({ success: false, error: 'school_id and a valid user id are required' })
  try {
    res.json({ success: true, data: { deleted: await resetUserLabDevices(schoolId, profileId) } })
  } catch (e) {
    if (isLabDevicesMissing(e)) return notMigrated(res)
    console.error('[jahbadh-lab] devices reset failed', (e as Error).message)
    res.status(500).json({ success: false, error: 'Failed to reset the devices' })
  }
})

router.delete('/devices/:id', requireSuperAdmin, async (req, res) => {
  try {
    if (!(await removeLabDevice(req.params.id))) return res.status(404).json({ success: false, error: 'Device not found' })
    res.json({ success: true })
  } catch (e) {
    if (isLabDevicesMissing(e)) return notMigrated(res)
    console.error('[jahbadh-lab] device delete failed', (e as Error).message)
    res.status(500).json({ success: false, error: 'Failed to remove the device' })
  }
})

export default router
