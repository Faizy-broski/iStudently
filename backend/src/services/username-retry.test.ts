import { isUsernameConflict, writeProfileWithUsername } from './username.service'

jest.mock('../config/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) },
}))

const conflict = { code: '23505', message: 'duplicate key value violates unique constraint "profiles_username_school_unique"' }

describe('username conflict retry', () => {
  it('recognises the unique-username violation only', () => {
    expect(isUsernameConflict(conflict)).toBe(true)
    expect(isUsernameConflict({ code: '23505', message: 'duplicate key ... profiles_email_key' })).toBe(false)
    expect(isUsernameConflict({ code: '42P01', message: 'relation does not exist' })).toBe(false)
    expect(isUsernameConflict(null)).toBe(false)
  })

  it('retries with a fresh username after a conflict', async () => {
    const seen: Array<string | null> = []
    const res = await writeProfileWithUsername('4139', async (u) => {
      seen.push(u)
      return { error: seen.length === 1 ? conflict : null }
    })
    expect(res.error).toBeNull()
    expect(seen[0]).toBe('4139')
    expect(seen).toHaveLength(2)
    expect(seen[1]).toMatch(/^\d{8}$/)
    expect(res.usedUsername).toBe(seen[1])
  })

  it('does not retry other errors and gives up after 3 retries', async () => {
    let n = 0
    const other = await writeProfileWithUsername('x', async () => { n++; return { error: { code: '42501', message: 'denied' } } })
    expect(n).toBe(1)
    expect(other.error).toBeTruthy()
    n = 0
    await writeProfileWithUsername('x', async () => { n++; return { error: conflict } })
    expect(n).toBe(4)
  })
})
