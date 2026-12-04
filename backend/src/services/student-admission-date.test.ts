jest.mock('../config/supabase', () => ({ supabase: {} }))

import { admissionDateOf } from './student.service'

describe('admissionDateOf', () => {
  it('takes the date the forms store in custom_fields.academic', () => {
    expect(admissionDateOf({ custom_fields: { academic: { admission_date: '2026-09-15' } } })).toBe('2026-09-15')
  })
  it('prefers an explicit admission_date', () => {
    expect(admissionDateOf({ admission_date: '2025-01-02', custom_fields: { academic: { admission_date: '2026-09-15' } } })).toBe('2025-01-02')
  })
  it('clears on empty and ignores missing or malformed values', () => {
    expect(admissionDateOf({ custom_fields: { academic: { admission_date: '' } } })).toBeNull()
    expect(admissionDateOf({ custom_fields: { personal: {} } })).toBeUndefined()
    expect(admissionDateOf({ admission_date: 'soon' })).toBeUndefined()
    expect(admissionDateOf({ admission_date: '2026-09-15T00:00:00Z' })).toBe('2026-09-15')
  })
})
