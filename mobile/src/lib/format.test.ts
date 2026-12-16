import { beforeEach, describe, expect, it, vi } from 'vitest'

const i18n = vi.hoisted(() => ({ language: 'en' }))
vi.mock('@/i18n', () => ({ default: i18n }))

import { ageFrom, currencyDecimals, daysUntil, formatAmount, formatDate, formatMoney, formatNumber, formatRelative, roundMoney, sanitizeAmountInput, setDatePattern } from './format'

beforeEach(() => {
  i18n.language = 'en'
  setDatePattern(null)
})

describe('format', () => {
  it('formatMoney puts the currency code after the number, 3 decimals for LYD and similar, else 2', () => {
    expect(formatMoney(1250.5, 'LYD')).toBe('1,250.5 LYD')
    expect(formatMoney(0.005, 'LYD')).toBe('0.005 LYD')
    expect(formatMoney(100.555, 'LYD')).toBe('100.555 LYD')
    expect(formatMoney(1.2345, 'KWD')).toBe('1.235 KWD')
    expect(formatMoney(1.239, 'USD')).toBe('1.24 USD')
    expect(formatMoney(0.005, 'USD')).toBe('0.01 USD')
    expect(formatMoney(0, 'LYD')).toBe('0 LYD')
    expect(formatNumber(1234567)).toBe('1,234,567')
  })
  it('currencyDecimals, roundMoney and formatAmount follow the currency', () => {
    for (const c of ['LYD', 'KWD', 'BHD', 'OMR', 'JOD', 'TND', 'IQD', 'lyd', 'LYD - Libyan Dinar']) expect(currencyDecimals(c)).toBe(3)
    for (const c of ['USD', 'EUR', '', null, undefined]) expect(currencyDecimals(c)).toBe(2)
    expect(roundMoney(100.5555, 'LYD')).toBe(100.556)
    expect(roundMoney(1.005, 'USD')).toBe(1.01)
    expect(roundMoney(-2.0005, 'LYD')).toBe(-2.001)
    expect(formatAmount(1234.5678, 'LYD')).toBe('1,234.568')
    expect(formatAmount(1234.5678, 'USD')).toBe('1,234.57')
  })
  it('sanitizeAmountInput keeps digits, one dot and the currency decimals', () => {
    expect(sanitizeAmountInput('100.5555', 'LYD')).toBe('100.555')
    expect(sanitizeAmountInput('100.5555', 'USD')).toBe('100.55')
    expect(sanitizeAmountInput('1a2.3.4', 'LYD')).toBe('12.34')
    expect(sanitizeAmountInput('-50', 'LYD')).toBe('50')
    expect(sanitizeAmountInput('12.', 'LYD')).toBe('12.')
  })
  it('daysUntil counts whole calendar days', () => {
    const now = new Date(2026, 5, 10, 23, 59)
    expect(daysUntil(new Date(2026, 5, 10, 0, 1).toISOString(), now)).toBe(0)
    expect(daysUntil(new Date(2026, 5, 13, 12).toISOString(), now)).toBe(3)
    expect(daysUntil(new Date(2026, 5, 8, 12).toISOString(), now)).toBe(-2)
  })
  it('formatDate returns invalid input unchanged and honours numeric patterns', () => {
    expect(formatDate('garbage')).toBe('garbage')
    setDatePattern('dd/MM/yyyy')
    expect(formatDate(new Date(2026, 0, 5, 12).toISOString())).toBe('05/01/2026')
  })
  it('ageFrom handles birthdays, null and future dates', () => {
    expect(ageFrom(null)).toBeUndefined()
    expect(ageFrom('nope')).toBeUndefined()
    const y = new Date().getFullYear()
    expect(ageFrom(new Date(y + 2, 0, 1).toISOString())).toBeUndefined()
    expect(ageFrom(new Date(y - 10, 0, 1).toISOString())).toBe(10)
    const later = new Date()
    later.setMonth(later.getMonth() + 1)
    if (later.getFullYear() === y) expect(ageFrom(new Date(y - 10, later.getMonth(), 15).toISOString())).toBe(9)
  })
  it('formatRelative picks the unit', () => {
    const now = Date.parse('2026-06-10T12:00:00Z')
    expect(formatRelative('garbage', now)).toBe('')
    expect(formatRelative(new Date(now + 3 * 60_000).toISOString(), now)).toBe('in 3 minutes')
    expect(formatRelative(new Date(now - 2 * 3_600_000).toISOString(), now)).toBe('2 hours ago')
    expect(formatRelative(new Date(now + 3 * 86_400_000).toISOString(), now)).toBe('in 3 days')
    expect(formatRelative(new Date(now - 90 * 86_400_000).toISOString(), now)).toBe('3 months ago')
    expect(formatRelative(new Date(now + 800 * 86_400_000).toISOString(), now)).toBe('in 2 years')
  })
})
