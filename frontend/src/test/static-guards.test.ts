import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '../..')
const SRC = path.join(ROOT, 'src')

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(p)
  }
  return out
}

const files = walk(SRC).filter((f) => !/\.test\.tsx?$/.test(f))
const code = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1') // comments may explain what is absent
const rel = (f: string) => path.relative(ROOT, f)

describe('static guards', () => {
  it('no iframe sandbox under src/ grants allow-downloads', () => {
    const offenders = files.filter((f) => {
      const text = code(f)
      return /sandbox\s*=/.test(text) && text.includes('allow-downloads')
    })
    expect(offenders.map(rel)).toEqual([])
  })
  it('the Jahbadh Lab components never allow downloads, popups or top navigation', () => {
    const labFiles = files.filter((f) => f.includes(`${path.sep}jahbadh-lab${path.sep}`) || f.endsWith('jahbadh-lab.ts'))
    expect(labFiles.length).toBeGreaterThan(0)
    for (const f of labFiles) {
      const text = code(f)
      const sandboxStrings = text.match(/['"`]allow-[^'"`]*['"`]/g) ?? []
      for (const s of sandboxStrings) {
        expect(s, rel(f)).not.toMatch(/allow-(downloads|popups|top-navigation)/)
      }
    }
  })
  it('next.config.ts keeps ignoreBuildErrors false', () => {
    const cfg = readFileSync(path.join(ROOT, 'next.config.ts'), 'utf8')
    expect(cfg).toMatch(/ignoreBuildErrors:\s*false/)
    expect(cfg).not.toMatch(/ignoreBuildErrors:\s*true/)
  })
})
