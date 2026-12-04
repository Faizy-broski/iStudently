import { describe, it, expect } from 'vitest'
import { formatPeriodDays } from './period-days'

describe('formatPeriodDays', () => {
  it('lists day names in Sunday-first order', () => {
    expect(formatPeriodDays('TWRUM', 'en')).toBe('Sun, Mon, Tue, Wed, Thu')
  })
  it('handles empty and unknown input', () => {
    expect(formatPeriodDays('', 'en')).toBe('')
    expect(formatPeriodDays(null, 'en')).toBe('')
    expect(formatPeriodDays('XYZ', 'en')).toBe('XYZ')
  })
  it('localizes to Arabic', () => {
    expect(formatPeriodDays('U', 'ar')).not.toBe('Sun')
  })
})
