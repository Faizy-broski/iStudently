import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
const auth = vi.hoisted(() => ({ value: ({ profile: { id: 'p1', role: 'admin', school_id: 's1' } }) }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))
vi.mock('@/context/CampusContext', () => ({ useCampus: () => ({ selectedCampus: { id: 'c1' } }) }))
vi.mock('@/hooks/useStaffDesignations', () => ({ useStaffDesignations: () => ({ designations: [], isLoading: false }) }))
vi.mock('@/hooks/useSchoolSettings', () => ({ useSchoolSettings: () => ({ currencySymbol: '$' }) }))
vi.mock('@/lib/api/staff', () => ({ createStaff: vi.fn() }))
vi.mock('@/lib/api/user-profiles', () => ({ cloneRoleForStaff: vi.fn(), getRoles: vi.fn().mockResolvedValue({ success: true, data: [] }), listRoles: vi.fn().mockResolvedValue({ success: true, data: [] }) }))
vi.mock('@/lib/api/custom-fields', () => ({ getFieldDefinitions: vi.fn() }))
vi.mock('@/lib/utils/field-ordering', () => ({ getFieldOrders: vi.fn() }))
vi.mock('@/components/shared/PermissionsSelect', () => ({ PermissionsSelect: () => <div data-testid="permissions" /> }))
vi.mock('@/components/ui/staff-photo-upload', () => ({ StaffPhotoUpload: () => <div data-testid="photo-upload" /> }))

import { getFieldDefinitions } from '@/lib/api/custom-fields'
import { getFieldOrders } from '@/lib/utils/field-ordering'
import { renderWithIntl } from '@/test/render'
import AddStaffPage from './page'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getFieldDefinitions).mockResolvedValue({ success: true, data: [] } as never)
  vi.mocked(getFieldOrders).mockResolvedValue({ success: true, data: [] } as never)
})

describe('AddStaffPage', () => {
  it('mounts with the heading and personal section, loading campus custom fields', async () => {
    renderWithIntl(<AddStaffPage />)
    expect(screen.getByRole('heading', { name: 'Add New Staff Member' })).toBeInTheDocument()
    expect(screen.getByText('Onboard non-teaching staff and librarians')).toBeInTheDocument()
    await waitFor(() => expect(getFieldDefinitions).toHaveBeenCalledWith('staff', 'c1'))
  })
  it('typing a name fills the form without crashing', async () => {
    renderWithIntl(<AddStaffPage />)
    await waitFor(() => expect(getFieldDefinitions).toHaveBeenCalled())
    const first = screen.getByPlaceholderText('e.g. John')
    await userEvent.type(first, 'Sara')
    expect(first).toHaveValue('Sara')
  })
})
