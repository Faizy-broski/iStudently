import { describe, expect, it } from "vitest"

import { auditAction, auditActionKey, auditDetails, auditRole } from "./audit-format"

const dict: Record<string, string> = {
  action_numbers_generate: "توليد الأرقام",
  role_chief: "رئيس الكنترول",
  role_entry: "مدخل بيانات",
  af_stage: "الفترة",
  af_count: "العدد",
  auditYes: "نعم",
  auditNo: "لا",
}
const t = Object.assign(
  (key: string, v?: Record<string, string | number>) => {
    if (key === "auditChange") return `${v!.from} ← ${v!.to}`
    if (key === "auditItems") return `${v!.n} عناصر`
    return dict[key] ?? key
  },
  { has: (key: string) => key in dict },
)

describe("exam-control audit lines", () => {
  it("translates actions and roles, falling back to the raw code", () => {
    expect(auditActionKey("scores.entry1")).toBe("action_scores_entry1")
    expect(auditAction("numbers.generate", t)).toBe("توليد الأرقام")
    expect(auditAction("custom.thing", t)).toBe("custom.thing")
    expect(auditRole("chief", t)).toBe("رئيس الكنترول")
    expect(auditRole("entry,control", t)).toBe("مدخل بيانات، control")
    expect(auditRole(null, t)).toBe("")
  })

  it("lists changed fields as from → to and skips unchanged ones and ids", () => {
    expect(auditDetails({ stage: 1, name: "x" }, { stage: 2, name: "x", updated_at: "now" }, t)).toEqual(["الفترة: 1 ← 2"])
    expect(auditDetails({ settings: { show_names: false } }, { settings: { show_names: true } }, t)).toEqual(["show_names: لا ← نعم"])
  })

  it("shows recorded values without a before, and counts arrays", () => {
    expect(auditDetails(null, { count: 79, mode: "random" }, t)).toEqual(["العدد: 79", "mode: random"])
    expect(auditDetails(null, [1, 2, 3], t)).toEqual(["3 عناصر"])
    expect(auditDetails(null, null, t)).toEqual([])
  })
})
