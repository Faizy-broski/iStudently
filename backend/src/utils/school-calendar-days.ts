import { supabase } from '../config/supabase'

/**
 * The platform's own school calendar for a date range: holiday events (school_events, category
 * `holiday`), days marked as not a school day (attendance_calendar.is_school_day = false; campus rows
 * win over school-wide ones) and the default calendar's school weekdays (attendance_calendars,
 * Sunday-first booleans). Shared by the monthly attendance sheet and Jahbadh daily attendance.
 */
export interface SchoolCalendarDays {
  /** date -> is a school day, from attendance_calendar rows (only dates that have a row). */
  calendarDays: Map<string, boolean>
  /** Dates covered by a holiday event. */
  holidays: Set<string>
  /** Default calendar's school weekdays, index 0 = Sunday; undefined when none is set. */
  weekdays?: boolean[]
}

const DAY_MS = 86400000

export async function loadSchoolCalendarDays(
  mainSchoolId: string,
  schoolId: string,
  campusId: string | null | undefined,
  start: string,
  end: string,
): Promise<SchoolCalendarDays> {
  const ids = Array.from(new Set([mainSchoolId, schoolId]))
  const campusFilter = campusId ? `campus_id.eq.${campusId},campus_id.is.null` : null

  let calQ = supabase
    .from('attendance_calendar')
    .select('school_date, is_school_day, campus_id')
    .in('school_id', ids)
    .gte('school_date', start)
    .lte('school_date', end)
  if (campusFilter) calQ = calQ.or(campusFilter)

  const calsQ = supabase
    .from('attendance_calendars')
    .select('weekdays, campus_id, is_default')
    .in('school_id', ids)
    .eq('is_default', true)
    .eq('calendar_type', 'gregorian')

  const [calRes, calsRes, eventsRes] = await Promise.all([
    calQ,
    calsQ,
    supabase
      .from('school_events')
      .select('start_at, end_at, campus_id')
      .eq('school_id', mainSchoolId)
      .eq('category', 'holiday')
      .lte('start_at', `${end}T23:59:59Z`)
      .gte('end_at', `${start}T00:00:00Z`),
  ])
  if (calRes.error) throw new Error(calRes.error.message)

  // Campus-specific rows win over school-wide ones: apply school-wide first.
  const calendarDays = new Map<string, boolean>()
  const rows = [...(calRes.data || [])].sort((a: any, b: any) => Number(!!a.campus_id) - Number(!!b.campus_id))
  for (const r of rows as any[]) calendarDays.set(r.school_date, !!r.is_school_day)

  const cals = (calsRes.data || []) as any[]
  const chosen = cals.find((c) => campusId && c.campus_id === campusId) || cals.find((c) => !c.campus_id) || cals[0]
  const weekdays = Array.isArray(chosen?.weekdays) && chosen.weekdays.length === 7 ? (chosen.weekdays as boolean[]) : undefined

  const holidays = new Set<string>()
  for (const ev of (eventsRes.data || []) as any[]) {
    if (ev.campus_id && campusId && ev.campus_id !== campusId) continue
    const from = new Date(String(ev.start_at).slice(0, 10) + 'T00:00:00Z')
    const to = new Date(String(ev.end_at).slice(0, 10) + 'T00:00:00Z')
    for (let d = from, guard = 0; d <= to && guard < 400; d = new Date(d.getTime() + DAY_MS), guard++) {
      const iso = d.toISOString().slice(0, 10)
      if (iso >= start && iso <= end) holidays.add(iso)
    }
  }

  return { calendarDays, holidays, weekdays }
}
