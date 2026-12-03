import { beforeEach, describe, expect, it, vi } from 'vitest'

const i18n = vi.hoisted(() => ({ language: 'en' }))
vi.mock('@/i18n', () => ({ default: i18n }))

import { ageFrom, daysUntil, formatDate, formatMoney, formatNumber, formatRelative, setDatePattern } from './format'

beforeEach(() => {
  i18n.language = 'en'
  setDatePattern(null)
})

describe('format', () => {
  it('formatMoney puts the currency code after the number, max 2 decimals', () => {
    expect(formatMoney(1250.5, 'LYD')).toBe('1,250.5 LYD')
    expect(formatMoney(0.005, 'LYD')).toBe('0.01 LYD')
    expect(formatMoney(1.239, 'USD')).toBe('1.24 USD')
    expect(formatMoney(0, 'LYD')).toBe('0 LYD')
    expect(formatNumber(1234567)).toBe('1,234,567')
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
