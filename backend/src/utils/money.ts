/**
 * Money helpers. Amounts are kept to 3 decimals: the Libyan dinar (and KWD, BHD, OMR, JOD, TND)
 * has 1,000 dirhams, so 100.555 is a real amount (finance test report, Dec 2026, issue 30). Two-
 * decimal currencies are unaffected (their third decimal is always 0). Before the migration
 * finance_money_3dp.sql the database itself still rounds to 2 decimals on write.
 */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000
}

/** @deprecated name kept for existing callers; rounds to 3 decimals like roundMoney. */
export function round2(value: number): number {
  return roundMoney(value)
}

/** Two amounts are equal for money purposes when they differ by less than half a dirham. */
export const MONEY_EPS = 0.0005

/**
 * Parses a monetary amount from user input, rejecting NaN/negative values.
 * Throws if the value is not a valid non-negative number.
 */
export function parseMoney(value: unknown, fieldName = 'amount'): number {
  const parsed = typeof value === 'number' ? value : parseFloat(String(value))
  if (Number.isNaN(parsed) || !Number.isFinite(parsed)) {
    throw new Error(`Invalid ${fieldName}: must be a number`)
  }
  if (parsed < 0) {
    throw new Error(`Invalid ${fieldName}: must not be negative`)
  }
  return roundMoney(parsed)
}

/** A finance rule refused the request: a stable code (translated by the web) and details. */
export class MoneyError extends Error {
  constructor(public status: number, message: string, public code: string, public details?: unknown) {
    super(message)
    this.name = 'MoneyError'
  }
}

/**
 * A payment date is a calendar day. 'YYYY-MM-DD' is stored at 12:00 UTC so no time zone (UTC−12 …
 * UTC+12) moves it to the previous or next day; a full timestamp is kept as given. (Local midnight
 * stored as UTC moved every edited payment one day back, issue 24.)
 */
export function paymentDateValue(value: string | null | undefined): string {
  if (!value) return new Date().toISOString()
  const v = String(value).trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00.000Z` : v
}
