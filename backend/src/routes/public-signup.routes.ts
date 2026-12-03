import { Router } from 'express'
import { createPublicRateLimit } from '../middlewares/rate-limit.middleware'
import * as publicSignupController from '../controllers/public-signup.controller'

const router = Router()

const infoLimit = createPublicRateLimit('RL_PUBLIC_SIGNUP_INFO', { max: 30 })
const submitLimit = createPublicRateLimit('RL_PUBLIC_SIGNUP_SUBMIT', { max: 10 })

// IMPORTANT: No authenticate middleware on any route in this file.
// These are fully public endpoints — anyone with the link token can access them.

// GET /api/public-signup/info/:token — returns school/role info for the signup form UI
router.get('/info/:token', infoLimit, publicSignupController.getSignupLinkInfo)

// POST /api/public-signup/submit — submit a signup request
router.post('/submit', submitLimit, publicSignupController.submitSignup)

export default router
