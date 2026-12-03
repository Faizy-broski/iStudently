import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/lib/jahbadh-lab', async (orig) => ({
  ...(await orig<typeof import('@/lib/jahbadh-lab')>()),
  getLabSchoolAccess: vi.fn(), setLabSchoolAccess: vi.fn(), getLabDeviceLimit: vi.fn(), setLabDeviceLimit: vi.fn(),
  getLabSchoolDevices: vi.fn(), removeLabSchoolDevice: vi.fn(), resetLabUserDevices: vi.fn(),
}))

import { toast } from 'sonner'
import * as lab from '@/lib/jahbadh-lab'
import { renderWithIntl } from '@/test/render'
import { SchoolJahbadhLabButton } from './SchoolJahbadhLabButton'

const d = (id: string, profile_id: string, name: string) => ({
  id, profile_id, user_name: name, role: 'student', label: `Dev ${id}`, platform: 'web', first_seen_at: '2026-01-01T00:00:00Z', last_seen_at: '2026-01-02T00:00:00Z',
})

async function openDialog() {
  renderWithIntl(<SchoolJahbadhLabButton schoolId="s1" schoolName="Alpha School" />)
  await userEvent.click(screen.getByRole('button', { name: /Jahbadh Lab access/ }))
  await screen.findByText('Jahbadh Lab: Alpha School')
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(lab.getLabSchoolAccess).mockResolvedValue({ ok: true, enabled: false })
  vi.mocked(lab.getLabDeviceLimit).mockResolvedValue({ ok: true, data: { school_id: 's1', limit: 3 } })
  vi.mocked(lab.getLabSchoolDevices).mockResolvedValue({ ok: true, data: [d('d1', 'p1', 'Amal'), d('d2', 'p1', 'Amal'), d('d3', 'p2', 'Bilal')] })
  vi.mocked(lab.setLabSchoolAccess).mockResolvedValue({ ok: true })
  vi.mocked(lab.setLabDeviceLimit).mockResolvedValue({ ok: true })
  vi.mocked(lab.removeLabSchoolDevice).mockResolvedValue({ ok: true })
  vi.mocked(lab.resetLabUserDevices).mockResolvedValue({ ok: true })
})

describe('SchoolJahbadhLabButton', () => {
  it('loads nothing until opened, then loads access, limit and devices for the school', async () => {
    renderWithIntl(<SchoolJahbadhLabButton schoolId="s1" schoolName="Alpha School" />)
    expect(lab.getLabSchoolAccess).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: /Jahbadh Lab access/ }))
    expect(await screen.findByLabelText('Devices per user')).toHaveValue(3)
    expect(lab.getLabSchoolAccess).toHaveBeenCalledWith('s1')
    expect(lab.getLabDeviceLimit).toHaveBeenCalledWith('s1')
    expect(lab.getLabSchoolDevices).toHaveBeenCalledWith('s1')
    expect(screen.getByText('Registered devices (3)')).toBeInTheDocument()
    expect(screen.getByText('Amal')).toBeInTheDocument()
    expect(screen.getByText('Bilal')).toBeInTheDocument()
    expect(screen.getByRole('switch')).not.toBeChecked()
  })
  it('toggling the switch saves access and shows a toast', async () => {
    await openDialog()
    await userEvent.click(await screen.findByRole('switch'))
    expect(lab.setLabSchoolAccess).toHaveBeenCalledWith('s1', true)
    await waitFor(() => expect(screen.getByRole('switch')).toBeChecked())
    expect(toast.success).toHaveBeenCalledWith('Jahbadh Lab is on for this school')
  })
  it('a failed toggle leaves the switch off and shows the migration hint', async () => {
    vi.mocked(lab.setLabSchoolAccess).mockResolvedValue({ ok: false, code: 'not_migrated' })
    await openDialog()
    await userEvent.click(await screen.findByRole('switch'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Run backend/migrations/jahbadh_lab_access.sql first.'))
    expect(screen.getByRole('switch')).not.toBeChecked()
  })
  it('saves a valid limit, and blank means unlimited (null)', async () => {
    await openDialog()
    const input = await screen.findByLabelText('Devices per user')
    await userEvent.clear(input)
    await userEvent.type(input, '5')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(lab.setLabDeviceLimit).toHaveBeenLastCalledWith('s1', 5)
    await userEvent.clear(input)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(lab.setLabDeviceLimit).toHaveBeenLastCalledWith('s1', null)
  })
  it.each(['0', '21', '2.5'])('rejects limit %s: Save disabled, no request', async (bad) => {
    await openDialog()
    const input = await screen.findByLabelText('Devices per user')
    await userEvent.clear(input)
    await userEvent.type(input, bad)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByText('Enter a whole number from 1 to 20, or leave blank.')).toBeInTheDocument()
    expect(lab.setLabDeviceLimit).not.toHaveBeenCalled()
  })
  it('accepts the bounds 1 and 20', async () => {
    await openDialog()
    const input = await screen.findByLabelText('Devices per user')
    for (const v of ['1', '20']) {
      await userEvent.clear(input)
      await userEvent.type(input, v)
      expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    }
  })
  it('removes a single device', async () => {
    await openDialog()
    await screen.findByText('Registered devices (3)')
    await userEvent.click(screen.getAllByRole('button', { name: 'Remove device' })[0])
    expect(lab.removeLabSchoolDevice).toHaveBeenCalledWith('d1')
    await waitFor(() => expect(screen.queryByText('Dev d1')).not.toBeInTheDocument())
    expect(screen.getByText('Dev d2')).toBeInTheDocument()
  })
  it('resets a user only after confirmation and drops all of their devices', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    await openDialog()
    await screen.findByText('Registered devices (3)')
    confirm.mockReturnValueOnce(false)
    await userEvent.click(screen.getAllByRole('button', { name: 'Reset user' })[0])
    expect(lab.resetLabUserDevices).not.toHaveBeenCalled()
    confirm.mockReturnValueOnce(true)
    await userEvent.click(screen.getAllByRole('button', { name: 'Reset user' })[0])
    expect(lab.resetLabUserDevices).toHaveBeenCalledWith('p1', 's1')
    await waitFor(() => expect(screen.queryByText('Amal')).not.toBeInTheDocument())
    expect(screen.getByText('Bilal')).toBeInTheDocument()
  })
  it('shows the migration notice when device endpoints are not ready, keeping the switch', async () => {
    vi.mocked(lab.getLabDeviceLimit).mockResolvedValue({ ok: false, code: 'not_migrated' })
    vi.mocked(lab.getLabSchoolDevices).mockResolvedValue({ ok: false, code: 'not_migrated' })
    await openDialog()
    expect(await screen.findByRole('switch')).toBeInTheDocument()
    expect(screen.getByText(/Device limits aren't set up yet/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Devices per user')).not.toBeInTheDocument()
  })
  it('shows a load error with retry when access fails', async () => {
    vi.mocked(lab.getLabSchoolAccess).mockResolvedValueOnce({ ok: false, enabled: false, error: 'Forbidden' })
    await openDialog()
    expect(await screen.findByText('Forbidden')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(await screen.findByRole('switch')).toBeInTheDocument()
  })
})
