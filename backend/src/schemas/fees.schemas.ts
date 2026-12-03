import { z } from 'zod'
import { int, isoDate, money, optBool, optInt, optIsoDate, optMoney, optPositiveMoney, optStr, optUrl, optUuid, positiveMoney, reqStr, scopeIds, str, uuid } from './common.schemas'

// /api/fees body schemas. Unknown keys are stripped, which also stops the services that spread the
// body into an insert/update from writing columns the client was never meant to set.

const periodType = z.enum(['monthly', 'termly', 'quarterly', 'semester', 'annual', 'one_time'])
const anyIdList = z.union([uuid, z.array(uuid).max(500)]).optional()

export const updateFeeSettingsSchema = z.object({
  ...scopeIds,
  enable_late_fees: optBool,
  late_fee_type: z.enum(['percentage', 'fixed']).optional(),
  late_fee_value: optMoney,
  grace_days: optInt(0, 3650),
  enable_sibling_discounts: optBool,
  discount_forfeiture_enabled: optBool,
  admin_can_restore_discounts: optBool,
  allow_partial_payments: optBool,
  min_partial_payment_percent: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().finite().min(0).max(100).optional()),
})

export const createFeeCategorySchema = z.object({
  ...scopeIds,
  name: reqStr(100),
  code: reqStr(30),
  description: optStr(500),
  is_mandatory: optBool,
  is_discountable: optBool,
  display_order: optInt(0, 100000),
})

export const updateFeeCategorySchema = z.object({
  ...scopeIds,
  name: reqStr(100).optional(),
  code: reqStr(30).optional(),
  description: optStr(500),
  is_mandatory: optBool,
  is_discountable: optBool,
  display_order: optInt(0, 100000),
  is_active: optBool,
})

export const siblingDiscountTiersSchema = z.object({
  ...scopeIds,
  tiers: z
    .array(
      z.object({
        id: z.string().max(64).nullish(),
        sibling_count: int(1, 50),
        discount_type: z.enum(['percentage', 'fixed']),
        discount_value: money,
        applies_to_categories: z.array(z.string().max(64)).max(200).nullish(),
      }).refine((t) => t.discount_type !== 'percentage' || t.discount_value <= 100, { message: 'a percentage discount cannot exceed 100', path: ['discount_value'] }),
    )
    .max(50),
})

const structureFields = {
  ...scopeIds,
  academic_year: reqStr(20),
  grade_level_id: optUuid,
  fee_category_id: uuid,
  period_type: periodType,
  period_name: optStr(50),
  period_number: z.union([z.null(), int(0, 100)]).optional(),
  amount: money,
  due_date: isoDate,
}
export const createFeeStructureSchema = z.object({ ...structureFields, grade_level_id: uuid, amount: positiveMoney })
export const updateFeeStructureSchema = z.object({
  ...structureFields,
  academic_year: reqStr(20).optional(),
  fee_category_id: optUuid,
  period_type: periodType.optional(),
  amount: optMoney,
  due_date: optIsoDate,
  is_active: optBool,
})

const feeAdjustmentType = z.enum(['late_fee_removed', 'late_fee_reduced', 'custom_discount', 'fee_waived', 'discount_restored'])
export const adjustFeeSchema = z.object({
  type: feeAdjustmentType,
  newLateFee: optMoney,
  customDiscount: optMoney,
  reason: reqStr(500),
})

export const recordPaymentSchema = z.object({
  ...scopeIds,
  student_fee_id: uuid,
  amount: positiveMoney,
  payment_method: optStr(50),
  payment_reference: optStr(100),
  received_by: optStr(64),
  notes: optStr(1000),
})

export const recordDirectPaymentSchema = z.object({
  ...scopeIds,
  student_id: uuid,
  amount: positiveMoney,
  payment_date: optIsoDate,
  comment: optStr(1000),
  is_lunch_payment: optBool,
  file_url: optUrl,
  receipt_number: optStr(64),
  payment_method: optStr(50),
  manual_receipt_number: optStr(64),
})

export const refundPaymentSchema = z.object({
  ...scopeIds,
  amount: optPositiveMoney,
  comment: optStr(1000),
  payment_date: optIsoDate,
})

export const updatePaymentSchema = z.object({
  ...scopeIds,
  amount: optPositiveMoney,
  payment_date: optIsoDate,
  comment: optStr(1000),
  is_lunch_payment: optBool,
  file_url: optUrl,
  receipt_number: optStr(64),
  payment_method: optStr(50),
  manual_receipt_number: optStr(64),
})

export const generateFeeSchema = z.object({
  ...scopeIds,
  student_id: uuid,
  academic_year: reqStr(20),
  fee_structure_id: uuid,
})

export const generateFeeForStudentSchema = z.object({
  ...scopeIds,
  student_id: uuid,
  grade_id: uuid,
  service_ids: z.array(z.string().max(64)).max(200).nullish(),
  category_ids: z.array(uuid).max(200).nullish(),
  academic_year: reqStr(20),
  fee_month: z.string().max(20).nullish(),
  due_date: optIsoDate,
  period_type: periodType.optional(),
  period_number: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().int().min(0).max(100).optional()),
})

export const generateMonthlyFeesSchema = z.object({
  ...scopeIds,
  month: optInt(1, 12),
  year: optInt(1990, 2200),
  academic_year: str(20).optional(),
  grade_level_id: anyIdList,
  section_id: anyIdList,
  category_ids: z.array(uuid).max(200).nullish(),
  period_type: periodType.optional(),
  period_number: optInt(0, 100),
  student_status: str(20).optional(),
  gender: str(20).optional(),
  has_siblings: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
})

export const schoolOnlySchema = z.object({ ...scopeIds })
export const restoreDiscountSchema = z.object({ ...scopeIds, admin_id: optStr(64) })
export const waiveFeeSchema = z.object({ ...scopeIds, notes: optStr(1000) })

export const createFeeOverrideSchema = z.object({
  ...scopeIds,
  student_id: uuid,
  fee_category_id: uuid,
  academic_year: reqStr(20),
  override_amount: money,
  reason: optStr(500),
})
export const updateFeeOverrideSchema = z.object({
  ...scopeIds,
  override_amount: optMoney,
  reason: optStr(500),
  is_active: optBool,
})
