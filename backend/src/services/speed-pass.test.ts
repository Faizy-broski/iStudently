// Speed pass (2026-12-15): the faster reads must give the same answers, and the counts must be right
// past PostgREST's 1,000-row page (the old row reads stopped there).
const mockDb: Record<string, any[]> = {}
jest.mock('../config/supabase', () => {
  const { createFakeSupabase } = require('../test-utils/fake-db')
  return { supabase: createFakeSupabase(mockDb) }
})

import { StudentDashboardService } from './student-dashboard.service'
import { GrievanceService } from './grievance.service'
import { libraryService } from './library.service'
import { parentDashboardService } from './parent-dashboard.service'

beforeEach(() => {
  for (const k of Object.keys(mockDb)) delete mockDb[k]
})

describe('student attendance summary', () => {
  it('counts every record of the year, also past 1,000 rows', async () => {
    const year = new Date().getFullYear()
    const day = `${year}-01-02`
    mockDb.attendance_records = [
      ...Array.from({ length: 1100 }, (_, i) => ({ id: `p${i}`, student_id: 's1', attendance_date: day, status: 'present' })),
      ...Array.from({ length: 50 }, (_, i) => ({ id: `a${i}`, student_id: 's1', attendance_date: day, status: 'absent' })),
      ...Array.from({ length: 10 }, (_, i) => ({ id: `l${i}`, student_id: 's1', attendance_date: day, status: 'late' })),
      { id: 'x', student_id: 's2', attendance_date: day, status: 'absent' },
    ]
    const r = await new StudentDashboardService().getAttendanceSummary('s1')
    expect(r).toEqual({ totalDays: 1160, presentDays: 1100, absentDays: 50, lateDays: 10, percentage: 95 })
  })
})

describe('grievance unread count', () => {
  it('matches the old per-grievance rule with one read', async () => {
    mockDb.grievance_watchers = [
      { profile_id: 'p1', grievance_id: 'g1', last_read_at: '2026-01-01T00:00:00Z' },
      { profile_id: 'p1', grievance_id: 'g2', last_read_at: '2026-03-01T00:00:00Z' },
      { profile_id: 'p1', grievance_id: 'g3', last_read_at: null },
      { profile_id: 'p1', grievance_id: 'gone', last_read_at: null },
      { profile_id: 'p2', grievance_id: 'g1', last_read_at: null },
    ]
    mockDb.grievances = [
      { id: 'g1', updated_at: '2026-02-01T00:00:00Z' },
      { id: 'g2', updated_at: '2026-02-01T00:00:00Z' },
      { id: 'g3', updated_at: '2026-02-01T00:00:00Z' },
    ]
    expect(await new GrievanceService().getUnreadCount('p1')).toBe(2)
  })
})

describe('library stats', () => {
  it('counts copies by status past 1,000 and names the borrowers of recent loans', async () => {
    mockDb.library_books = [{ id: 'b1', school_id: 'c1', title: 'Book' }]
    mockDb.library_book_copies = [
      ...Array.from({ length: 1005 }, (_, i) => ({ id: `cp${i}`, school_id: 'c1', status: 'available' })),
      { id: 'cpx', school_id: 'c1', status: 'issued' },
      { id: 'cpy', school_id: 'c1', status: 'lost' },
    ]
    mockDb.library_loans = [{ id: 'l1', school_id: 'c1', status: 'active', student_id: 'u1', issue_date: '2026-01-01', due_date: '2099-01-01' }]
    mockDb.library_fines = [{ id: 'f1', school_id: 'c1', amount: 5, paid: true }, { id: 'f2', school_id: 'c1', amount: 3, paid: false }]
    mockDb.profiles = [{ id: 'u1', first_name: 'Ali', last_name: 'Omar' }]
    const r: any = await libraryService.getLibraryStats('school1', 'admin', 'c1')
    expect(r).toMatchObject({ total_books: 1, total_copies: 1007, available_copies: 1005, issued_copies: 1, lost_copies: 1, active_loans: 1, overdue_loans: 0, total_fines_collected: 5, pending_fines: 3 })
    expect(r.recent_loans[0]).toMatchObject({ id: 'l1', student_name: 'Ali Omar' })
  })
})

describe('parent ownership check', () => {
  it('only active links of that parent', async () => {
    mockDb.parent_student_links = [
      { parent_id: 'par1', student_id: 's1', is_active: true },
      { parent_id: 'par1', student_id: 's2', is_active: false },
      { parent_id: 'par2', student_id: 's3', is_active: true },
    ]
    expect(await parentDashboardService.hasStudent('par1', 's1')).toBe(true)
    expect(await parentDashboardService.hasStudent('par1', 's2')).toBe(false)
    expect(await parentDashboardService.hasStudent('par1', 's3')).toBe(false)
  })
})
