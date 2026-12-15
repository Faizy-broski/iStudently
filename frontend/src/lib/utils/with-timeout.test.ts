import { describe, expect, it, vi } from "vitest"

import { withTimeout } from "./with-timeout"

describe("withTimeout", () => {
  it("returns the value when the load settles in time", async () => {
    await expect(withTimeout(async () => 7, 50)).resolves.toBe(7)
  })

  it("retries once after a hang, then rejects so loading states clear", async () => {
    vi.useFakeTimers()
    const load = vi.fn(() => new Promise<number>(() => {}))
    const p = withTimeout(load, 100, 1)
    const settled = expect(p).rejects.toThrow("TIMEOUT")
    await vi.advanceTimersByTimeAsync(100 + 1500 + 100)
    await settled
    expect(load).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it("a retry that succeeds wins", async () => {
    vi.useFakeTimers()
    let n = 0
    const p = withTimeout(() => (n++ === 0 ? new Promise<number>(() => {}) : Promise.resolve(3)), 100, 1)
    await vi.advanceTimersByTimeAsync(100 + 1500)
    await expect(p).resolves.toBe(3)
    vi.useRealTimers()
  })
})
