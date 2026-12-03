import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
const auth = vi.hoisted(() => ({ value: ({ profile: { id: 'p1', staff_id: 'st1', school_id: 's1', role: 'teacher' } }) }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))
vi.mock('@/lib/api/assignments', () => ({ getTeacherAssignments: vi.fn(), getAssignmentSubmissions: vi.fn(), gradeSubmission: vi.fn() }))

import * as assignmentsApi from '@/lib/api/assignments'
import { renderWithIntl } from '@/test/render'
import SubmissionsPage from './page'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(assignmentsApi.getTeacherAssignments).mockResolvedValue({ data: [{ id: 'a1', title: 'Essay', section: { name: 'A' }, subject: { name: 'English' } }] } as never)
})

describe('Teacher SubmissionsPage', () => {
  it('mounts with its translated heading and assignment picker, loading the teacher\'s assignments', async () => {
    renderWithIntl(<SubmissionsPage />)
    expect(await screen.findByRole('heading', { name: 'Submissions' })).toBeInTheDocument()
    expect(screen.getByText('Review and grade student assignment submissions')).toBeInTheDocument()
    expect(screen.getByText('Select Assignment')).toBeInTheDocument()
    await waitFor(() => expect(assignmentsApi.getTeacherAssignments).toHaveBeenCalledWith('st1', { is_archived: false }))
    expect(assignmentsApi.getAssignmentSubmissions).not.toHaveBeenCalled()
  })
})
