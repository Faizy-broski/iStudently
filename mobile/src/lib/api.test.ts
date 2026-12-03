import { beforeEach, describe, expect, it, vi } from 'vitest'

const sb = vi.hoisted(() => ({ token: 'tok' as string | null, signOut: vi.fn(async () => {}) }))
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '9.9.9' } } }))
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }))
vi.mock('@/i18n', () => ({ default: { language: 'ar' } }))
vi.mock('./env', () => ({ env: { apiUrl: 'https://api.test/api' } }))
vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: sb.token ? { access_token: sb.token } : null } }), signOut: sb.signOut } },
}))

import { api, onAccountGate } from './api'

const fetchMock = vi.fn()
beforeEach(() => {
  sb.token = 'tok'
  sb.signOut.mockClear()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

describe('mobile api client', () => {
  it('injects bearer token, app version and language headers', async () => {
    fetchMock.mockResolvedValue(json(200, { success: true, data: 1 }))
    const r = await api.get('/auth/me')
    expect(r.success).toBe(true)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.test/api/auth/me')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok', 'X-App-Version': '9.9.9', 'Accept-Language': 'ar' })
  })
  it('returns AUTH_REQUIRED without a session and never calls the network', async () => {
    sb.token = null
    expect(await api.get('/x')).toMatchObject({ success: false, code: 'AUTH_REQUIRED' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('401 signs out locally and reports SESSION_EXPIRED', async () => {
    fetchMock.mockResolvedValue(json(401, { error: 'no' }))
    expect(await api.get('/x')).toMatchObject({ success: false, code: 'SESSION_EXPIRED', status: 401 })
    expect(sb.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })
  it('notifies account-gate listeners (and stops after unsubscribe)', async () => {
    const l = vi.fn()
    const off = onAccountGate(l)
    fetchMock.mockResolvedValue(json(403, { code: 'SCHOOL_SUSPENDED', error: 'Suspended' }))
    await api.get('/x')
    expect(l).toHaveBeenCalledWith('SCHOOL_SUSPENDED', 'Suspended')
    off()
    await api.get('/x')
    expect(l).toHaveBeenCalledTimes(1)
  })
  it('maps server errors, 503 as retryable, and network failures', async () => {
    fetchMock.mockResolvedValueOnce(json(503, { error: 'down' }))
    expect(await api.get('/x')).toMatchObject({ success: false, error: 'down', retryable: true, status: 503 })
    fetchMock.mockResolvedValueOnce(json(400, { message: 'bad input' }))
    expect(await api.get('/x')).toMatchObject({ error: 'bad input', retryable: false })
    fetchMock.mockRejectedValueOnce(new TypeError('fail'))
    expect(await api.get('/x')).toMatchObject({ code: 'NETWORK_ERROR', retryable: true })
  })
})
