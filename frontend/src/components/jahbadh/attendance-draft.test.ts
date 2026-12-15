import { describe, expect, it } from "vitest"
import { cellKey, fillPresent, nextCode, shownCode, tapCell, type Drafts } from "./attendance-draft"

describe("daily attendance draft", () => {
  const k = cellKey("st1", "2026-12-06")

  it("cycles ح → غ → ع → ت → ح, starting empty cells at ح", () => {
    expect(nextCode(null)).toBe("ح")
    expect(nextCode("ح")).toBe("غ")
    expect(nextCode("غ")).toBe("ع")
    expect(nextCode("ع")).toBe("ت")
    expect(nextCode("ت")).toBe("ح")
  })

  it("drops a cell from the draft when it cycles back to the loaded value (Save goes back to 0)", () => {
    let d: Drafts = {}
    for (let i = 0; i < 4; i++) d = tapCell(d, k, "ح")
    expect(shownCode(d, k, "ح")).toBe("ح")
    expect(Object.keys(d)).toHaveLength(0)
  })

  it("clears after ت: an empty cell goes back to empty (issue 40)", () => {
    let d: Drafts = {}
    for (let i = 0; i < 4; i++) d = tapCell(d, k, null)
    expect(shownCode(d, k, null)).toBe("ت")
    d = tapCell(d, k, null)
    expect(shownCode(d, k, null)).toBeNull()
    expect(Object.keys(d)).toHaveLength(0)
    expect(shownCode(tapCell(d, k, null), k, null)).toBe("ح")
  })

  it("clears a stored Jahbadh code back to the platform (auto), shown empty until saved", () => {
    let d: Drafts = tapCell({}, k, "ع", "jahbadh") // ع → ت
    expect(shownCode(d, k, "ع")).toBe("ت")
    d = tapCell(d, k, "ع", "jahbadh")
    expect(d[k]).toBe("auto")
    expect(shownCode(d, k, "ع")).toBeNull()
    d = tapCell(d, k, "ع", "jahbadh")
    expect(shownCode(d, k, "ع")).toBe("ح")
  })

  it("a loaded ت that is not a Jahbadh code wraps to ح (clearing would change nothing)", () => {
    const d = tapCell({}, k, "ت", "platform")
    expect(shownCode(d, k, "ت")).toBe("ح")
  })

  it("keeps an empty cell in the draft once it gets a code", () => {
    const d = tapCell({}, k, null)
    expect(d[k]).toBe("ح")
    expect(Object.keys(d)).toHaveLength(1)
  })

  it("quick entry fills only the empty cells of the day", () => {
    const empty = cellKey("st2", "2026-12-06")
    const absent = cellKey("st3", "2026-12-06")
    const d = fillPresent({}, [[k, null], [empty, null], [absent, "غ"]])
    expect(d).toEqual({ [k]: "ح", [empty]: "ح" })
  })

  it("quick entry leaves cells the user already changed", () => {
    const d = fillPresent({ [k]: "ت" }, [[k, null]])
    expect(d[k]).toBe("ت")
  })
})
