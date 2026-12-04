import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import en from '../../messages/en.json'
import ar from '../../messages/ar.json'

// A page that calls t("some_key") for a key that is not in the messages shows the raw key to users
// (next-intl has no defaultValue). This checks every literal `t("key")` call against en and ar, for
// translators declared as `const t = useTranslations("namespace")` in the same file.

const SRC = join(__dirname, '..')

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) out.push(p)
  }
  return out
}

function has(messages: unknown, path: string): boolean {
  let cur: unknown = messages
  for (const part of path.split('.')) {
    if (cur !== null && typeof cur === 'object' && part in (cur as object)) cur = (cur as Record<string, unknown>)[part]
    else return false
  }
  return true
}

// Known false positives: these pages hand the translator to a helper that uses another namespace, or
// build the key at run time (a prefix), or never call the key.
const IGNORED_FILES = ['students/print-letters/', 'students/id-card/', 'students/print-info/']
const IGNORED_KEYS = new Set(['common.freq_', 'school.students.fields.', 'admin.reports.advanced_report.is_active'])

describe('i18n: keys used by pages exist', () => {
  it('every literal t("key") of a useTranslations("namespace") variable exists in en and ar', () => {
    const missing: string[] = []
    for (const file of walk(SRC)) {
      if (IGNORED_FILES.some((f) => file.replace(/\\/g, '/').includes(f))) continue
      const src = readFileSync(file, 'utf8')
      const vars = new Map<string, Set<string>>()
      for (const m of src.matchAll(/(?:const|let)\s+([A-Za-z_]\w*)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations)\(\s*(?:\{\s*namespace:\s*)?["']([^"']+)["']/g)) {
        if (!vars.has(m[1])) vars.set(m[1], new Set())
        vars.get(m[1])!.add(m[2])
      }
      for (const [v, namespaces] of vars) {
        if (namespaces.size !== 1) continue
        const ns = [...namespaces][0]
        for (const m of src.matchAll(new RegExp(`(?<![\\w.])${v}\\(\\s*["']([A-Za-z0-9_.]+)["']`, 'g'))) {
          const full = `${ns}.${m[1]}`
          if (IGNORED_KEYS.has(full)) continue
          for (const [lang, messages] of [['en', en], ['ar', ar]] as const) {
            if (!has(messages, full)) missing.push(`${lang}: ${full}  (${file.slice(SRC.length + 1)})`)
          }
        }
      }
    }
    expect(missing).toEqual([])
  })
})
