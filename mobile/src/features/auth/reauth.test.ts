import { beforeEach, describe, expect, it, vi } from 'vitest'

const getSession = vi.fn()
const signInWithPassword = vi.fn()
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: (...a: unknown[]) => getSession(...a), signInWithPassword: (...a: unknown[]) => signInWithPassword(...a) } } }))

import { verifyCurrentPassword } from './reauth'

describe('verifyCurrentPassword', () => {
  beforeEach(() => {
    getSession.mockReset()
    signInWithPassword.mockReset()
  })
  it('is false without a session email or without a password (no network call)', async () => {
    getSession.mockResolvedValue({ data: { session: null } })
    expect(await verifyCurrentPassword('x')).toBe(false)
    getSession.mockResolvedValue({ data: { session: { user: { email: 'a@b.c' } } } })
    expect(await verifyCurrentPassword('')).toBe(false)
    expect(signInWithPassword).not.toHaveBeenCalled()
  })
  it('signs in again with the session email', async () => {
    getSession.mockResolvedValue({ data: { session: { user: { email: 'a@b.c' } } } })
    signInWithPassword.mockResolvedValue({ error: null })
    expect(await verifyCurrentPassword('pw')).toBe(true)
    expect(signInWithPassword).toHaveBeenCalledWith({ email: 'a@b.c', password: 'pw' })
  })
  it('is false when the password is wrong', async () => {
    getSession.mockResolvedValue({ data: { session: { user: { email: 'a@b.c' } } } })
    signInWithPassword.mockResolvedValue({ error: { message: 'bad' } })
    expect(await verifyCurrentPassword('nope')).toBe(false)
  })
})
