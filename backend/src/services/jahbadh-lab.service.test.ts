import crypto from 'crypto'
import { isLabFile, labAllowedForRole, signLabLink } from './jahbadh-lab.service'

describe('jahbadh lab access', () => {
  afterEach(() => { delete process.env.JAHBADH_LAB_BETA_ROLES; delete process.env.JAHBADH_LAB_LINK_SECRET })

  it('is open to every plugin role by default and can be narrowed by env', () => {
    for (const r of ['super_admin', 'admin', 'teacher', 'student', 'parent']) expect(labAllowedForRole(r)).toBe(true)
    expect(labAllowedForRole('librarian')).toBe(false)
    expect(labAllowedForRole(undefined)).toBe(false)
    process.env.JAHBADH_LAB_BETA_ROLES = 'super_admin'
    expect(labAllowedForRole('teacher')).toBe(false)
  })

  it('signs only catalog and experiment files, never the launcher or paths', () => {
    expect(isLabFile('catalog.json')).toBe(true)
    expect(isLabFile('P-E-001.html')).toBe(true)
    for (const f of ['index.html', '../x.html', 'a/b.html', 'x.js', '', undefined]) expect(isLabFile(f)).toBe(false)
  })

  it('produces the nginx secure_link hash and expires in 5 minutes', () => {
    process.env.JAHBADH_LAB_LINK_SECRET = 'topsecret'
    const now = 1_700_000_000_000
    const u = new URL(signLabLink('P-E-001.html', 'ar', now))
    const expires = String(1_700_000_000 + 300)
    const md5 = crypto.createHash('md5').update(`${expires}/P-E-001.html topsecret`).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(u.searchParams.get('expires')).toBe(expires)
    expect(u.searchParams.get('md5')).toBe(md5)
    expect(u.searchParams.get('lang')).toBe('ar')
  })

  it('refuses to sign without a secret', () => {
    expect(() => signLabLink('catalog.json', undefined)).toThrow()
  })
})
