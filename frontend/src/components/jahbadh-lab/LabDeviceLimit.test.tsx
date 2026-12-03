import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/lib/jahbadh-lab', async (orig) => ({ ...(await orig<typeof import('@/lib/jahbadh-lab')>()), releaseMyLabDevice: vi.fn() }))

import { toast } from 'sonner'
import { releaseMyLabDevice, type LabDevice } from '@/lib/jahbadh-lab'
import { renderWithIntl } from '@/test/render'
import LabDeviceLimit from './LabDeviceLimit'

const dev = (id: string, extra: Partial<LabDevice> = {}): LabDevice => ({
  id, label: `Laptop ${id}`, platform: 'web', first_seen_at: '2026-01-01T00:00:00Z', last_seen_at: '2026-01-02T10:00:00Z', ...extra,
})

beforeEach(() => vi.clearAllMocks())

describe('LabDeviceLimit', () => {
  it('renders the limit text and every device, marking the current one', () => {
    renderWithIntl(<LabDeviceLimit data={{ limit: 2, devices: [dev('a'), dev('b', { is_current: true })] }} onRetry={vi.fn()} />)
    expect(screen.getByText('Device limit reached')).toBeInTheDocument()
    expect(screen.getByText(/up to 2 devices/)).toBeInTheDocument()
    expect(screen.getByText('Laptop a')).toBeInTheDocument()
    expect(screen.getByText('Laptop b')).toBeInTheDocument()
    expect(screen.getAllByText('This device')).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Release' })).toHaveLength(2)
  })
  it('uses the no-limit text and empty state', () => {
    renderWithIntl(<LabDeviceLimit data={{ limit: null, devices: [] }} onRetry={vi.fn()} />)
    expect(screen.getByText(/maximum number of devices/)).toBeInTheDocument()
    expect(screen.getByText('No registered devices were returned. Try again.')).toBeInTheDocument()
  })
  it('release calls the API, removes the row and retries', async () => {
    vi.mocked(releaseMyLabDevice).mockResolvedValue({ ok: true })
    const onRetry = vi.fn()
    renderWithIntl(<LabDeviceLimit data={{ limit: 1, devices: [dev('a'), dev('b')] }} onRetry={onRetry} />)
    await userEvent.click(screen.getAllByRole('button', { name: 'Release' })[0])
    expect(releaseMyLabDevice).toHaveBeenCalledWith('a')
    await waitFor(() => expect(screen.queryByText('Laptop a')).not.toBeInTheDocument())
    expect(screen.getByText('Laptop b')).toBeInTheDocument()
    expect(toast.success).toHaveBeenCalledWith('Device released')
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
  it('a failed release keeps the row, shows the error and does not retry', async () => {
    vi.mocked(releaseMyLabDevice).mockResolvedValue({ ok: false, error: 'Nope' })
    const onRetry = vi.fn()
    renderWithIntl(<LabDeviceLimit data={{ limit: 1, devices: [dev('a')] }} onRetry={onRetry} />)
    await userEvent.click(screen.getByRole('button', { name: 'Release' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Nope'))
    expect(screen.getByText('Laptop a')).toBeInTheDocument()
    expect(onRetry).not.toHaveBeenCalled()
  })
  it('"Try again" calls onRetry', async () => {
    const onRetry = vi.fn()
    renderWithIntl(<LabDeviceLimit data={{ limit: 1, devices: [] }} onRetry={onRetry} />)
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(onRetry).toHaveBeenCalled()
  })
})
