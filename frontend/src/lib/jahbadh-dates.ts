// Dates in Jahbadh screens (test report Dec 2026, issue 17): dd/mm/yyyy in the page's language with
// Latin digits, never the browser default (mm/dd/yyyy, English month names in the Arabic UI).
// The values come from loaded data (client-side), so reading the page language here is safe.

const lang = () => (typeof document !== "undefined" && document.documentElement.lang === "ar" ? "ar-LY" : "en-GB")

const parse = (v: string | number | Date | null | undefined) => {
  if (v === null || v === undefined || v === "") return null
  const d = v instanceof Date ? v : new Date(typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00` : v)
  return Number.isNaN(d.getTime()) ? null : d
}

/** 14/12/2026 */
export function jgDate(v: string | number | Date | null | undefined, locale = lang()): string {
  const d = parse(v)
  return d ? d.toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric", numberingSystem: "latn" }) : "—"
}

/** 14/12/2026 09:30 */
export function jgDateTime(v: string | number | Date | null | undefined, locale = lang()): string {
  const d = parse(v)
  return d ? d.toLocaleString(locale, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", numberingSystem: "latn" }) : "—"
}

/**
 * Keeps «2026-2027» (or any Latin run) in reading order inside Arabic sentences: the hyphen and spaces
 * are neutral for bidi and flipped the year to «2027-2026» (test report issue 18). LRI … PDI isolates.
 */
export const ltrIso = (v: string | null | undefined) => (v ? `⁦${v}⁩` : "")
