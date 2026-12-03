import { validateBody } from '../middlewares/validate.middleware'
import { recordDirectPaymentSchema, adjustFeeSchema, createFeeStructureSchema, updateFeeCategorySchema, generateMonthlyFeesSchema } from './fees.schemas'
import { recordBillingTransactionSchema, assignStudentElementSchema } from './billing-elements.schemas'
import { createSalaryStructureSchema, requestAdvanceSchema, updatePolicyGroupSchema } from './salary.schemas'
import { createExpenseSchema, createStaffPaymentSchema, updateStaffPaymentSchema } from './accounting.schemas'
import { bulkGetCredentialsSchema } from './credentials.schemas'
import { importCommitSchema } from './school-data-import.schemas'

const UUID = '0b8f1c1e-5d3a-4e7b-9a52-1c2d3e4f5a6b'

function run(schema: any, body: any) {
  const req: any = { body }
  const res: any = { statusCode: 200, body: undefined as any, status(c: number) { this.statusCode = c; return this }, json(b: any) { this.body = b; return this } }
  let nexted = false
  validateBody(schema)(req, res, () => { nexted = true })
  return { req, res, nexted }
}

describe('validateBody', () => {
  it('answers 400 with the existing error shape and a field-level message', () => {
    const { res, nexted } = run(recordDirectPaymentSchema, { student_id: UUID, amount: -5 })
    expect(nexted).toBe(false)
    expect(res.statusCode).toBe(400)
    expect(res.body.success).toBe(false)
    expect(res.body.error).toMatch(/amount/)
    expect(res.body.details[0]).toEqual({ field: 'amount', message: expect.any(String) })
  })

  it('strips unknown keys and keeps accepted ones', () => {
    const { req, nexted } = run(recordDirectPaymentSchema, { student_id: UUID, amount: '12.5', payment_date: '2026-01-05', receipt_number: 'R-1', school_id: UUID, extra: 'x', created_by: 'evil' })
    expect(nexted).toBe(true)
    expect(req.body).toMatchObject({ student_id: UUID, amount: 12.5, payment_date: '2026-01-05', receipt_number: 'R-1', school_id: UUID })
    expect(req.body.extra).toBeUndefined()
    expect(req.body.created_by).toBeUndefined()
  })
})

describe('money rules', () => {
  const bad = [NaN, Infinity, -1, 0, 2e9, 'abc', {}]
  it.each(bad)('rejects payment amount %p', (amount) => {
    expect(run(recordDirectPaymentSchema, { student_id: UUID, amount }).nexted).toBe(false)
  })
  it('rejects a non-UUID id and an impossible date', () => {
    expect(run(recordDirectPaymentSchema, { student_id: '1; drop table', amount: 5 }).nexted).toBe(false)
    expect(run(recordDirectPaymentSchema, { student_id: UUID, amount: 5, payment_date: 'tomorrow' }).nexted).toBe(false)
    expect(run(recordDirectPaymentSchema, { student_id: UUID, amount: 5, payment_date: '2026-13-45' }).nexted).toBe(false)
  })
  it('caps receipt_number length', () => {
    expect(run(createStaffPaymentSchema, { staff_id: UUID, academic_year: '2026', title: 't', amount: 1, payment_date: '2026-01-01', receipt_number: 'x'.repeat(65) }).nexted).toBe(false)
    expect(run(createExpenseSchema, { academic_year: '2026', title: 't', amount: 0, payment_date: '2026-01-01', receipt_number: 'RP-1' }).nexted).toBe(true)
  })
  it('accepts null for clearable fields on updates', () => {
    const { req, nexted } = run(updateStaffPaymentSchema, { category_id: null, comments: null, amount: '3' })
    expect(nexted).toBe(true)
    expect(req.body.category_id).toBeNull()
  })
})

describe('other routes', () => {
  it('fee adjust needs a known type and a reason', () => {
    expect(run(adjustFeeSchema, { type: 'bogus', reason: 'x' }).nexted).toBe(false)
    expect(run(adjustFeeSchema, { type: 'custom_discount', customDiscount: 10, reason: 'x' }).nexted).toBe(true)
    expect(run(adjustFeeSchema, { type: 'custom_discount', customDiscount: -10, reason: 'x' }).nexted).toBe(false)
  })
  it('structure writes drop columns the client may not set', () => {
    const { req, nexted } = run(createFeeStructureSchema, { academic_year: '2026-2027', grade_level_id: UUID, fee_category_id: UUID, period_type: 'termly', period_number: 1, amount: 100, due_date: '2026-09-01', is_active: false, id: UUID })
    expect(nexted).toBe(true)
    expect(req.body.id).toBeUndefined()
    expect(req.body.is_active).toBeUndefined()
  })
  it('category update accepts a partial body', () => {
    expect(run(updateFeeCategorySchema, { is_active: false, school_id: UUID }).nexted).toBe(true)
  })
  it('monthly generation takes a single id or a list', () => {
    expect(run(generateMonthlyFeesSchema, { month: 9, year: 2026, grade_level_id: [UUID], section_id: UUID, category_ids: null }).nexted).toBe(true)
    expect(run(generateMonthlyFeesSchema, { month: 13, year: 2026 }).nexted).toBe(false)
  })
  it('billing transaction and assignment', () => {
    expect(run(recordBillingTransactionSchema, { student_billing_element_id: UUID, student_id: UUID, amount: 0 }).nexted).toBe(false)
    expect(run(assignStudentElementSchema, { student_id: UUID, element_title: 'Trip', amount: 25, due_date: '2026-05-01' }).nexted).toBe(true)
  })
  it('salary structure, advance and policy update', () => {
    expect(run(createSalaryStructureSchema, { school_id: UUID, staff_id: UUID, base_salary: 5000, allowances: { Housing: 100 } }).nexted).toBe(true)
    expect(run(createSalaryStructureSchema, { school_id: UUID, staff_id: UUID, base_salary: 5000, allowances: { Housing: -1 } }).nexted).toBe(false)
    expect(run(requestAdvanceSchema, { school_id: UUID, staff_id: UUID, amount: 0 }).nexted).toBe(false)
    const { req } = run(updatePolicyGroupSchema, { school_id: UUID, name: 'A', id: UUID, created_at: 'x', expected_check_in: '08:00:00' })
    expect(req.body.id).toBeUndefined()
    expect(req.body.expected_check_in).toBe('08:00:00')
  })
  it('credentials bulk and import commit', () => {
    expect(run(bulkGetCredentialsSchema, { profile_ids: [UUID] }).nexted).toBe(true)
    expect(run(bulkGetCredentialsSchema, { profile_ids: ['nope'] }).nexted).toBe(false)
    expect(run(bulkGetCredentialsSchema, { profile_ids: Array(5001).fill(UUID) }).nexted).toBe(false)
    expect(run(importCommitSchema, { token: UUID, original_filename: 'a.xlsx' }).nexted).toBe(true)
    expect(run(importCommitSchema, {}).nexted).toBe(false)
  })
})
