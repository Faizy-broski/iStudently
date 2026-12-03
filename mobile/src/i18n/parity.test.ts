import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '../..')
const PAIRS = [
  ['src/i18n/messages', 'src/i18n/messages/en.json', 'src/i18n/messages/ar.json'],
  ['src/i18n/app', 'src/i18n/app/en.json', 'src/i18n/app/ar.json'],
  ['locales', 'locales/en.json', 'locales/ar.json'],
] as const

type Flat = Record<string, string>
function flatten(obj: unknown, prefix = '', out: Flat = {}): Flat {
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj)) flatten(v, prefix ? `${prefix}.${k}` : k, out)
  } else if (Array.isArray(obj)) {
    obj.forEach((v, i) => flatten(v, `${prefix}.${i}`, out))
  } else out[prefix] = obj as string
  return out
}
const load = (p: string) => flatten(JSON.parse(readFileSync(join(ROOT, p), 'utf8')))

const PLURAL_SUFFIX = /_(zero|two|few|many)$/
/** ICU argument names: {name} and {name, plural, ...} heads; nested option bodies are skipped. */
function placeholders(s: string, key = ''): string[] {
  const names = new Set<string>()
  let depth = 0
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{') {
      if (depth === 0) {
        const m = /^\{\s*([A-Za-z0-9_]+)/.exec(s.slice(i))
        if (m) names.add(m[1])
      }
      depth++
    } else if (s[i] === '}') depth = Math.max(0, depth - 1)
  }
  // The singular plural form ("one item") may drop the count in either language.
  if (key.endsWith('_one')) names.delete('count')
  return [...names].sort()
}

describe.each(PAIRS)('i18n parity: %s', (_name, enPath, arPath) => {
  const en = load(enPath)
  const ar = load(arPath)

  it('has the same keys (Arabic may add plural-suffix forms)', () => {
    const missingInAr = Object.keys(en).filter((k) => !(k in ar))
    const extraInAr = Object.keys(ar).filter((k) => !(k in en) && !PLURAL_SUFFIX.test(k))
    expect({ missingInAr, extraInAr }).toEqual({ missingInAr: [], extraInAr: [] })
  })
  it('Arabic-only plural keys have an English base key', () => {
    const orphans = Object.keys(ar).filter((k) => !(k in en) && PLURAL_SUFFIX.test(k) && !((k.replace(PLURAL_SUFFIX, '_one') in en) || (k.replace(PLURAL_SUFFIX, '_other') in en) || (k.replace(PLURAL_SUFFIX, '') in en)))
    expect(orphans).toEqual([])
  })
  it('has no empty strings', () => {
    const empty = (m: Flat, tag: string) => Object.entries(m).filter(([, v]) => typeof v !== 'string' || v.trim() === '').map(([k]) => `${tag}:${k}`)
    expect([...empty(en, 'en'), ...empty(ar, 'ar')]).toEqual([])
  })
  it('uses the same placeholders per key', () => {
    const diff = Object.keys(en)
      .filter((k) => k in ar && typeof en[k] === 'string' && typeof ar[k] === 'string')
      .filter((k) => placeholders(en[k], k).join() !== placeholders(ar[k], k).join())
      .map((k) => `${k}: en=${placeholders(en[k], k)} ar=${placeholders(ar[k], k)}`)
    expect(diff).toEqual([])
  })
})
