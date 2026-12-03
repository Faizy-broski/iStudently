import { Router } from 'express'
import { trainingController } from '../controllers/training.controller'
import { authenticate } from '../middlewares/auth.middleware'
import { requireRole } from '../middlewares/role.middleware'
import { createPublicRateLimit } from '../middlewares/rate-limit.middleware'
import type { AuthRequest } from '../middlewares/auth.middleware'

// ─── Admin Router (requires authentication) ────────────────────────────────

const router = Router()
router.use(authenticate)

// Sessions
router.get('/sessions', requireRole('admin'), (req, res) =>
  trainingController.listSessions(req as AuthRequest, res)
)
router.post('/sessions', requireRole('admin'), (req, res) =>
  trainingController.createSession(req as AuthRequest, res)
)
router.get('/sessions/:id', requireRole('admin'), (req, res) =>
  trainingController.getSession(req as AuthRequest, res)
)
router.put('/sessions/:id', requireRole('admin'), (req, res) =>
  trainingController.updateSession(req as AuthRequest, res)
)
router.delete('/sessions/:id', requireRole('admin'), (req, res) =>
  trainingController.deleteSession(req as AuthRequest, res)
)
router.get('/sessions/:id/registrations', requireRole('admin'), (req, res) =>
  trainingController.listRegistrations(req as AuthRequest, res)
)
router.get('/sessions/:id/export', requireRole('admin'), (req, res) =>
  trainingController.exportCSV(req as AuthRequest, res)
)

// Registrations
router.put('/registrations/:id/attendance', requireRole('admin'), (req, res) =>
  trainingController.toggleAttendance(req as AuthRequest, res)
)
router.put('/registrations/:id/payment', requireRole('admin'), (req, res) =>
  trainingController.updatePaymentStatus(req as AuthRequest, res)
)
router.put('/registrations/:id/cancel', requireRole('admin'), (req, res) =>
  trainingController.cancelRegistration(req as AuthRequest, res)
)
router.put('/registrations/:id/promote', requireRole('admin'), (req, res) =>
  trainingController.promoteWaitlistRecord(req as AuthRequest, res)
)
router.delete('/registrations/:id', requireRole('admin'), (req, res) =>
  trainingController.hardDeleteRegistration(req as AuthRequest, res)
)
router.put('/registrations/:id/score', requireRole('admin'), (req, res) =>
  trainingController.setFinalScore(req as AuthRequest, res)
)

// Certificates
router.post('/registrations/:id/certificate/issue', requireRole('admin'), (req, res) =>
  trainingController.issueCertificate(req as AuthRequest, res)
)
router.get('/registrations/:id/certificates', requireRole('admin'), (req, res) =>
  trainingController.listCertificates(req as AuthRequest, res)
)
router.post('/sessions/:id/certificates/issue-bulk', requireRole('admin'), (req, res) =>
  trainingController.bulkIssueCertificates(req as AuthRequest, res)
)

export default router

// ─── Public Router (no authentication) ────────────────────────────────────

const publicRouter = Router()

const trainingReadLimit = createPublicRateLimit('RL_TRAINING_PUBLIC_READ', { max: 30 })
const trainingLookupLimit = createPublicRateLimit('RL_TRAINING_PUBLIC_LOOKUP', { max: 10 })
const trainingRegisterLimit = createPublicRateLimit('RL_TRAINING_PUBLIC_REGISTER', { max: 10 })

publicRouter.get('/:token', trainingReadLimit, (req, res) =>
  trainingController.getPublicSession(req as AuthRequest, res)
)
publicRouter.get('/:token/student-lookup', trainingLookupLimit, (req, res) =>
  trainingController.lookupStudent(req as AuthRequest, res)
)
publicRouter.post('/:token/register', trainingRegisterLimit, (req, res) =>
  trainingController.register(req as AuthRequest, res)
)
publicRouter.get('/verify/:code', trainingReadLimit, (req, res) =>
  trainingController.verifyCertificate(req as AuthRequest, res)
)

export { publicRouter as trainingPublicRouter }
