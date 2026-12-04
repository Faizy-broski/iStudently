// Course periods store their school days as letter codes (M T W R F S U, RosarioSIS style).
// This turns the codes into short day names in the page language, in school-week order
// (Sunday first, as in Libya), e.g. "UMTWR" -> "Sun, Mon, Tue, Wed, Thu".

const CODE_TO_WEEKDAY_INDEX: Record<string, number> = { U: 0, M: 1, T: 2, W: 3, R: 4, F: 5, S: 6 }
const ORDER = ['U', 'M', 'T', 'W', 'R', 'F', 'S']

export function formatPeriodDays(days: string | null | undefined, locale = 'en'): string {
  if (!days) return ''
  const wanted = new Set(days.toUpperCase().split(''))
  const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' })
  const parts = ORDER.filter((c) => wanted.has(c)).map((c) =>
    // 2023-01-01 was a Sunday: add the weekday index
    fmt.format(new Date(Date.UTC(2023, 0, 1 + CODE_TO_WEEKDAY_INDEX[c]))),
  )
  return parts.length ? parts.join(', ') : days
}
