import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'

const catalogState = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('@/hooks/useLabCatalog', () => ({ useLabCatalog: () => catalogState.value }))
vi.mock('@/lib/jahbadh-lab', async (orig) => ({ ...(await orig<typeof import('@/lib/jahbadh-lab')>()), fetchLabLink: vi.fn(), releaseMyLabDevice: vi.fn() }))

import { fetchLabLink, LabBetaError, LabDeviceLimitError } from '@/lib/jahbadh-lab'
import { renderWithIntl } from '@/test/render'
import LabPlayer from './LabPlayer'

const experiment = { code: 'PHY-01', ar: 'تجربة', en: 'Pendulum', fr: 'Pendule' }
const ready = () => {
  catalogState.value = { catalog: { version: 1, experiments: [experiment], subjects: [], groups: [], levels: [] }, isLoading: false, notInstalled: false, beta: false, error: null, retry: vi.fn() }
}

beforeEach(() => { vi.clearAllMocks(); ready() })

describe('LabPlayer', () => {
  it('renders the iframe with the signed src and a locked-down sandbox', async () => {
    vi.mocked(fetchLabLink).mockResolvedValue('https://lab.example/PHY-01.html?sig=abc')
    const { container } = renderWithIntl(<LabPlayer role="student" code="PHY-01" />)
    await waitFor(() => expect(container.querySelector('iframe')).not.toBeNull())
    const frame = container.querySelector('iframe')!
    expect(frame).toHaveAttribute('src', 'https://lab.example/PHY-01.html?sig=abc')
    expect(fetchLabLink).toHaveBeenCalledWith('PHY-01.html', 'en')
    const sandbox = frame.getAttribute('sandbox') ?? ''
    expect(sandbox).toContain('allow-scripts')
    for (const banned of ['allow-downloads', 'allow-popups', 'allow-top-navigation']) expect(sandbox).not.toContain(banned)
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(screen.getByText('Pendulum')).toBeInTheDocument()
  })
  it('has no open-in-new-tab / download link, only the back link', async () => {
    vi.mocked(fetchLabLink).mockResolvedValue('https://lab.example/PHY-01.html?sig=abc')
    const { container } = renderWithIntl(<LabPlayer role="teacher" code="PHY-01" />)
    await waitFor(() => expect(container.querySelector('iframe')).not.toBeNull())
    const links = Array.from(container.querySelectorAll('a'))
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/teacher/resources/jahbadh-lab'])
    expect(container.querySelector('a[target="_blank"], a[download]')).toBeNull()
    expect(container.querySelectorAll('[href*="lab.example"]')).toHaveLength(0)
  })
  it('shows the beta notice when the catalog is refused (LabBetaError)', () => {
    catalogState.value = { ...catalogState.value, catalog: null, beta: true }
    vi.mocked(fetchLabLink).mockRejectedValue(new LabBetaError())
    const { container } = renderWithIntl(<LabPlayer role="student" code="PHY-01" />)
    expect(screen.getByText('Jahbadh Lab is in testing')).toBeInTheDocument()
    expect(container.querySelector('iframe')).toBeNull()
  })
  it('shows the device-limit screen on LabDeviceLimitError, without an iframe', async () => {
    vi.mocked(fetchLabLink).mockRejectedValue(new LabDeviceLimitError({ limit: 1, devices: [{ id: 'd1', label: 'Old phone', platform: 'android', first_seen_at: '2026-01-01T00:00:00Z', last_seen_at: '2026-01-01T00:00:00Z' }] }))
    const { container } = renderWithIntl(<LabPlayer role="student" code="PHY-01" />)
    expect(await screen.findByText('Device limit reached')).toBeInTheDocument()
    expect(screen.getByText('Old phone')).toBeInTheDocument()
    expect(container.querySelector('iframe')).toBeNull()
  })
  it('rejects an invalid code without calling the server', () => {
    const { container } = renderWithIntl(<LabPlayer role="student" code="../etc/passwd" />)
    expect(fetchLabLink).not.toHaveBeenCalled()
    expect(container.querySelector('iframe')).toBeNull()
    expect(screen.getByRole('link')).toHaveAttribute('href', '/student/resources/jahbadh-lab')
  })
  it('shows not-found for a code missing from the catalog', () => {
    vi.mocked(fetchLabLink).mockResolvedValue('https://x/y')
    const { container } = renderWithIntl(<LabPlayer role="student" code="NOPE-1" />)
    expect(container.querySelector('iframe')).toBeNull()
    expect(screen.getByRole('link')).toBeInTheDocument()
  })
})
