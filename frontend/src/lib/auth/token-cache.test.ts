import { afterEach, describe, expect, it, vi } from "vitest"

import { cachedAuthToken, forgetAuthToken, onAuthEvent, rememberSession } from "./token-cache"

const sec = (msFromNow: number) => Math.floor((Date.now() + msFromNow) / 1000)

afterEach(() => {
  forgetAuthToken()
  vi.unstubAllEnvs()
})

describe("access token copy (no session lock per request)", () => {
  it("reuses a token with time left and never one about to expire", () => {
    rememberSession({ access_token: "A", expires_at: sec(30 * 60_000) })
    expect(cachedAuthToken()).toBe("A")
    rememberSession({ access_token: "B", expires_at: sec(30_000) })
    expect(cachedAuthToken()).toBeNull()
  })

  it("takes the fresh token after a refresh (this tab or another) and drops it on sign-out", () => {
    onAuthEvent("INITIAL_SESSION", { access_token: "A", expires_at: sec(3_600_000) })
    onAuthEvent("TOKEN_REFRESHED", { access_token: "B", expires_at: sec(3_600_000) })
    expect(cachedAuthToken()).toBe("B")
    onAuthEvent("SIGNED_OUT", null)
    expect(cachedAuthToken()).toBeNull()
  })

  it("a 401 forgets the copy so the next call reads the session again", () => {
    rememberSession({ access_token: "A", expires_at: sec(3_600_000) })
    forgetAuthToken()
    expect(cachedAuthToken()).toBeNull()
  })

  it("an expired token in another tab's refresh is never kept", () => {
    rememberSession({ access_token: "A", expires_at: sec(-1000) })
    expect(cachedAuthToken()).toBeNull()
  })

  it("kill switch: NEXT_PUBLIC_TOKEN_CACHE=off reads the session every time", () => {
    vi.stubEnv("NEXT_PUBLIC_TOKEN_CACHE", "off")
    rememberSession({ access_token: "A", expires_at: sec(3_600_000) })
    expect(cachedAuthToken()).toBeNull()
  })
})
