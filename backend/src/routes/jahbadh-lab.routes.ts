import { Router, Request, Response } from 'express'
import { supabase } from '../config/supabase'
import { authenticate } from '../middlewares/auth.middleware'
import { requireSuperAdmin } from '../middlewares/role.middleware'
import {
  canOpenLab, isLabColumnMissing, isLabEnabledForSchool, isLabFile, setLabEnabledForSchool, signLabLink,
} from '../services/jahbadh-lab.service'

const router = Router()
router.use(authenticate)

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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

// A short-lived signed address for the catalog or one experiment.
router.get('/link', async (req, res) => {
  if (!(await guard(req, res))) return
  const file = req.query.file
  if (!isLabFile(file)) return res.status(400).json({ success: false, error: 'Invalid file' })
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

export default router
