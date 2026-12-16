import { z } from 'zod'
import { optBool, optInt, optIsoDate, money, optMoney, optStr, optUuid, positiveMoney, reqStr, scopeIds, uuid, isoDate } from './common.schemas'

// /api/accounting body schemas (unknown keys stripped; the update routes used to spread the whole
// body into the service).

const categoryType = z.enum(['incomes', 'expenses', 'common'])
const fileRef = optStr(2048)
const academicYear = reqStr(64)

export const createAccountingCategorySchema = z.object({
  ...scopeIds,
  name: reqStr(150),
  category_type: categoryType,
  description: optStr(1000),
  display_order: optInt(0, 100000),
})
export const updateAccountingCategorySchema = z.object({
  ...scopeIds,
  name: reqStr(150).optional(),
  category_type: categoryType.optional(),
  description: optStr(1000),
  display_order: optInt(0, 100000),
  is_active: optBool,
})

export const createIncomeSchema = z.object({
  ...scopeIds,
  academic_year: academicYear,
  title: reqStr(250),
  category_id: optUuid,
  amount: money,
  income_date: isoDate,
  comments: optStr(2000),
  file_attached: fileRef,
  payment_method: optStr(50),
})
export const updateIncomeSchema = z.object({
  ...scopeIds,
  title: reqStr(250).optional(),
  category_id: optUuid,
  amount: optMoney,
  income_date: optIsoDate,
  comments: optStr(2000),
  file_attached: fileRef,
  payment_method: optStr(50),
})

export const createExpenseSchema = z.object({
  ...scopeIds,
  academic_year: academicYear,
  title: reqStr(250),
  category_id: optUuid,
  amount: money,
  payment_date: isoDate,
  comments: optStr(2000),
  file_attached: fileRef,
  receipt_number: optStr(64),
  payment_method: optStr(50),
})
export const updateExpenseSchema = z.object({
  ...scopeIds,
  title: reqStr(250).optional(),
  category_id: optUuid,
  amount: optMoney,
  payment_date: optIsoDate,
  comments: optStr(2000),
  file_attached: fileRef,
  receipt_number: optStr(64),
  payment_method: optStr(50),
})

export const createStaffPaymentSchema = createExpenseSchema.extend({ staff_id: uuid })
export const updateStaffPaymentSchema = updateExpenseSchema

export const updateTeacherRatesSchema = z.object({
  ...scopeIds,
  rates: z.array(z.object({ timetable_entry_id: uuid, hourly_rate: money })).max(2000),
})

const payeeFields = {
  ...scopeIds,
  // A real address or empty ("not-an-email" was accepted, issue 32).
  email: z.union([z.literal(''), z.null(), z.string().trim().max(200).email()]).optional(),
  phone: optStr(50),
  address: optStr(500),
  bank: optStr(150),
  account_number: optStr(100),
  swift_iban: optStr(100),
  bsb_bic: optStr(100),
  rollover: optBool,
}
export const createPayeeSchema = z.object({ ...payeeFields, name: reqStr(200) })
export const updatePayeeSchema = z.object({ ...payeeFields, name: reqStr(200).optional(), is_active: optBool })

export const createPayeePaymentSchema = z.object({
  ...scopeIds,
  academic_year_id: optUuid,
  amount: positiveMoney,
  payment_date: isoDate,
  description: optStr(1000),
  reference_number: optStr(100),
  file_attached: fileRef,
  payment_method: optStr(50),
})

export const staffAdvanceSchema = z.object({ amount: positiveMoney, reason: optStr(1000) })

