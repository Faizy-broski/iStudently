import { Router } from 'express'
import { salaryController } from '../controllers/salary.controller'
import { cronService } from '../services/cron.service'
import { authenticate, type AuthRequest } from '../middlewares/auth.middleware'
import { requireAdmin } from '../middlewares/role.middleware'
import { requireRowInSchoolFamily } from '../middlewares/row-school-scope.middleware'
import { validateBody } from '../middlewares/validate.middleware'
import {
  updatePayrollSettingsSchema, createSalaryStructureSchema, recordStaffAttendanceSchema, requestAdvanceSchema, processAdvanceSchema,
  generateSalarySchema, generateBulkSalariesSchema, automationTriggerSchema, salaryActionSchema, markSalaryPaidSchema,
  createPolicyGroupSchema, updatePolicyGroupSchema, assignPolicyTeachersSchema,
} from '../schemas/salary.schemas'

const router = Router()

// Apply authentication to all routes
router.use(authenticate)
// This entire module is payroll administration — no self-service routes live here
// (teacher self-service salary/payment views are under /api/accounting/staff/*)
router.use(requireAdmin)

// Policy groups by id must belong to the caller's school family (reads and removals used the id alone).
const policyRow = requireRowInSchoolFamily('salary_policy_groups', 'id')
const staffRow = requireRowInSchoolFamily('staff', 'staffId')

// Payroll Settings
router.get('/settings', (req, res) => salaryController.getPayrollSettings(req, res))
router.put('/settings', validateBody(updatePayrollSettingsSchema), (req, res) => salaryController.updatePayrollSettings(req, res))

// Salary Structures
router.get('/structures', (req, res) => salaryController.getSalaryStructures(req, res))
router.get('/structures/:staffId', (req, res) => salaryController.getSalaryStructureByStaff(req, res))
router.post('/structures', validateBody(createSalaryStructureSchema), (req, res) => salaryController.createSalaryStructure(req, res))

// Staff Attendance
router.post('/attendance', validateBody(recordStaffAttendanceSchema), (req, res) => salaryController.recordAttendance(req, res))
router.get('/attendance/:staffId', (req, res) => salaryController.getMonthlyAttendance(req, res))

// Salary Advances
router.post('/advances', validateBody(requestAdvanceSchema), (req, res) => salaryController.requestAdvance(req, res))
router.get('/advances/pending', (req, res) => salaryController.getPendingAdvances(req, res))
router.put('/advances/:id', validateBody(processAdvanceSchema), (req, res) => salaryController.processAdvance(req, res))

// Salary Generation
router.post('/generate', validateBody(generateSalarySchema), (req, res) => salaryController.generateSalary(req, res))
router.post('/generate-bulk', validateBody(generateBulkSalariesSchema), (req, res) => salaryController.generateBulkSalaries(req, res))

// Automated Monthly Generation - Manual Trigger (for testing or retry)
router.post('/automation/trigger', validateBody(automationTriggerSchema), async (req, res) => {
    try {
        // Without a school_id the job runs for EVERY school, so only a super admin may omit it;
        // a school admin always runs it for their own school (a given school_id is checked by
        // authenticate's campus/school-family guard).
        const profile = (req as AuthRequest).profile
        const schoolId = (req.body?.school_id as string | undefined) || (profile?.role === 'super_admin' ? undefined : profile?.school_id)
        if (!schoolId && profile?.role !== 'super_admin') {
            return res.status(400).json({ success: false, error: 'school_id is required' })
        }
        const result = await cronService.manualTriggerMonthlySalary(schoolId)
        res.json({ success: true, data: result })
    } catch (error: any) {
        res.status(500).json({ success: false, error: error.message })
    }
})

// Salary Records
router.get('/payslip/by-period', (req, res) => salaryController.getPaySlipByPeriod(req, res))
router.get('/records', (req, res) => salaryController.getSalaryRecords(req, res))
router.get('/records/:id/payslip', (req, res) => salaryController.getPaySlip(req, res))
router.put('/records/:id/approve', validateBody(salaryActionSchema), (req, res) => salaryController.approveSalary(req, res))
router.put('/records/:id/paid', validateBody(markSalaryPaidSchema), (req, res) => salaryController.markSalaryPaid(req, res))

// Dashboard
router.get('/dashboard', (req, res) => salaryController.getDashboardStats(req, res))

// Salary Policy Groups
router.get('/policies', (req, res) => salaryController.getPolicyGroups(req, res))
router.post('/policies', validateBody(createPolicyGroupSchema), (req, res) => salaryController.createPolicyGroup(req, res))
router.get('/policies/teachers', (req, res) => salaryController.getTeachersWithPolicyInfo(req, res))
router.get('/policies/:id', policyRow, (req, res) => salaryController.getPolicyGroupWithTeachers(req, res))
router.put('/policies/:id', policyRow, validateBody(updatePolicyGroupSchema), (req, res) => salaryController.updatePolicyGroup(req, res))
router.delete('/policies/:id', policyRow, (req, res) => salaryController.deletePolicyGroup(req, res))
router.post('/policies/:id/assign', policyRow, validateBody(assignPolicyTeachersSchema), (req, res) => salaryController.assignTeachersToPolicy(req, res))
router.delete('/policies/:id/teachers/:staffId', policyRow, staffRow, (req, res) => salaryController.removeTeacherFromPolicy(req, res))

export default router
