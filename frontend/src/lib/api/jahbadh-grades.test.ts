import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const handleSessionExpiry = vi.fn(async () => {})
vi.mock("@/context/AuthContext", () => ({ handleSessionExpiry: () => handleSessionExpiry() }))
vi.mock("./schools", () => ({ getAuthToken: vi.fn(async () => "tok") }))

import { jgRequest } from "./jahbadh-grades"

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })

describe("jgRequest reliability (test report issues 3, 4)", () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    fetchMock.mockReset()
    handleSessionExpiry.mockClear()
    vi.stubGlobal("fetch", fetchMock)
    document.documentElement.lang = "ar"
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("refreshes the session on 401 and retries once", async () => {
    fetchMock.mockResolvedValueOnce(reply(401, { error: "Invalid or expired token" })).mockResolvedValueOnce(reply(200, { success: true, data: 1 }))
    await expect(jgRequest("/x", { method: "PUT", body: "{}" })).resolves.toEqual({ success: true, data: 1 })
    expect(handleSessionExpiry).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("retries a save once on 504 and then reports it in the page language", async () => {
    fetchMock.mockResolvedValue(reply(504, { error: "Request timeout" }))
    const r = await jgRequest("/x", { method: "PUT", body: "{}" })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(r).toMatchObject({ success: false, code: "timeout" })
    expect(r.error).toContain("لم يُحفظ")
  })

  it("never repeats a POST (it may send notices or regenerate numbers)", async () => {
    fetchMock.mockResolvedValue(reply(503, {}))
    const r = await jgRequest("/x", { method: "POST", body: "{}" })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(r).toMatchObject({ success: false, code: "server" })
  })

  it("retries a network failure once and keeps the API error code otherwise", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(reply(400, { success: false, error: "The mark must be between 0 and 60", code: "invalid_marks" }))
    // The Arabic page gets the server's English message in Arabic (issue 17); the code is kept.
    await expect(jgRequest("/x", { method: "PUT", body: "{}" })).resolves.toMatchObject({ success: false, error: "الدرجة بين 0 و60", code: "invalid_marks" })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
