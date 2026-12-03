import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
const auth = vi.hoisted(() => ({ value: ({ profile: { id: 'p1', staff_id: 'st1', school_id: 's1', role: 'teacher' } }) }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))
vi.mock('@/lib/api/exams', () => ({ getTeacherExams: vi.fn(), getExamTypes: vi.fn(), createExam: vi.fn(), getExamResults: vi.fn() }))
vi.mock('@/lib/api/teachers', () => ({ getTeacherAssignments: vi.fn(), getCurrentAcademicYear: vi.fn() }))
vi.mock('@/lib/api/academics', () => ({ getSections: vi.fn(), getSubjects: vi.fn() }))

import * as examsApi from '@/lib/api/exams'
import * as teachersApi from '@/lib/api/teachers'
import * as academicsApi from '@/lib/api/academics'
import { renderWithIntl } from '@/test/render'
import ExamsPage from './page'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(examsApi.getExamTypes).mockResolvedValue([] as never)
  vi.mocked(teachersApi.getTeacherAssignments).mockResolvedValue([] as never)
  vi.mocked(academicsApi.getSections).mockResolvedValue({ data: [] } as never)
  vi.mocked(academicsApi.getSubjects).mockResolvedValue({ data: [] } as never)
})

describe('Teacher ExamsPage', () => {
  it('shows the heading and the empty state when the teacher has no exams', async () => {
    vi.mocked(examsApi.getTeacherExams).mockResolvedValue([] as never)
    renderWithIntl(<ExamsPage />)
    expect(await screen.findByRole('heading', { name: 'Exams & Grading' })).toBeInTheDocument()
    expect(await screen.findByText('No Exams Yet')).toBeInTheDocument()
    expect(examsApi.getTeacherExams).toHaveBeenCalledWith('st1')
  })
  it('lists loaded exams', async () => {
    vi.mocked(examsApi.getTeacherExams).mockResolvedValue([
      { id: 'e1', exam_name: 'Midterm Physics', exam_date: '2026-03-01', max_marks: 100, passing_marks: 40, is_published: false },
    ] as never)
    renderWithIntl(<ExamsPage />)
    expect(await screen.findByText('Midterm Physics')).toBeInTheDocument()
    expect(screen.queryByText('No Exams Yet')).not.toBeInTheDocument()
  })
})
