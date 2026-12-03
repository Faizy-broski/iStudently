import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()
vi.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => store.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => {
    if (!/^[A-Za-z0-9._-]+$/.test(k)) throw new Error('bad key ' + k)
    if (v.length > 1800) throw new Error('too large')
    store.set(k, v)
  },
  deleteItemAsync: async (k: string) => void store.delete(k),
}))

import { chunkedSecureStorage as s } from './secure-storage'

describe('chunkedSecureStorage', () => {
  beforeEach(() => store.clear())
  it('returns null for a missing key', async () => {
    expect(await s.getItem('nope')).toBeNull()
  })
  it('round-trips small and multi-chunk values', async () => {
    await s.setItem('a', 'hello')
    expect(await s.getItem('a')).toBe('hello')
    const big = 'x'.repeat(5000) + 'é'
    await s.setItem('big', big)
    expect(store.get('big.n')).toBe('3')
    expect(await s.getItem('big')).toBe(big)
  })
  it('stores an empty string as one chunk', async () => {
    await s.setItem('e', '')
    expect(await s.getItem('e')).toBe('')
  })
  it('sanitises keys with illegal characters', async () => {
    await s.setItem('sb:auth/token', 'v')
    expect(await s.getItem('sb:auth/token')).toBe('v')
    expect([...store.keys()].every((k) => /^[A-Za-z0-9._-]+$/.test(k))).toBe(true)
  })
  it('overwrite removes stale chunks', async () => {
    await s.setItem('k', 'y'.repeat(4000))
    await s.setItem('k', 'short')
    expect([...store.keys()].sort()).toEqual(['k.0', 'k.n'])
    expect(await s.getItem('k')).toBe('short')
  })
  it('removeItem deletes everything', async () => {
    await s.setItem('k', 'y'.repeat(4000))
    await s.removeItem('k')
    expect(store.size).toBe(0)
    await s.removeItem('missing')
  })
  it('a missing chunk reads as null (corrupt)', async () => {
    await s.setItem('k', 'y'.repeat(4000))
    store.delete('k.1')
    expect(await s.getItem('k')).toBeNull()
  })
})
