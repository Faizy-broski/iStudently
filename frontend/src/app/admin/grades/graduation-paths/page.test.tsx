import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
const auth = vi.hoisted(() => ({ value: ({ user: { id: 'u1' }, profile: { id: 'u1', role: 'admin', school_id: 's1' } }) }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))
vi.mock('@/context/CampusContext', () => ({ useCampus: () => ({ selectedCampus: { id: 'c1' } }) }))
vi.mock('@/lib/api/grades', () => ({
  getGraduationPaths: vi.fn(), createGraduationPath: vi.fn(), updateGraduationPath: vi.fn(), deleteGraduationPath: vi.fn(),
  assignGradeLevels: vi.fn(), assignSubjects: vi.fn(), assignStudents: vi.fn(),
}))
vi.mock('@/lib/api/academics', () => ({
  getGradeLevels: vi.fn().mockResolvedValue({ success: true, data: [{ id: 'g1', name: 'Grade 1' }] }),
  getSubjects: vi.fn().mockResolvedValue({ success: true, data: [{ id: 'sub1', name: 'Math' }] }),
}))
vi.mock('@/lib/api/students', () => ({ getStudents: vi.fn().mockResolvedValue({ success: true, data: { students: [], total: 0 } }) }))

import * as gradesApi from '@/lib/api/grades'
import { renderWithIntl } from '@/test/render'
import GraduationPathsPage from './page'

const path = {
  id: 'p1', school_id: 's1', title: 'Science track', comment: null, is_active: true,
  grade_levels: [{ id: 'x', graduation_path_id: 'p1', grade_level_id: 'g9', grade_level: { id: 'g9', name: 'Grade 9', order_index: 9 } }],
  subjects: [], students: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(gradesApi.getGraduationPaths).mockResolvedValue({ success: true, data: [path] } as never)
})

describe('GraduationPathsPage', () => {
  it('mounts, loads campus paths and shows the heading and count', async () => {
    renderWithIntl(<GraduationPathsPage />)
    expect(screen.getByRole('heading', { name: 'Graduation Paths' })).toBeInTheDocument()
    expect(await screen.findByText('1 graduation path found')).toBeInTheDocument()
    expect(gradesApi.getGraduationPaths).toHaveBeenCalledWith('c1')
    expect(screen.getByDisplayValue('Science track')).toBeInTheDocument()
  })
  it('opens each assign dialog with a translated title (these used t/tCommon and crashed)', async () => {
    renderWithIntl(<GraduationPathsPage />)
    await screen.findByDisplayValue('Science track')
    const user = userEvent.setup()
    for (const title of ['Assign Grade Levels — Science track', 'Assign Subjects — Science track', 'Assign Students — Science track']) {
      const idx = ['Assign Grade Levels', 'Assign Subjects', 'Assign Students'].findIndex((p) => title.startsWith(p))
      await user.click(screen.getAllByRole('button', { name: 'Assign' })[idx])
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByText(title)).toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    }
  })
  it('opens the view-assigned dialog', async () => {
    renderWithIntl(<GraduationPathsPage />)
    await screen.findByDisplayValue('Science track')
    await userEvent.click(screen.getByRole('button', { name: /Grade 9/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Grade 9')).toBeInTheDocument()
    expect(within(dialog).getAllByRole('button', { name: 'Close' }).length).toBeGreaterThan(0)
  })
  it('shows zero paths for an empty campus', async () => {
    vi.mocked(gradesApi.getGraduationPaths).mockResolvedValue({ success: true, data: [] } as never)
    renderWithIntl(<GraduationPathsPage />)
    expect(await screen.findByText('0 graduation paths found')).toBeInTheDocument()
  })
})
