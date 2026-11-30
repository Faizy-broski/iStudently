import crypto from 'crypto'

/**
 * Who may open Jahbadh Lab: the roles in JAHBADH_LAB_BETA_ROLES (comma list). Default (2026-11-30):
 * every role the plugin is built for. Set it to `super_admin` to put the lab back in testing mode.
 *
 * The experiment files are static HTML on lab.istudent.ly (docs/jahbadh/lab-hosting.md). nginx only
 * serves a file when the request carries a link signed here (`secure_link`), so a copied or shared
 * address stops working after TTL_SECONDS and nobody can browse the folder or download it by URL.
 */
export const LAB_LINK_TTL_SECONDS = 300

const FILE_RE = /^(catalog\.json|[A-Za-z0-9][A-Za-z0-9_-]{0,63}\.html)$/
const LANGS = new Set(['ar', 'en', 'fr'])

export function labBetaRoles(): string[] {
  return (process.env.JAHBADH_LAB_BETA_ROLES || 'super_admin,admin,teacher,student,parent')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
}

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
