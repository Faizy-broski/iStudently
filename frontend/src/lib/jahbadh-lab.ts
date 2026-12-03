import type { LabCatalog, LabExperiment, LabLang } from '@/types'
import { API_URL } from '@/config/api'
import { getAuthToken } from '@/lib/api/schools'
import { getDeviceId } from '@/lib/device-id'

/**
 * Jahbadh Lab: ~1,800 self-contained HTML experiments served as static files from the server
 * on https://lab.istudent.ly (NOT part of the repo; see docs/jahbadh/lab-hosting.md). Web only, not in the app. The catalog is `${LAB_BASE}/catalog.json`,
 * an experiment opens at `${LAB_BASE}/<CODE>.html?lang=<ar|en|fr>`.
 */
export const LAB_BASE = (process.env.NEXT_PUBLIC_LAB_BASE_URL || 'https://lab.istudent.ly').replace(/\/+$/, '')

export const LAB_LANGS: readonly LabLang[] = ['ar', 'en', 'fr']

// Same localStorage keys the labs themselves use, so favourites / recent / language are shared
// with the experiment pages when the files are served from this origin.
const FAVS_KEY = 'jlab-favs'
const RECENT_KEY = 'jlab-recent'
const LANG_KEY = 'jlab-lang'

const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

/** Codes go into URLs: only the file-name charset is accepted. */
export function isLabCode(value: unknown): value is string {
  return typeof value === 'string' && CODE_RE.test(value)
}

export function isLabLang(value: unknown): value is LabLang {
  return value === 'ar' || value === 'en' || value === 'fr'
}

/** The lab is in testing: the server refuses accounts that are not on the beta list. */
export class LabBetaError extends Error {
  constructor() {
    super('Jahbadh Lab is in testing and not available for this account yet')
    this.name = 'LabBetaError'
  }
}

export interface LabDevice {
  id: string
  label: string | null
  platform: string | null
  first_seen_at: string
  last_seen_at: string
  is_current?: boolean
}

export interface LabDeviceLimitData {
  limit: number | null
  devices: LabDevice[]
}

/** This account already uses the lab on the maximum number of devices (super admin sets the limit per school). */
export class LabDeviceLimitError extends Error {
  data: LabDeviceLimitData
  constructor(data: LabDeviceLimitData) {
    super('Jahbadh Lab device limit reached')
    this.name = 'LabDeviceLimitError'
    this.data = data
  }
}

/**
 * Files are only served with a link the backend signs (5 minutes, tied to the file): there is no
 * public or shareable address, and nothing here offers a download. Opening an experiment registers
 * this browser (`X-Device-Id`) against the school's device limit.
 */
export async function fetchLabLink(file: string, lang?: LabLang): Promise<string> {
  const token = await getAuthToken()
  if (!token) throw new Error('Authentication required')
  const q = new URLSearchParams({ file })
  if (lang) q.set('lang', lang)
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  const deviceId = getDeviceId()
  if (deviceId) headers['X-Device-Id'] = deviceId
  const res = await fetch(`${API_URL}/jahbadh-lab/link?${q.toString()}`, { headers })
  if (res.status === 403) throw new LabBetaError()
  const body = await res.json().catch(() => null)
  if (res.status === 409 && (body?.code === 'LAB_DEVICE_LIMIT' || body?.code === 'LAB_DEVICE_ID_REQUIRED')) {
    throw new LabDeviceLimitError({ limit: body?.data?.limit ?? null, devices: body?.data?.devices ?? [] })
  }
  if (!res.ok || !body?.data?.url) throw new Error(body?.error || `Lab link request failed (${res.status})`)
  return body.data.url as string
}

/** Site language to lab language (the lab has ar / en / fr). */
export function labLangFromLocale(locale: string): LabLang {
  const l = locale.slice(0, 2).toLowerCase()
  return isLabLang(l) ? l : 'en'
}

export function labName(e: Pick<LabExperiment, 'ar' | 'en' | 'fr'>, lang: LabLang): string {
  return e[lang] || e.en || e.ar || e.fr
}

/** Drops the "Subject · " prefix of a group label ("Physics · Electricity" becomes "Electricity"). */
export function labShortGroup(text: string): string {
  return text.includes(' · ') ? text.split(' · ').slice(1).join(' · ') : text
}

/** Search text: lower case, no accents, tashkeel or tatweel, one form of hamza / taa marbuta / alif maqsura, ASCII digits. */
export function normalizeLabText(input: string): string {
  return String(input ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ًͯ-ٰٟـ]/g, '')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0))
}

// ---- catalog ---------------------------------------------------------------------------------------

/** The lab files (or their catalog) are not on this server. */
export class LabNotInstalledError extends Error {
  constructor() {
    super('Jahbadh Lab files are not installed on this server')
    this.name = 'LabNotInstalledError'
  }
}

function isCatalog(value: unknown): value is LabCatalog {
  const c = value as Partial<LabCatalog> | null
  return !!c && c.version === 1 && Array.isArray(c.experiments) && Array.isArray(c.subjects) && Array.isArray(c.groups) && Array.isArray(c.levels)
}

export async function fetchLabCatalog(): Promise<LabCatalog> {
  const url = await fetchLabLink('catalog.json')
  let res: Response
  try {
    res = await fetch(url, { cache: 'no-store' })
  } catch {
    throw new Error('Could not reach the lab server')
  }
  if (res.status === 404) throw new LabNotInstalledError()
  if (!res.ok) throw new Error(`Lab catalog request failed (${res.status})`)
  let body: unknown
  try {
    body = await res.json()
  } catch {
    // an HTML page instead of JSON means the static folder is not mounted at this path
    throw new LabNotInstalledError()
  }
  if (!isCatalog(body)) throw new LabNotInstalledError()
  return body
}

// ---- local storage (favourites, recent, language) -------------------------------------------------

function readList(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && CODE_RE.test(x)) : []
  } catch {
    return []
  }
}

function writeList(key: string, list: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list))
  } catch {
    // private mode / blocked storage: the lists just do not persist
  }
}

export const labFavourites = {
  list: () => readList(FAVS_KEY),
  /** Adds or removes the code; returns the new list. */
  toggle(code: string): string[] {
    const list = readList(FAVS_KEY)
    const i = list.indexOf(code)
    if (i >= 0) list.splice(i, 1)
    else list.unshift(code)
    writeList(FAVS_KEY, list)
    return list
  },
}

export const labRecent = {
  list: () => readList(RECENT_KEY),
  push(code: string): string[] {
    const list = [code, ...readList(RECENT_KEY).filter((c) => c !== code)].slice(0, 12)
    writeList(RECENT_KEY, list)
    return list
  },
  clear() {
    writeList(RECENT_KEY, [])
  },
}

export function readStoredLabLang(): LabLang | null {
  try {
    const v = localStorage.getItem(LANG_KEY)
    return isLabLang(v) ? v : null
  } catch {
    return null
  }
}

export function storeLabLang(lang: LabLang) {
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {
    // ignore
  }
}

export const LAB_STORAGE_KEYS = [FAVS_KEY, RECENT_KEY, LANG_KEY]

// ---- super admin: per-school testing access ---------------------------------------------------------

export async function getLabSchoolAccess(schoolId: string): Promise<{ ok: boolean; enabled: boolean; error?: string }> {
  const token = await getAuthToken()
  if (!token) return { ok: false, enabled: false, error: 'Authentication required' }
  const res = await fetch(`${API_URL}/jahbadh-lab/school-access?school_id=${encodeURIComponent(schoolId)}`, { headers: { Authorization: `Bearer ${token}` } })
  const body = await res.json().catch(() => null)
  if (!res.ok) return { ok: false, enabled: false, error: body?.error || `Request failed (${res.status})` }
  return { ok: true, enabled: body?.data?.enabled === true }
}

export async function setLabSchoolAccess(schoolId: string, enabled: boolean): Promise<{ ok: boolean; code?: string; error?: string }> {
  const token = await getAuthToken()
  if (!token) return { ok: false, error: 'Authentication required' }
  const res = await fetch(`${API_URL}/jahbadh-lab/school-access`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ school_id: schoolId, enabled }),
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) return { ok: false, code: body?.code, error: body?.error || `Request failed (${res.status})` }
  return { ok: true }
}

// ---- devices: the user's own and the super admin's per-school view -------------------------------------

export interface LabSchoolDevice {
  id: string
  profile_id: string
  user_name: string | null
  role: string | null
  label: string | null
  platform: string | null
  first_seen_at: string
  last_seen_at: string
}

interface LabResult<T> { ok: boolean; data?: T; code?: string; error?: string }

async function labRequest<T>(path: string, init: RequestInit = {}): Promise<LabResult<T>> {
  const token = await getAuthToken()
  if (!token) return { ok: false, error: 'Authentication required' }
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) }
  const deviceId = getDeviceId()
  if (deviceId) headers['X-Device-Id'] = deviceId
  try {
    const res = await fetch(`${API_URL}/jahbadh-lab${path}`, { ...init, headers })
    const body = await res.json().catch(() => null)
    if (!res.ok) return { ok: false, code: body?.code, error: body?.error || `Request failed (${res.status})` }
    return { ok: true, data: body?.data as T }
  } catch {
    return { ok: false, error: 'Network error. Please check your connection.' }
  }
}

export const releaseMyLabDevice = (id: string) => labRequest<void>(`/my-devices/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const getLabDeviceLimit = (schoolId: string) => labRequest<{ school_id: string; limit: number | null }>(`/device-limit?school_id=${encodeURIComponent(schoolId)}`)
export const setLabDeviceLimit = (schoolId: string, limit: number | null) =>
  labRequest<{ school_id: string; limit: number | null }>('/device-limit', { method: 'PUT', body: JSON.stringify({ school_id: schoolId, limit }) })
export const getLabSchoolDevices = (schoolId: string) => labRequest<LabSchoolDevice[]>(`/devices?school_id=${encodeURIComponent(schoolId)}`)
export const removeLabSchoolDevice = (id: string) => labRequest<void>(`/devices/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const resetLabUserDevices = (profileId: string, schoolId: string) =>
  labRequest<{ deleted: number }>(`/devices/user/${encodeURIComponent(profileId)}?school_id=${encodeURIComponent(schoolId)}`, { method: 'DELETE' })
