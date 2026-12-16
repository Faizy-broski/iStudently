import { formatDatePattern } from '@studently/shared-utils'

import i18n from '@/i18n'

const nf = (digits = 2) => new Intl.NumberFormat(i18n.language === 'ar' ? 'ar' : 'en', { maximumFractionDigits: digits })

// Currencies with 1/1000 subunits (the Libyan dinar's dirham, the fils, the millime).
const THREE_DECIMAL_CURRENCIES = new Set(['LYD', 'KWD', 'BHD', 'OMR', 'JOD', 'TND', 'IQD'])

/** Decimals of a currency code ("LYD" or "LYD - Libyan Dinar"): 3 for LYD/KWD/BHD/OMR/JOD/TND/IQD, else 2. */
export function currencyDecimals(currency?: string | null) {
  const code = (currency ?? '').trim().split(/\s/)[0].toUpperCase()
  return THREE_DECIMAL_CURRENCIES.has(code) ? 3 : 2
}

/** Rounds an amount to the currency's decimals (half away from zero). */
export function roundMoney(amount: number, currency?: string | null) {
  const f = 10 ** currencyDecimals(currency)
  return (Math.sign(amount) * Math.round(Math.abs(amount) * f + 1e-9)) / f
}

/** The number part of a money value with the currency's decimals: "1,250.555". */
export function formatAmount(amount: number, currency?: string | null) {
  return nf(currencyDecimals(currency)).format(Number.isFinite(amount) ? amount : 0)
}

/** "1,250.50 LYD" — code after the number; Hermes' currency data is limited, so no currency style. */
export function formatMoney(amount: number, currency: string) {
  return `${formatAmount(amount, currency)} ${currency}`
}

/**
 * Formatters for one currency code (empty = no code shown): `money` rounds to the currency's decimals,
 * `balance` shows a negative balance (paid above what is owed) as credit, `input` cleans an amount field.
 */
export function currencyMoney(code: string, creditLabel: (amount: string) => string) {
  const num = (amount: number | string | null | undefined) => {
    const n = typeof amount === 'string' ? parseFloat(amount) : (amount ?? 0)
    return Number.isFinite(n) ? roundMoney(n, code) : 0
  }
  const money = (amount: number | string | null | undefined) => `${formatAmount(num(amount) || 0, code)}${code ? ` ${code}` : ''}`
  const isCredit = (amount: number | string | null | undefined) => num(amount) < 0
  const balance = (amount: number | string | null | undefined) => (isCredit(amount) ? creditLabel(money(-num(amount))) : money(amount))
  const input = (value: string) => sanitizeAmountInput(value, code)
  return { code, decimals: currencyDecimals(code), money, balance, isCredit, input }
}

/** Keeps what an amount input may hold: digits and one dot, at most the currency's decimals. */
export function sanitizeAmountInput(value: string, currency?: string | null) {
  const clean = value.replace(/[^\d.]/g, '')
  const dot = clean.indexOf('.')
  if (dot < 0) return clean
  return `${clean.slice(0, dot)}.${clean.slice(dot + 1).replace(/\./g, '').slice(0, currencyDecimals(currency))}`
}

export function formatNumber(n: number) {
  return nf().format(n)
}

/** Whole days from now until `iso` (0 = today, negative = past). */
export function daysUntil(iso: string, now = new Date()) {
  const start = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const d = new Date(iso)
  const end = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.round((end - start) / 86_400_000)
}

// Optional date pattern (super admin "Preferred date format"). Patterns with month names are
// English-only (like the web), so in Arabic only numeric patterns apply.
let datePattern: string | null = null
export function setDatePattern(pattern: string | null) {
  datePattern = pattern
}

export function formatDate(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  if (datePattern && (i18n.language !== 'ar' || !datePattern.includes('MMM'))) return formatDatePattern(d, datePattern)
  return d.toLocaleDateString(i18n.language === 'ar' ? 'ar' : 'en', { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatDateTime(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(i18n.language === 'ar' ? 'ar' : 'en', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/** Whole years since a date of birth, or undefined. */
export function ageFrom(iso?: string | null) {
  if (!iso) return undefined
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return undefined
  const now = new Date()
  let years = now.getFullYear() - d.getFullYear()
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) years--
  return years >= 0 ? years : undefined
}

/** "in 3 days" / "2 hours ago" (web: date-fns formatDistance with suffix). */
export function formatRelative(iso: string, now = Date.now()) {
  const ms = new Date(iso).getTime() - now
  if (Number.isNaN(ms)) return ''
  const rtf = new Intl.RelativeTimeFormat(i18n.language === 'ar' ? 'ar' : 'en', { numeric: 'auto' })
  const mins = Math.round(ms / 60000)
  if (Math.abs(mins) < 60) return rtf.format(mins, 'minute')
  const hours = Math.round(mins / 60)
  if (Math.abs(hours) < 24) return rtf.format(hours, 'hour')
  const days = Math.round(hours / 24)
  if (Math.abs(days) < 30) return rtf.format(days, 'day')
  const months = Math.round(days / 30)
  if (Math.abs(months) < 12) return rtf.format(months, 'month')
  return rtf.format(Math.round(days / 365), 'year')
}
