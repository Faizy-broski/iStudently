import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/schools', () => ({ getAuthToken: vi.fn() }))
vi.mock('@/lib/device-id', () => ({ getDeviceId: vi.fn(() => 'device-1234') }))

import { getAuthToken } from '@/lib/api/schools'
import { getDeviceId } from '@/lib/device-id'
import {
  LabBetaError, LabDeviceLimitError, LabNotInstalledError, fetchLabCatalog, fetchLabLink, getLabDeviceLimit, getLabSchoolAccess,
  isLabCode, labFavourites, labLangFromLocale, labRecent, normalizeLabText, readStoredLabLang, releaseMyLabDevice, removeLabSchoolDevice,
  resetLabUserDevices, setLabDeviceLimit, setLabSchoolAccess, storeLabLang,
} from './jahbadh-lab'

const fetchMock = vi.fn()
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(getAuthToken).mockResolvedValue('tok')
  vi.mocked(getDeviceId).mockReturnValue('device-1234')
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('pure helpers', () => {
  it('isLabCode accepts only file-name safe codes', () => {
    expect(isLabCode('PHY-01_a')).toBe(true)
    for (const bad of ['', '-x', '../etc', 'a/b', 'a b', 'a.html', 'x'.repeat(65), 5, null, undefined]) expect(isLabCode(bad)).toBe(false)
  })
  it('labLangFromLocale maps site locale to lab lang, defaulting to en', () => {
    expect(labLangFromLocale('ar')).toBe('ar')
    expect(labLangFromLocale('fr-CA')).toBe('fr')
    expect(labLangFromLocale('EN-us')).toBe('en')
    expect(labLangFromLocale('de')).toBe('en')
  })
  it('normalizeLabText folds case, tashkeel, tatweel, hamza-less forms and digits', () => {
    expect(normalizeLabText('Électricité')).toBe('electricite')
    expect(normalizeLabText('مَدْرَسَة')).toBe('مدرسه')
    expect(normalizeLabText('كـتاب')).toBe('كتاب')
    expect(normalizeLabText('موسى')).toBe('موسي')
    expect(normalizeLabText('تجربة ١٢٣ ۴۵')).toBe('تجربه 123 45')
  })
})

describe('local storage', () => {
  it('favourites toggle adds first, removes, and persists', () => {
    expect(labFavourites.toggle('A1')).toEqual(['A1'])
    expect(labFavourites.toggle('B2')).toEqual(['B2', 'A1'])
    expect(labFavourites.list()).toEqual(['B2', 'A1'])
    expect(labFavourites.toggle('A1')).toEqual(['B2'])
  })
  it('ignores corrupt or hostile stored values', () => {
    localStorage.setItem('jlab-favs', '{not json')
    expect(labFavourites.list()).toEqual([])
    localStorage.setItem('jlab-favs', JSON.stringify(['ok', '../bad', 5]))
    expect(labFavourites.list()).toEqual(['ok'])
  })
  it('recent moves to front, dedupes, caps at 12 and clears', () => {
    for (let i = 0; i < 15; i++) labRecent.push(`C${i}`)
    expect(labRecent.list()).toHaveLength(12)
    expect(labRecent.list()[0]).toBe('C14')
    labRecent.push('C10')
    expect(labRecent.list()[0]).toBe('C10')
    expect(labRecent.list().filter((c) => c === 'C10')).toHaveLength(1)
    labRecent.clear()
    expect(labRecent.list()).toEqual([])
  })
  it('does not throw when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    expect(labFavourites.list()).toEqual([])
    expect(() => labFavourites.toggle('A1')).not.toThrow()
    expect(() => labRecent.push('A1')).not.toThrow()
    expect(readStoredLabLang()).toBeNull()
    expect(() => storeLabLang('fr')).not.toThrow()
  })
  it('stored language only accepts ar/en/fr', () => {
    storeLabLang('fr')
    expect(readStoredLabLang()).toBe('fr')
    localStorage.setItem('jlab-lang', 'xx')
    expect(readStoredLabLang()).toBeNull()
  })
})

describe('fetchLabLink', () => {
  it('sends Authorization and X-Device-Id and returns the signed url', async () => {
    fetchMock.mockResolvedValue(json(200, { data: { url: 'https://lab/x.html?sig=1' } }))
    await expect(fetchLabLink('X.html', 'fr')).resolves.toBe('https://lab/x.html?sig=1')
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('/jahbadh-lab/link?file=X.html&lang=fr')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Device-Id': 'device-1234' })
  })
  it('omits X-Device-Id when there is none and lang when not given', async () => {
    vi.mocked(getDeviceId).mockReturnValue('')
    fetchMock.mockResolvedValue(json(200, { data: { url: 'u' } }))
    await fetchLabLink('catalog.json')
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).not.toContain('lang=')
    expect(init.headers).not.toHaveProperty('X-Device-Id')
  })
  it('requires a token', async () => {
    vi.mocked(getAuthToken).mockResolvedValue(null)
    await expect(fetchLabLink('a.html')).rejects.toThrow('Authentication required')
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('maps 403 to LabBetaError', async () => {
    fetchMock.mockResolvedValue(json(403, { code: 'LAB_BETA' }))
    await expect(fetchLabLink('a.html')).rejects.toBeInstanceOf(LabBetaError)
  })
  it.each(['LAB_DEVICE_LIMIT', 'LAB_DEVICE_ID_REQUIRED'])('maps 409 %s to LabDeviceLimitError with data', async (code) => {
    const devices = [{ id: 'd1', label: 'Mac', platform: 'web', first_seen_at: 'a', last_seen_at: 'b' }]
    fetchMock.mockResolvedValue(json(409, { code, data: { limit: 2, devices } }))
    const err = await fetchLabLink('a.html').catch((e) => e)
    expect(err).toBeInstanceOf(LabDeviceLimitError)
    expect(err.data).toEqual({ limit: 2, devices })
  })
  it('defaults missing 409 data', async () => {
    fetchMock.mockResolvedValue(json(409, { code: 'LAB_DEVICE_LIMIT' }))
    const err = await fetchLabLink('a.html').catch((e) => e)
    expect(err.data).toEqual({ limit: null, devices: [] })
  })
  it('other errors use the server message, a fallback, or reject a missing url', async () => {
    fetchMock.mockResolvedValueOnce(json(500, { error: 'boom' }))
    await expect(fetchLabLink('a.html')).rejects.toThrow('boom')
    fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 502 }))
    await expect(fetchLabLink('a.html')).rejects.toThrow('Lab link request failed (502)')
    fetchMock.mockResolvedValueOnce(json(409, { code: 'OTHER', error: 'nope' }))
    await expect(fetchLabLink('a.html')).rejects.toThrow('nope')
    fetchMock.mockResolvedValueOnce(json(200, { data: {} }))
    await expect(fetchLabLink('a.html')).rejects.toThrow()
  })
})

describe('fetchLabCatalog', () => {
  const catalog = { version: 1, experiments: [], subjects: [], groups: [], levels: [] }
  const link = () => json(200, { data: { url: 'https://lab/catalog.json?s=1' } })

  it('returns a valid catalog', async () => {
    fetchMock.mockResolvedValueOnce(link()).mockResolvedValueOnce(json(200, catalog))
    await expect(fetchLabCatalog()).resolves.toEqual(catalog)
    expect(fetchMock.mock.calls[1][0]).toBe('https://lab/catalog.json?s=1')
  })
  it('404 -> LabNotInstalledError', async () => {
    fetchMock.mockResolvedValueOnce(link()).mockResolvedValueOnce(new Response('', { status: 404 }))
    await expect(fetchLabCatalog()).rejects.toBeInstanceOf(LabNotInstalledError)
  })
  it('HTML body or wrong shape -> LabNotInstalledError', async () => {
    fetchMock.mockResolvedValueOnce(link()).mockResolvedValueOnce(new Response('<html></html>', { status: 200 }))
    await expect(fetchLabCatalog()).rejects.toBeInstanceOf(LabNotInstalledError)
    fetchMock.mockResolvedValueOnce(link()).mockResolvedValueOnce(json(200, { version: 2 }))
    await expect(fetchLabCatalog()).rejects.toBeInstanceOf(LabNotInstalledError)
  })
  it('other statuses and network failures are plain errors', async () => {
    fetchMock.mockResolvedValueOnce(link()).mockResolvedValueOnce(new Response('', { status: 500 }))
    await expect(fetchLabCatalog()).rejects.toThrow('Lab catalog request failed (500)')
    fetchMock.mockResolvedValueOnce(link()).mockRejectedValueOnce(new TypeError('x'))
    await expect(fetchLabCatalog()).rejects.toThrow('Could not reach the lab server')
  })
  it('propagates LabBetaError from the link step', async () => {
    fetchMock.mockResolvedValueOnce(json(403, {}))
    await expect(fetchLabCatalog()).rejects.toBeInstanceOf(LabBetaError)
  })
})

describe('super admin helpers', () => {
  it('getLabSchoolAccess reads enabled, reports errors, needs a token', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: { enabled: true } }))
    await expect(getLabSchoolAccess('s 1')).resolves.toEqual({ ok: true, enabled: true })
    expect(String(fetchMock.mock.calls[0][0])).toContain('school_id=s%201')
    fetchMock.mockResolvedValueOnce(json(403, { error: 'Forbidden' }))
    await expect(getLabSchoolAccess('s')).resolves.toEqual({ ok: false, enabled: false, error: 'Forbidden' })
    vi.mocked(getAuthToken).mockResolvedValue(null)
    await expect(getLabSchoolAccess('s')).resolves.toMatchObject({ ok: false })
  })
  it('setLabSchoolAccess PUTs JSON and surfaces the code', async () => {
    fetchMock.mockResolvedValueOnce(json(200, {}))
    await expect(setLabSchoolAccess('s1', true)).resolves.toEqual({ ok: true })
    const [, init] = fetchMock.mock.calls[0]
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body)).toEqual({ school_id: 's1', enabled: true })
    expect(init.headers.Authorization).toBe('Bearer tok')
    fetchMock.mockResolvedValueOnce(json(503, { code: 'not_migrated', error: 'x' }))
    await expect(setLabSchoolAccess('s1', false)).resolves.toEqual({ ok: false, code: 'not_migrated', error: 'x' })
  })
  it('device helpers use the right verbs/paths and encode ids', async () => {
    fetchMock.mockImplementation(async () => json(200, { data: { limit: 3, school_id: 's1' } }))
    await getLabDeviceLimit('s1')
    await setLabDeviceLimit('s1', null)
    await releaseMyLabDevice('a/b')
    await removeLabSchoolDevice('d1')
    await resetLabUserDevices('p 1', 's1')
    const calls = fetchMock.mock.calls.map(([u, i]) => [i?.method ?? 'GET', String(u).replace(/^.*\/jahbadh-lab/, '')])
    expect(calls).toEqual([
      ['GET', '/device-limit?school_id=s1'],
      ['PUT', '/device-limit'],
      ['DELETE', '/my-devices/a%2Fb'],
      ['DELETE', '/devices/d1'],
      ['DELETE', '/devices/user/p%201?school_id=s1'],
    ])
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ school_id: 's1', limit: null })
    expect(fetchMock.mock.calls[1][1].headers['Content-Type']).toBe('application/json')
    expect(fetchMock.mock.calls[0][1].headers['X-Device-Id']).toBe('device-1234')
  })
  it('labRequest turns failures into results, never throws', async () => {
    fetchMock.mockResolvedValueOnce(json(400, { code: 'bad', error: 'Bad limit' }))
    await expect(setLabDeviceLimit('s', 99)).resolves.toEqual({ ok: false, code: 'bad', error: 'Bad limit' })
    fetchMock.mockRejectedValueOnce(new TypeError('offline'))
    await expect(getLabDeviceLimit('s')).resolves.toMatchObject({ ok: false, error: expect.stringContaining('Network') })
  })
})
