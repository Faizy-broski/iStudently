import { beforeEach, describe, expect, it, vi } from 'vitest'

const kv = vi.hoisted(() => ({ map: new Map<string, string>(), fail: false }))
vi.mock('expo-sqlite/kv-store', () => ({
  default: {
    getItemSync: (k: string) => {
      if (kv.fail) throw new Error('x')
      return kv.map.get(k) ?? null
    },
    setItemSync: (k: string, v: string) => {
      if (kv.fail) throw new Error('x')
      kv.map.set(k, v)
    },
  },
}))

import { fromHijri, getHijriOffset, HIJRI_MONTHS_AR, HIJRI_MONTHS_EN, hijriMonthNames, setHijriOffset, toHijri } from './hijri'

beforeEach(() => {
  kv.map.clear()
  kv.fail = false
})

describe('hijri', () => {
  it('has 12 month names per language', () => {
    expect(HIJRI_MONTHS_EN).toHaveLength(12)
    expect(HIJRI_MONTHS_AR).toHaveLength(12)
    expect(hijriMonthNames('ar')).toBe(HIJRI_MONTHS_AR)
    expect(hijriMonthNames('en')).toBe(HIJRI_MONTHS_EN)
    expect(hijriMonthNames('fr')).toBe(HIJRI_MONTHS_EN)
  })
  it('offset defaults to 0, round-trips (incl. negative) and ignores junk or storage failure', () => {
    expect(getHijriOffset()).toBe(0)
    setHijriOffset(-2)
    expect(getHijriOffset()).toBe(-2)
    kv.map.set('studently_global_hijri_offset', 'abc')
    expect(getHijriOffset()).toBe(0)
    kv.fail = true
    expect(getHijriOffset()).toBe(0)
    expect(() => setHijriOffset(1)).not.toThrow()
  })
  it('converts known dates (1 Ramadan 1445 = 11 Mar 2024)', () => {
    const h = toHijri(new Date(2024, 2, 11, 12))
    expect(h).toEqual({ year: 1445, month: 8, day: 1 })
  })
  it('offset shifts the day', () => {
    const base = toHijri(new Date(2024, 2, 11, 12))
    expect(toHijri(new Date(2024, 2, 11, 12), 1).day).toBe(base.day + 1)
  })
  it('fromHijri is the inverse of toHijri', () => {
    const d = fromHijri(1445, 8, 1)
    expect(toHijri(d)).toEqual({ year: 1445, month: 8, day: 1 })
  })
})
