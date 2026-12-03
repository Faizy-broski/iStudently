import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
const auth = vi.hoisted(() => ({ value: ({ profile: { id: 'p1', staff_id: 'st1', school_id: 's1', role: 'teacher' } }) }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/api/assignments', () => ({ getTeacherAssignments: vi.fn(), createAssignment: vi.fn(), updateAssignment: vi.fn(), deleteAssignment: vi.fn() }))
vi.mock('@/lib/api/teachers', () => ({ getTeacherAssignments: vi.fn(), getCurrentAcademicYear: vi.fn() }))
vi.mock('@/lib/api/academics', () => ({ getSections: vi.fn(), getSubjects: vi.fn() }))

import * as assignmentsApi from '@/lib/api/assignments'
import * as teachersApi from '@/lib/api/teachers'
import * as academicsApi from '@/lib/api/academics'
import { renderWithIntl } from '@/test/render'
import TeacherAssignmentsPage from './page'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(teachersApi.getTeacherAssignments).mockResolvedValue([] as never)
  vi.mocked(teachersApi.getCurrentAcademicYear).mockResolvedValue({ id: 'y1', name: '2026' } as never)
  vi.mocked(academicsApi.getSections).mockResolvedValue({ data: [] } as never)
  vi.mocked(academicsApi.getSubjects).mockResolvedValue({ data: [] } as never)
})

describe('Teacher AssignmentsPage', () => {
  it('shows the heading and the empty state', async () => {
    vi.mocked(assignmentsApi.getTeacherAssignments).mockResolvedValue({ data: [], total: 0, totalPages: 1 } as never)
    renderWithIntl(<TeacherAssignmentsPage />)
    expect(await screen.findByRole('heading', { name: 'My Assignments' })).toBeInTheDocument()
    expect(await screen.findByText('No assignments found')).toBeInTheDocument()
    await waitFor(() => expect(assignmentsApi.getTeacherAssignments).toHaveBeenCalledWith('st1', expect.objectContaining({ status: 'active', is_archived: false })))
  })
  it('lists loaded assignments', async () => {
    vi.mocked(assignmentsApi.getTeacherAssignments).mockResolvedValue({
      data: [{ id: 'a1', title: 'Lab report 3', description: '', due_date: '2099-01-01', max_score: 20, is_graded: true, status: 'active', section: { name: 'A' }, subject: { name: 'Physics' } }],
      total: 1, totalPages: 1,
    } as never)
    renderWithIntl(<TeacherAssignmentsPage />)
    expect(await screen.findByText('Lab report 3')).toBeInTheDocument()
    expect(screen.queryByText('No assignments found')).not.toBeInTheDocument()
  })
})
