import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

import { localizeJgError } from "./jahbadh-errors"

const BACKEND = join(__dirname, "../../../backend/src")

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) return sources(p)
    return p.endsWith(".ts") && !p.endsWith(".test.ts") ? [p] : []
  })
}

/** Every plain-string message the Jahbadh / exam-control services throw or `need()` with. */
function serverMessages(): string[] {
  const files = [...sources(join(BACKEND, "services/jahbadh")), ...sources(join(BACKEND, "lib/jahbadh"))]
  const out = new Set<string>()
  for (const f of files) {
    const src = readFileSync(f, "utf8")
    for (const m of src.matchAll(/new JgError\(\d+, '([^']+)'/g)) out.add(m[1])
    for (const m of src.matchAll(/need\([^,()]+, '([^']+)'\)/g)) out.add(m[1])
  }
  return [...out].filter((m) => !/[؀-ۿ]/.test(m))
}

describe("Arabic server errors (test report issue 17)", () => {
  it("translates every English message the services throw (add new ones to jahbadh-errors.ts)", () => {
    const generic = localizeJgError("__unknown__", "ar")
    const missing = serverMessages().filter((m) => localizeJgError(m, "ar") === generic)
    expect(missing).toEqual([])
  })

  it("fills templated messages and keeps English pages as they are", () => {
    expect(localizeJgError("The parts must add up to 24", "ar")).toBe("مجموع الأجزاء يجب أن يساوي 24")
    expect(localizeJgError("2026-12-20 has not come yet", "ar")).toBe("لم يحن يوم 2026-12-20 بعد")
    expect(localizeJgError("Session not found", "en")).toBe("Session not found")
    expect(localizeJgError("الدورة غير موجودة", "ar")).toBe("الدورة غير موجودة")
  })
})
