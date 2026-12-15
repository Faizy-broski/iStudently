// Readable exam-control audit lines (copy of the web's frontend/src/components/jahbadh/control/audit-format.ts):
// translated action and role, and 'field: from → to' instead of raw JSON. Pure logic; keys are relative to `examControl`.

export type Translate = { (key: string, values?: Record<string, string | number>): string; has: (key: string) => boolean }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** i18n key of an action code: `scores.entry1` → `action_scores_entry1`. */
export const auditActionKey = (action: string) => `action_${action.replace(/[^a-z0-9]+/gi, '_')}`

export function auditAction(action: string, t: Translate): string {
  const key = auditActionKey(action)
  return t.has(key) ? t(key) : action
}

/** `chief` / `entry,control` → translated role names. */
export function auditRole(role: string | null, t: Translate): string {
  if (!role) return ''
  return role
    .split(',')
    .filter(Boolean)
    .map((r) => (t.has(`role_${r}`) ? t(`role_${r}`) : r))
    .join('، ')
}

function value(v: unknown, t: Translate): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? t('auditYes') : t('auditNo')
  if (Array.isArray(v)) return t('auditItems', { n: v.length })
  if (isObj(v)) return t('auditItems', { n: Object.keys(v).length })
  const s = String(v)
  return s.length > 60 ? `${s.slice(0, 57)}…` : s
}

function label(key: string, t: Translate): string {
  return t.has(`af_${key}`) ? t(`af_${key}`) : key
}

/** Flattens one level (settings.order → order) so session updates list the changed setting. */
function flat(o: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o)) {
    if (isObj(v) && k === 'settings') for (const [k2, v2] of Object.entries(v)) out[k2] = v2
    else out[k] = v
  }
  return out
}

const HIDDEN = new Set(['updated_at', 'id', 'session_id', 'secret', 'secret_number', 'student_id', 'session_student_id'])

/** Up to `max` readable parts: changed fields as «from → to», otherwise the recorded values. */
export function auditDetails(before: unknown, after: unknown, t: Translate, max = 6): string[] {
  if (Array.isArray(after)) return [t('auditItems', { n: after.length })]
  if (!isObj(after)) return after === null || after === undefined ? [] : [value(after, t)]
  const a = flat(after)
  const b = isObj(before) ? flat(before) : null
  const parts: string[] = []
  for (const [k, v] of Object.entries(a)) {
    if (HIDDEN.has(k)) continue
    if (b && k in b) {
      if (JSON.stringify(b[k]) === JSON.stringify(v)) continue
      parts.push(`${label(k, t)}: ${t('auditChange', { from: value(b[k], t), to: value(v, t) })}`)
    } else parts.push(`${label(k, t)}: ${value(v, t)}`)
    if (parts.length >= max) break
  }
  return parts
}

/** Audit timestamp as dd/mm/yyyy hh:mm with Latin digits. */
export function auditDate(iso: string, lang: string): string {
  return new Date(iso).toLocaleString(lang === 'ar' ? 'ar-LY' : 'en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', numberingSystem: 'latn' } as Intl.DateTimeFormatOptions)
}
