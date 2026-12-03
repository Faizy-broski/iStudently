import { z } from 'zod'
import { MAX_MONEY, int, optBool, optInt, optIsoDate, optMoney, optStr, positiveMoney, reqStr, scopeIds, str, uuid } from './common.schemas'

// /api/salary body schemas. school_id stays optional here: the controllers answer a missing one
// with their own message, and authenticate's campus guard checks the ones that are sent.

const percent = z.preprocess((v) => (v === '' || v === null ? undefined : typeof v === 'string' ? Number(v) : v), z.number().finite().min(0).max(100).optional())
const timeOfDay = z.string().max(32).nullish()
const monthNum = int(1, 12)
const yearNum = int(1990, 2200)

/** `{ "Housing": 100 }` style amounts: bounded keys and values. */
const amountMap = z.record(z.string().max(100), z.preprocess((v) => (typeof v === 'string' ? Number(v) : v), z.number().finite().min(0).max(MAX_MONEY))).refine((m) => Object.keys(m).length <= 100, 'too many entries')

const policyFields = {
  grace_late_count: optInt(0, 1000),
  late_threshold_minutes: optInt(0, 1440),
  deduction_type: z.enum(['percentage', 'fixed', 'per_minute']).optional(),
  deduction_value: optMoney,
  absence_deduction_percent: percent,
  attendance_bonus_enabled: optBool,
  attendance_bonus_amount: optMoney,
  max_advance_percent: percent,
  expected_check_in: timeOfDay,
  working_days_per_month: optInt(1, 31),
  monthly_bonus_enabled: optBool,
  monthly_bonus_amount: optMoney,
  monthly_bonus_reason: optStr(500),
  monthly_deduction_enabled: optBool,
  monthly_deduction_amount: optMoney,
  monthly_deduction_reason: optStr(500),
}

export const updatePayrollSettingsSchema = z.object({ ...scopeIds, ...policyFields })

export const createPolicyGroupSchema = z.object({ ...scopeIds, name: reqStr(150), description: optStr(1000), ...policyFields })
export const updatePolicyGroupSchema = z.object({ ...scopeIds, name: reqStr(150).optional(), description: optStr(1000), ...policyFields })
export const assignPolicyTeachersSchema = z.object({ ...scopeIds, staff_ids: z.array(uuid).max(5000) })

export const createSalaryStructureSchema = z.object({
  ...scopeIds,
  staff_id: uuid,
  base_salary: positiveMoney,
  allowances: amountMap.nullish(),
  fixed_deductions: amountMap.nullish(),
  effective_from: optIsoDate,
})

export const recordStaffAttendanceSchema = z.object({
  ...scopeIds,
  staff_id: uuid,
  attendance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'must be an ISO date (YYYY-MM-DD)'),
  check_in_time: timeOfDay,
  check_out_time: timeOfDay,
  expected_time: timeOfDay,
  status: str(20).nullish(),
  notes: optStr(1000),
})

export const requestAdvanceSchema = z.object({ ...scopeIds, staff_id: uuid, amount: positiveMoney, reason: optStr(1000) })

export const processAdvanceSchema = z.object({
  ...scopeIds,
  action: z.enum(['approve', 'reject']),
  recovery_month: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().int().min(1).max(12).optional()),
  recovery_year: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().int().min(1990).max(2200).optional()),
})

export const generateSalarySchema = z.object({ ...scopeIds, staff_id: uuid, month: monthNum, year: yearNum })
export const generateBulkSalariesSchema = z.object({ ...scopeIds, month: monthNum, year: yearNum })
export const salaryActionSchema = z.object({ ...scopeIds })
export const markSalaryPaidSchema = z.object({ ...scopeIds, payment_method: optStr(50), payment_reference: optStr(100) })
export const automationTriggerSchema = z.object({ ...scopeIds, month: optInt(1, 12), year: optInt(1990, 2200) })


