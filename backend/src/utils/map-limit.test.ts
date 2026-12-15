import { mapLimit } from './map-limit'

describe('mapLimit', () => {
  it('keeps the order and never runs more than the limit at once', async () => {
    let running = 0
    let peak = 0
    const out = await mapLimit([5, 1, 4, 2, 3], 2, async (n) => {
      running++
      peak = Math.max(peak, running)
      await new Promise((r) => setTimeout(r, n))
      running--
      return n * 10
    })
    expect(out).toEqual([50, 10, 40, 20, 30])
    expect(peak).toBe(2)
  })
  it('handles an empty list and propagates errors', async () => {
    await expect(mapLimit([], 4, async () => 1)).resolves.toEqual([])
    await expect(mapLimit([1, 2], 2, async (n) => { if (n === 2) throw new Error('x'); return n })).rejects.toThrow('x')
  })
})
