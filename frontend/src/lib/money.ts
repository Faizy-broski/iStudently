// Money display (finance test report, Dec 2026): the Libyan dinar (and KWD, BHD, OMR, JOD, TND,
// IQD) has 3 decimals (1 LYD = 1,000 dirhams), so 100.555 must not show as 100.56 (issue 30).

const THREE_DECIMALS = new Set(['LYD', 'KWD', 'BHD', 'OMR', 'JOD', 'TND', 'IQD'])

export function currencyDecimals(code?: string | null): number {
  return code && THREE_DECIMALS.has(code.toUpperCase()) ? 3 : 2
}

/** Amount with the currency's own number of decimals, Western digits; symbol before it. */
export function formatMoney(amount: number | string | null | undefined, symbol: string, code?: string | null): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : Number(amount ?? 0)
  if (!Number.isFinite(num)) return String(amount ?? '')
  const decimals = currencyDecimals(code)
  const text = num.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  return symbol ? `${symbol} ${text}` : text
}

/** What a fee still owes; negative = the student paid more (credit). */
export function feeBalance(finalAmount: number | string | null | undefined, paid: number | string | null | undefined, decimals = 3): number {
  const f = 10 ** decimals
  return Math.round((Number(finalAmount || 0) - Number(paid || 0)) * f) / f
}

/** Input step for an amount field in this currency (0.001 for LYD). */
export const amountStep = (code?: string | null) => (currencyDecimals(code) === 3 ? '0.001' : '0.01')
