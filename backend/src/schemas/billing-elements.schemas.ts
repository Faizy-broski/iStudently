import { z } from 'zod'
import { optBool, optInt, optIsoDate, optMoney, optStr, optUuid, positiveMoney, reqStr, uuid } from './common.schemas'

export const createBillingCategorySchema = z.object({ title: reqStr(200), sort_order: optInt(0, 100000) })
export const updateBillingCategorySchema = z.object({ title: reqStr(200).optional(), sort_order: optInt(0, 100000), is_active: optBool })

const elementFields = {
  category_id: uuid,
  title: reqStr(200),
  amount: optMoney,
  grade_level_id: optUuid,
  course_period_section_id: optUuid,
  course_period_subject_id: optUuid,
  comment: optStr(1000),
  sort_order: optInt(0, 100000),
}
export const createBillingElementSchema = z.object(elementFields)
export const updateBillingElementSchema = z.object({
  ...elementFields,
  category_id: optUuid,
  title: reqStr(200).optional(),
  is_active: optBool,
})

export const assignStudentElementSchema = z.object({
  student_id: uuid,
  billing_element_id: optUuid,
  element_title: reqStr(200),
  amount: optMoney,
  due_date: optIsoDate,
  comment: optStr(1000),
})

export const massAssignStudentElementSchema = z.object({
  student_ids: z.array(uuid).min(1, 'is required').max(5000),
  billing_element_id: optUuid,
  element_title: reqStr(200),
  amount: optMoney,
  due_date: optIsoDate,
  comment: optStr(1000),
})

export const updateStudentElementSchema = z.object({
  billing_element_id: optUuid,
  element_title: reqStr(200).optional(),
  amount: optMoney,
  due_date: optIsoDate,
  comment: optStr(1000),
  status: z.enum(['pending', 'partial', 'paid', 'overdue', 'waived']).optional(),
})

export const recordBillingTransactionSchema = z.object({
  student_billing_element_id: uuid,
  student_id: uuid,
  amount: positiveMoney,
  transaction_date: optIsoDate,
  payment_method: optStr(50),
  comment: optStr(1000),
})

