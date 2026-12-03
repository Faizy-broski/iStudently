import { describe, expect, it } from 'vitest'
import en from '../../messages/en.json'
import ar from '../../messages/ar.json'

function flatten(obj: unknown, prefix = '', out: Record<string, unknown> = {}): Record<string, unknown> {
  if (obj !== null && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) flatten(v, prefix ? `${prefix}.${k}` : k, out)
  } else out[prefix] = obj
  return out
}

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/
const flatEn = flatten(en)
const flatAr = flatten(ar)

/** Top-level `{name}` arguments of an ICU message (plural/select bodies are skipped; their selector argument counts). */
function placeholders(msg: string): string[] {
  const names = new Set<string>()
  let depth = 0
  let start = -1
  for (let i = 0; i < msg.length; i++) {
    const c = msg[i]
    if (c === '{') { if (depth === 0) start = i + 1; depth++ }
    else if (c === '}') {
      depth--
      if (depth === 0 && start >= 0) {
        const name = msg.slice(start, i).split(',')[0].trim()
        if (/^[A-Za-z_][\w]*$/.test(name)) names.add(name)
      }
    }
  }
  return [...names].sort()
}

describe('i18n parity (en vs ar)', () => {
  it('has identical key sets (ar may add plural-suffix keys)', () => {
    const missingInAr = Object.keys(flatEn).filter((k) => !(k in flatAr))
    const extraInAr = Object.keys(flatAr).filter((k) => !(k in flatEn) && !PLURAL_SUFFIX.test(k))
    expect({ missingInAr: missingInAr.slice(0, 20), extraInAr: extraInAr.slice(0, 20) }).toEqual({ missingInAr: [], extraInAr: [] })
  })
  it('has no empty strings or non-string leaves', () => {
    for (const [name, flat] of [['en', flatEn], ['ar', flatAr]] as const) {
      const bad = Object.entries(flat).filter(([, v]) => typeof v !== 'string' || v.trim() === '').map(([k]) => k)
      expect({ locale: name, bad: bad.slice(0, 20) }).toEqual({ locale: name, bad: [] })
    }
  })
  it('keeps every ICU placeholder of en in ar for the same key', () => {
    const drift: string[] = []
    for (const [k, v] of Object.entries(flatEn)) {
      const a = flatAr[k]
      if (typeof v !== 'string' || typeof a !== 'string') continue
      const missing = placeholders(v).filter((p) => !placeholders(a).includes(p))
      if (missing.length) drift.push(`${k}: ${missing.join(', ')}`)
    }
    expect(drift.slice(0, 20)).toEqual([])
  })
})
