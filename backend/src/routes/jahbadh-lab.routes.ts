import { Router, Request, Response } from 'express'
import { authenticate } from '../middlewares/auth.middleware'
import { isLabFile, labAllowedForRole, signLabLink } from '../services/jahbadh-lab.service'

const router = Router()
router.use(authenticate)

function guard(req: Request, res: Response): boolean {
  const role = (req as any).profile?.role as string | undefined
  if (!labAllowedForRole(role)) {
    res.status(403).json({ success: false, error: 'Jahbadh Lab is in testing and not available for your account yet', code: 'LAB_BETA' })
    return false
  }
  return true
}

router.get('/access', (req, res) => {
  if (!guard(req, res)) return
  res.json({ success: true, data: { allowed: true } })
})

// A short-lived signed address for the catalog or one experiment.
router.get('/link', (req, res) => {
  if (!guard(req, res)) return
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

export default router
