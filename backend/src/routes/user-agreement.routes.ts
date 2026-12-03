import { Router, Response } from 'express'
import { authenticate, AuthRequest } from '../middlewares/auth.middleware'
import { requireRole } from '../middlewares/role.middleware'
import { createPublicRateLimit } from '../middlewares/rate-limit.middleware'
import { userAgreementService, AGREEMENT_ROLES, AgreementRole, type AgreementItem, type AgreementReportRow } from '../services/user-agreement.service'

const router = Router()

// ──────────────────────────────────────────────────────────────────────────────
// PUBLIC — no auth required
// ──────────────────────────────────────────────────────────────────────────────

// Per-IP caps (env RL_REACCEPT_REQUEST_* / RL_REACCEPT_CONFIRM_*)
const reacceptRequestLimit = createPublicRateLimit('RL_REACCEPT_REQUEST', { max: 5 })
const reacceptConfirmLimit = createPublicRateLimit('RL_REACCEPT_CONFIRM', { max: 10 })

/**
 * POST /api/user-agreements/request-reaccept
 * Public step 1: emails a signed, 1-hour, single-purpose link to the address on file when the
 * account was deactivated by an agreement rejection. Changes nothing and always answers the
 * same generic 200 (no account enumeration).
 */
router.post('/request-reaccept', reacceptRequestLimit, async (req, res: Response) => {
  const { email } = req.body ?? {}
  if (!email || typeof email !== 'string') {
    res.status(400).json({ success: false, error: 'Email is required' })
    return
  }
  try {
    await userAgreementService.requestReaccept(email)
  } catch (error: any) {
    console.error('Request re-accept error:', error)
  }
  res.json({
    success: true,
    message: 'If that account was deactivated because of a rejected agreement, we have sent a link to its email address to restore access.',
  })
})

/**
 * POST /api/user-agreements/confirm-reaccept  { token }
 * Public step 2: the emailed token proves ownership; reactivates the account and resets agreement_status.
 */
router.post('/confirm-reaccept', reacceptConfirmLimit, async (req, res: Response) => {
  try {
    const ok = await userAgreementService.confirmReaccept(req.body?.token)
    if (!ok) {
      res.status(400).json({ success: false, error: 'This link is invalid or has expired. Please request a new one.' })
      return
    }
    res.json({ success: true, message: 'Your account has been reactivated. Please log in to review and accept the agreement.' })
  } catch (error: any) {
    console.error('Confirm re-accept error:', error)
    res.status(500).json({ success: false, error: 'Something went wrong. Please try again.' })
  }
})

// ──────────────────────────────────────────────────────────────────────────────
// AUTHENTICATED — all routes below require auth
// ──────────────────────────────────────────────────────────────────────────────

router.use(authenticate)

// ── Admin routes ──────────────────────────────────────────────────────────────

/**
 * GET /api/user-agreements/config
 * Admin: fetch all role agreement configs for this school/campus.
 */
router.get('/config', requireRole('admin', 'super_admin'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.profile?.school_id
    if (!schoolId) {
      res.status(403).json({ success: false, error: 'No school associated' })
      return
    }

    const campusId = (req.query.campus_id as string) || null
    const config = await userAgreementService.getConfig(schoolId, campusId)
    res.json({ success: true, data: config })
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message })
  }
})

/**
 * PUT /api/user-agreements/config
 * Admin: save role agreement configs for this school/campus.
 */
router.put('/config', requireRole('admin', 'super_admin'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.profile?.school_id
    if (!schoolId) {
      res.status(403).json({ success: false, error: 'No school associated' })
      return
    }

    const campusId = (req.query.campus_id as string) || req.body.campus_id || null
    const { configs } = req.body

    if (!configs || typeof configs !== 'object') {
      res.status(400).json({ success: false, error: 'configs object is required' })
      return
    }

    await userAgreementService.updateConfig(schoolId, campusId, configs)
    res.json({ success: true, message: 'Agreement configurations saved' })
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message })
  }
})

/**
 * POST /api/user-agreements/reset/:role
 * Admin: reset all acceptances for a role — forces everyone to re-accept on next login.
 */
router.post('/reset/:role', requireRole('admin', 'super_admin'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.profile?.school_id
    if (!schoolId) {
      res.status(403).json({ success: false, error: 'No school associated' })
      return
    }

    const role = req.params.role as AgreementRole
    if (!AGREEMENT_ROLES.includes(role)) {
      res.status(400).json({ success: false, error: 'Invalid role' })
      return
    }

    const result = await userAgreementService.resetAcceptances(schoolId, role)
    res.json({ success: true, message: `Reset ${result.count} acceptance(s) for role: ${role}` })
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message })
  }
})

/**
 * GET /api/user-agreements/report/:role
 * Admin: list all users for a role with their agreement acceptance status.
 * Query param: campus_id (optional)
 */
router.get('/report/:role', requireRole('admin', 'super_admin'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.profile?.school_id
    if (!schoolId) {
      res.status(403).json({ success: false, error: 'No school associated' })
      return
    }

    const role = req.params.role as AgreementRole
    if (!AGREEMENT_ROLES.includes(role)) {
      res.status(400).json({ success: false, error: 'Invalid role' })
      return
    }

    const campusId = (req.query.campus_id as string) || null
    const rows: AgreementReportRow[] = await userAgreementService.getAgreementReport(schoolId, role, campusId)
    res.json({ success: true, data: rows })
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message })
  }
})

// ── User routes ───────────────────────────────────────────────────────────────

/**
 * GET /api/user-agreements/my-agreement
 * Authenticated user: fetch the agreement content for their role (read-only view).
 * Returns null when no agreement is configured or disabled for this role.
 */
router.get('/my-agreement', async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile
    if (!profile) {
      res.status(401).json({ success: false, error: 'Not authenticated' })
      return
    }

    const configs = await userAgreementService.getConfig(profile.school_id, profile.campus_id ?? null)
    const cfg = configs[profile.role as AgreementRole]

    const activeAgreements = (cfg?.agreements ?? []).filter((a: AgreementItem) => a.enabled)
    if (!cfg || !cfg.enabled || !activeAgreements.length) {
      res.json({ success: true, data: null })
      return
    }

    res.json({ success: true, data: { agreements: activeAgreements } })
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message })
  }
})

/**
 * GET /api/user-agreements/check
 * Authenticated user: check if they must accept an agreement or are blocked.
 * For parents: also returns list of linked students the acceptance covers.
 * For students: also checks if they are blocked by parent non-acceptance.
 */
router.get('/check', async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile
    if (!profile) {
      res.status(401).json({ success: false, error: 'Not authenticated' })
      return
    }

    const result = await userAgreementService.checkUser(
      profile.id,
      profile.school_id,
      profile.role,
      profile.campus_id ?? null
    )

    res.json({ success: true, data: result })
  } catch (error: any) {
    console.error('Agreement check error:', error)
    res.status(500).json({ success: false, error: error.message })
  }
})

/**
 * POST /api/user-agreements/accept
 * Authenticated user accepts the agreement.
 * Captures ISO timestamp, user IP address, User-Agent, and contract_version for legal audit trail.
 */
router.post('/accept', async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile
    if (!profile) {
      res.status(401).json({ success: false, error: 'Not authenticated' })
      return
    }

    const ipAddress = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || req.socket.remoteAddress || 'unknown'
    const userAgent = (req.headers['user-agent'] as string) || 'unknown'
    const contractVersion = req.body?.contract_version || 'v1.0'

    await userAgreementService.acceptAgreement(
      profile.id,
      profile.school_id,
      profile.role,
      profile.campus_id ?? null,
      {
        ip_address: ipAddress,
        user_agent: userAgent,
        contract_version: contractVersion
      }
    )

    res.json({ success: true, message: 'Agreement accepted' })
  } catch (error: any) {
    console.error('Agreement accept error:', error)
    res.status(500).json({ success: false, error: error.message })
  }
})

/**
 * POST /api/user-agreements/reject
 * Authenticated user rejects the agreement.
 * Sets is_active = false and agreement_status = 'rejected', and stores audit trail.
 */
router.post('/reject', async (req: AuthRequest, res: Response) => {
  try {
    const profileId = req.profile?.id
    if (!profileId) {
      res.status(401).json({ success: false, error: 'Not authenticated' })
      return
    }

    const ipAddress = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || req.socket.remoteAddress || 'unknown'
    const userAgent = (req.headers['user-agent'] as string) || 'unknown'
    const contractVersion = req.body?.contract_version || 'v1.0'

    await userAgreementService.rejectAgreement(
      profileId,
      req.profile?.school_id,
      req.profile?.role,
      {
        ip_address: ipAddress,
        user_agent: userAgent,
        contract_version: contractVersion
      }
    )
    res.json({ success: true, message: 'Agreement rejected. Your account has been deactivated.' })
  } catch (error: any) {
    console.error('Agreement reject error:', error)
    res.status(500).json({ success: false, error: error.message })
  }
})

export default router
