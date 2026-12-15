import type { JgDayCode } from "@/lib/api/jahbadh-data"

/**
 * Pure draft logic of «الحضور اليومي» (daily attendance). A draft holds only the cells that differ
 * from what was loaded, so the Save counter is the number of real changes.
 *   - `JgDayCode`: the code the user picked
 *   - `"auto"`: drop the Jahbadh code so the platform's own attendance applies again
 */
export type Draft = JgDayCode | "auto"
export type Drafts = Record<string, Draft>

/**
 * Tap order: ح → غ → ع → ت → (cleared) → ح. An empty (never recorded) cell starts at ح. "Cleared"
 * (test report issue 40) drops what this page would save: a Jahbadh code goes back to the platform
 * (`"auto"`, shown empty until saved), anything else goes back to what was loaded.
 */
export const CYCLE: JgDayCode[] = ["ح", "غ", "ع", "ت"]

export const cellKey = (studentId: string, date: string) => `${studentId}|${date}`

export function nextCode(current: JgDayCode | null): JgDayCode {
  if (!current) return CYCLE[0]
  return CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length]
}

/** The code a cell shows: its draft, else what was loaded ("auto" = cleared, empty until saved). */
export function shownCode(drafts: Drafts, key: string, loaded: JgDayCode | null): JgDayCode | null {
  const d = drafts[key]
  if (d === undefined) return loaded
  if (d === "auto") return null
  return d
}

/** Sets one cell; a value equal to what was loaded removes the cell from the draft. */
export function setCell(drafts: Drafts, key: string, value: Draft, loaded: JgDayCode | null): Drafts {
  const next = { ...drafts }
  if (value !== "auto" && value === loaded) delete next[key]
  else next[key] = value
  return next
}

/** One tap on a cell. `source` is where the loaded code came from (a Jahbadh code can be cleared to "auto"). */
export function tapCell(drafts: Drafts, key: string, loaded: JgDayCode | null, source: "jahbadh" | "platform" | null = null): Drafts {
  const shown = shownCode(drafts, key, loaded)
  if (shown === CYCLE[CYCLE.length - 1]) {
    // After the last code: clear, unless clearing would show the very same thing (then wrap to ح).
    const clearedShows = source === "jahbadh" ? null : loaded
    if (clearedShows !== shown) {
      if (source === "jahbadh") return setCell(drafts, key, "auto", loaded)
      const next = { ...drafts }
      delete next[key]
      return next
    }
  }
  return setCell(drafts, key, nextCode(shown), loaded)
}

/** Quick entry: every empty cell of a day becomes ح. `cells` = [key, loaded code] for that day. */
export function fillPresent(drafts: Drafts, cells: [string, JgDayCode | null][]): Drafts {
  let next = drafts
  for (const [key, loaded] of cells) {
    if (shownCode(next, key, loaded) === null) next = setCell(next, key, "ح", loaded)
  }
  return next
}
