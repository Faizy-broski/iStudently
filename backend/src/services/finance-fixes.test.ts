// Finance test report (Dec 2026): payment allocation, overpayment, edits, overdue, dates, decimals.
const mockDb: Record<string, any[]> = {}
jest.mock('../config/supabase', () => {
  const { createFakeSupabase } = require('../test-utils/fake-db')
  const sb = createFakeSupabase(mockDb)
  return { supabase: { ...sb, rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'not found' } }) } }
})

import { feesService, feeStatusOf, schoolToday } from './fees.service'
import { MoneyError, paymentDateValue, roundMoney } from '../utils/money'

const S = 'campus1'
const fee = (id: string, final: number, paid: number, due: string, created: string) =>
  ({ id, school_id: S, student_id: 'st1', final_amount: final, amount_paid: paid, status: paid >= final ? 'paid' : paid > 0 ? 'partial' : 'pending', due_date: due, created_at: created })

beforeEach(() => {
  for (const k of Object.keys(mockDb)) delete mockDb[k]
  mockDb.student_fees = [fee('old', 1050, 400, '2026-09-01', '2026-09-01'), fee('new', 300, 0, '2026-12-01', '2026-12-01')]
  mockDb.fee_payments = [{ id: 'p0', school_id: S, student_fee_id: 'old', amount: 400 }]
  mockDb.schools = [{ id: S, parent_school_id: null }]
  mockDb.academic_years = [{ id: 'y', name: '2026-2027', school_id: S, is_current: true }]
})

describe('money helpers', () => {
  it('keeps 3 decimals (Libyan dirhams)', () => {
    expect(roundMoney(100.555)).toBe(100.555)
    expect(roundMoney(0.1 + 0.2)).toBe(0.3)
  })
  it('stores a payment day at noon UTC so no time zone moves it', () => {
    expect(paymentDateValue('2026-12-16')).toBe('2026-12-16T12:00:00.000Z')
    expect(paymentDateValue('2026-12-16T09:30:00.000Z')).toBe('2026-12-16T09:30:00.000Z')
  })
  it('derives overdue from the due date', () => {
    expect(feeStatusOf(1050, 0, '2026-09-01', '2026-12-16')).toBe('overdue')
    expect(feeStatusOf(1050, 400, '2026-09-01', '2026-12-16')).toBe('overdue')
    expect(feeStatusOf(1050, 400, '2027-01-01', '2026-12-16')).toBe('partial')
    expect(feeStatusOf(1050, 0, '2027-01-01', '2026-12-16')).toBe('pending')
    expect(feeStatusOf(1050, 1100, '2026-09-01', '2026-12-16')).toBe('paid')
    expect(schoolToday(new Date('2026-12-15T23:30:00Z'))).toBe('2026-12-16') // Libya is UTC+2
  })
})

describe('recording a payment', () => {
  it('refuses more than the outstanding balance unless confirmed as credit', async () => {
    await expect(feesService.recordDirectPayment(S, { student_id: 'st1', amount: 1000, payment_date: '2026-12-16' }))
      .rejects.toMatchObject({ code: 'overpayment', details: { outstanding: 950 } })
    const ok = await feesService.recordDirectPayment(S, { student_id: 'st1', amount: 1000, payment_date: '2026-12-16', allow_credit: true })
    expect(ok.allocations.map((a: any) => [a.student_fee_id, a.amount])).toEqual([['old', 650], ['new', 350]])
  })

  it('pays the oldest fee first, splits across fees with one receipt, and refuses zero/negative', async () => {
    const r = await feesService.recordDirectPayment(S, { student_id: 'st1', amount: 700, payment_date: '2026-12-16' })
    expect(r.allocations.map((a: any) => [a.student_fee_id, a.amount])).toEqual([['old', 650], ['new', 50]])
    const rows = mockDb.fee_payments.filter((p) => p.receipt_number === r.receipt_number)
    expect(rows).toHaveLength(2)
    expect(rows[0].payment_date).toBe('2026-12-16T12:00:00.000Z')
    expect(mockDb.student_fees.find((f) => f.id === 'old').status).toBe('paid')
    await expect(feesService.recordDirectPayment(S, { student_id: 'st1', amount: -100, payment_date: '2026-12-16' })).rejects.toBeInstanceOf(MoneyError)
  })
})

describe('editing a payment', () => {
  it('needs confirmation for a new amount and refuses raising it past the balance', async () => {
    await expect(feesService.updatePayment('p0', S, { amount: 450 })).rejects.toMatchObject({ code: 'confirm_amount_change', details: { old_amount: 400, new_amount: 450 } })
    await expect(feesService.updatePayment('p0', S, { amount: 6050 }, { confirmAmountChange: true })).rejects.toMatchObject({ code: 'overpayment' })
    const r = await feesService.updatePayment('p0', S, { amount: 450, payment_date: '2026-12-16' }, { confirmAmountChange: true, changedBy: 'u1' })
    expect(r.amount).toBe(450)
    expect(r.payment_date).toBe('2026-12-16T12:00:00.000Z')
    expect(mockDb.fee_payment_audit?.[0]).toMatchObject({ payment_id: 'p0', old_amount: 400, new_amount: 450, changed_by: 'u1' })
  })
})
