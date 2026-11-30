import crypto from 'crypto'
import { supabase } from '../config/supabase'
import { schoolRootId } from '../utils/campus-validation'

/**
 * Who may open Jahbadh Lab (testing phase):
 *  - the roles in JAHBADH_LAB_BETA_ROLES (comma list, default `super_admin`), in every school, and
 *  - every user of a school the super admin switched on (`school_settings.jahbadh_lab_enabled`;
 *    a campus follows its main school), for the roles the lab is built for.
 * To release it to everyone, list all roles in JAHBADH_LAB_BETA_ROLES.
 */
export const LAB_LINK_TTL_SECONDS = 300

const FILE_RE = /^(catalog\.json|[A-Za-z0-9][A-Za-z0-9_-]{0,63}\.html)$/
const LANGS = new Set(['ar', 'en', 'fr'])

export function labBetaRoles(): string[] {
  return (process.env.JAHBADH_LAB_BETA_ROLES || 'super_admin')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
}

const SCHOOL_ROLES = new Set(['admin', 'teacher', 'student', 'parent'])

export function labAllowedForRole(role: string | undefined): boolean {
  return !!role && labBetaRoles().includes(role)
}

export function isLabFile(file: unknown): file is string {
  return typeof file === 'string' && FILE_RE.test(file) && file !== 'index.html'
}

/** nginx: secure_link_md5 "$secure_link_expires$uri <secret>", base64url without padding. */
export function signLabLink(file: string, lang: string | undefined, now = Date.now()): string {
  const secret = process.env.JAHBADH_LAB_LINK_SECRET
  if (!secret) throw new Error('JAHBADH_LAB_LINK_SECRET is not set')
  const base = (process.env.JAHBADH_LAB_BASE_URL || 'https://lab.istudent.ly').replace(/\/+$/, '')
  const expires = Math.floor(now / 1000) + LAB_LINK_TTL_SECONDS
  const uri = `/${file}`
  const md5 = crypto.createHash('md5').update(`${expires}${uri} ${secret}`).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const q = new URLSearchParams()
  if (lang && LANGS.has(lang)) q.set('lang', lang)
  q.set('md5', md5)
  q.set('expires', String(expires))
  return `${base}${uri}?${q.toString()}`
}

function isMissingColumn(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null
  return !!e && (['42703', 'PGRST204'].includes(e.code ?? '') || /does not exist|schema cache/i.test(e.message ?? ''))
}

/** True when the school (or its main school) is switched on. Fails closed before the migration. */
export async function isLabEnabledForSchool(schoolId: string | null | undefined): Promise<boolean> {
  if (!schoolId) return false
  const root = await schoolRootId(schoolId)
  const ids = [...new Set([schoolId, root].filter((x): x is string => !!x))]
  for (const id of ids) {
    const { data, error } = await supabase
      .from('school_settings')
      .select('jahbadh_lab_enabled')
      .eq('school_id', id)
      .is('campus_id', null)
      .maybeSingle()
    if (error) {
      if (isMissingColumn(error)) return false
      throw error
    }
    if ((data as { jahbadh_lab_enabled?: boolean } | null)?.jahbadh_lab_enabled === true) return true
  }
  return false
}

export async function setLabEnabledForSchool(schoolId: string, enabled: boolean): Promise<void> {
  const { data: existing, error: findErr } = await supabase
    .from('school_settings').select('id').eq('school_id', schoolId).is('campus_id', null).maybeSingle()
  if (findErr) throw findErr
  if (existing?.id) {
    const { error } = await supabase.from('school_settings').update({ jahbadh_lab_enabled: enabled }).eq('id', existing.id)
    if (error) throw error
  } else {
    const { error } = await supabase.from('school_settings').insert({ school_id: schoolId, campus_id: null, jahbadh_lab_enabled: enabled })
    if (error) throw error
  }
}

export async function canOpenLab(profile: { role?: string; school_id?: string | null } | undefined): Promise<boolean> {
  if (!profile?.role) return false
  if (labAllowedForRole(profile.role)) return true
  if (!SCHOOL_ROLES.has(profile.role)) return false
  return isLabEnabledForSchool(profile.school_id)
}

export { isMissingColumn as isLabColumnMissing }
