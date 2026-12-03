import { Router } from 'express'
import { feesController } from '../controllers/fees.controller'
import { authenticate } from '../middlewares/auth.middleware'
import { requireAdmin, requireStaffNoLibrarian } from '../middlewares/role.middleware'
import { requireBodyRowsInSchoolFamily } from '../middlewares/row-school-scope.middleware'
import { validateBody } from '../middlewares/validate.middleware'
import {
  updateFeeSettingsSchema, createFeeCategorySchema, updateFeeCategorySchema, siblingDiscountTiersSchema,
  createFeeStructureSchema, updateFeeStructureSchema, adjustFeeSchema, recordPaymentSchema, recordDirectPaymentSchema,
  refundPaymentSchema, updatePaymentSchema, generateFeeSchema, generateFeeForStudentSchema, restoreDiscountSchema,
  waiveFeeSchema, schoolOnlySchema, generateMonthlyFeesSchema, createFeeOverrideSchema, updateFeeOverrideSchema,
} from '../schemas/fees.schemas'

const router = Router()

// Ids sent in the body must belong to the caller's school family (the services trust them).
const bodyStudent = requireBodyRowsInSchoolFamily('students', 'student_id')
const bodyCategory = requireBodyRowsInSchoolFamily('fee_categories', 'fee_category_id')
const bodyGrades = (field: string) => requireBodyRowsInSchoolFamily('grade_levels', field)
const bodySections = requireBodyRowsInSchoolFamily('sections', 'section_id')

// All routes require authentication
router.use(authenticate)

// Fee Settings
router.get('/settings', requireStaffNoLibrarian, (req, res) => feesController.getFeeSettings(req, res))
router.put('/settings', requireAdmin, validateBody(updateFeeSettingsSchema), (req, res) => feesController.updateFeeSettings(req, res))

// Fee Categories
router.get('/categories', requireStaffNoLibrarian, (req, res) => feesController.getFeeCategories(req, res))
router.post('/categories', requireAdmin, validateBody(createFeeCategorySchema), (req, res) => feesController.createFeeCategory(req, res))
router.put('/categories/:id', requireAdmin, validateBody(updateFeeCategorySchema), (req, res) => feesController.updateFeeCategory(req, res))
router.delete('/categories/:id', requireAdmin, (req, res) => feesController.deleteFeeCategory(req, res))

// Sibling Discount Tiers
router.get('/sibling-discounts', requireStaffNoLibrarian, (req, res) => feesController.getSiblingDiscountTiers(req, res))
router.put('/sibling-discounts', requireAdmin, validateBody(siblingDiscountTiersSchema), (req, res) => feesController.updateSiblingDiscountTiers(req, res))

// Fee Structures CRUD
router.get('/structures', requireStaffNoLibrarian, (req, res) => feesController.getFeeStructures(req, res))
router.post('/structures', requireAdmin, validateBody(createFeeStructureSchema), (req, res) => feesController.createFeeStructure(req, res))
router.put('/structures/:id', requireAdmin, validateBody(updateFeeStructureSchema), (req, res) => feesController.updateFeeStructure(req, res))
router.delete('/structures/:id', requireAdmin, (req, res) => feesController.deleteFeeStructure(req, res))

// Student Fees
router.get('/students', requireStaffNoLibrarian, (req, res) => feesController.getStudentFees(req, res))
router.get('/students/:id', requireStaffNoLibrarian, (req, res) => feesController.getStudentFeeById(req, res))

// Student Fee History
router.get('/history/:studentId', requireStaffNoLibrarian, (req, res) => feesController.getStudentFeeHistory(req, res))

// Browse Fees by Grade
router.get('/by-grade', requireStaffNoLibrarian, (req, res) => feesController.getFeesByGrade(req, res))

// Fee Adjustments (Admin Overrides)
router.put('/:id/adjust', requireAdmin, validateBody(adjustFeeSchema), (req, res) => feesController.adjustFee(req, res))
router.get('/:id/adjustments', requireStaffNoLibrarian, (req, res) => feesController.getFeeAdjustments(req, res))

// Payments
router.post('/payments', requireStaffNoLibrarian, validateBody(recordPaymentSchema), (req, res) => feesController.recordPayment(req, res))

// Student Payments Module
router.get('/payments/students', requireStaffNoLibrarian, (req, res) => feesController.getStudentsForPayments(req, res))
router.get('/payments/all-with-students', requireStaffNoLibrarian, (req, res) => feesController.getAllPaymentsWithStudents(req, res))
router.get('/payments/student/:studentId', requireStaffNoLibrarian, (req, res) => feesController.getStudentPayments(req, res))
router.post('/payments/record', requireStaffNoLibrarian, validateBody(recordDirectPaymentSchema), bodyStudent, (req, res) => feesController.recordDirectPayment(req, res))
router.post('/payments/:paymentId/refund', requireAdmin, validateBody(refundPaymentSchema), (req, res) => feesController.refundPayment(req, res))
router.put('/payments/:paymentId', requireAdmin, validateBody(updatePaymentSchema), (req, res) => feesController.updatePayment(req, res))
router.delete('/payments/:paymentId', requireAdmin, (req, res) => feesController.deletePayment(req, res))

// Fee Generation
router.post('/generate', requireAdmin, validateBody(generateFeeSchema), (req, res) => feesController.generateFee(req, res))
router.post('/generate-for-student', requireAdmin, validateBody(generateFeeForStudentSchema), bodyStudent, bodyGrades('grade_id'), (req, res) => feesController.generateFeeForNewStudent(req, res))

// Admin Actions
router.post('/students/:id/restore-discount', requireAdmin, validateBody(restoreDiscountSchema), (req, res) => feesController.restoreDiscount(req, res))
router.post('/students/:id/waive', requireAdmin, validateBody(waiveFeeSchema), (req, res) => feesController.waiveFee(req, res))

// Dashboard
router.get('/dashboard', requireStaffNoLibrarian, (req, res) => feesController.getDashboardStats(req, res))

// Late Fee Automation
router.post('/apply-late-fees', requireAdmin, validateBody(schoolOnlySchema), (req, res) => feesController.applyLateFees(req, res))
// Called by external cron with no user session — gated by CRON_SECRET header check inside the controller
router.post('/cron/apply-late-fees', (req, res) => feesController.applyLateFeesGlobal(req, res))

// Monthly Fee Generation
router.post('/generate-monthly', requireAdmin, validateBody(generateMonthlyFeesSchema), bodyGrades('grade_level_id'), bodySections, (req, res) => feesController.generateMonthlyFees(req, res))
// Called by external cron with no user session — gated by CRON_SECRET header check inside the controller
router.post('/cron/generate-monthly', (req, res) => feesController.generateMonthlyFeesGlobal(req, res))

// Student Fee Overrides (Pre-Generation Custom Fees)
router.get('/overrides', requireAdmin, (req, res) => feesController.getAllSchoolFeeOverrides(req, res))
router.post('/overrides', requireAdmin, validateBody(createFeeOverrideSchema), bodyStudent, bodyCategory, (req, res) => feesController.createStudentFeeOverride(req, res))
router.get('/overrides/student/:studentId', requireAdmin, (req, res) => feesController.getStudentFeeOverrides(req, res))
router.put('/overrides/:id', requireAdmin, validateBody(updateFeeOverrideSchema), (req, res) => feesController.updateStudentFeeOverride(req, res))
router.delete('/overrides/:id', requireAdmin, (req, res) => feesController.deleteStudentFeeOverride(req, res))

// Student Self-Service
router.get('/my', (req, res) => feesController.getMyFees(req, res))

export default router
