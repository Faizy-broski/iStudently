import type { ScopedMutator } from "swr"

// Pages that show fee balances or payments: refreshed after any payment, refund, edit or delete
// (other pages kept the old balance until a reload, issue 14).
const FEE_VIEW_KEYS = new Set([
  "payment-students-list",
  "payment-students",
  "student-fees-balances",
  "students-payments-receipts",
  "fees-invoices",
  "student-payments",
])

export function refreshFeeViews(mutate: ScopedMutator) {
  return mutate((key) => Array.isArray(key) && typeof key[0] === "string" && FEE_VIEW_KEYS.has(key[0]))
}

/** 'YYYY-MM-DD' of a day picked in the form (sent as a calendar day, no time zone shift). */
export function dayString(year: number | string, monthIndex: number, day: number | string): string {
  return `${String(year).padStart(4, "0")}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

/** The calendar day of a stored payment date, in the viewer's time zone. */
export function localDay(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10)
  return dayString(d.getFullYear(), d.getMonth(), d.getDate())
}
