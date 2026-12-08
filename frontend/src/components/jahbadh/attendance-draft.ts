import type { JgDayCode } from "@/lib/api/jahbadh-data"

/**
 * Pure draft logic of «الحضور اليومي» (daily attendance). A draft holds only the cells that differ
 * from what was loaded, so the Save counter is the number of real changes.
 *   - `JgDayCode`: the code the user picked
 *   - `"auto"`: drop the Jahbadh code so the platform's own attendance applies again
 */
export type Draft = JgDayCode | "auto"
export type Drafts = Record<string, Draft>

/** Tap order: ح → غ → ع → ت → ح. An empty (never recorded) cell starts at ح. */
export const CYCLE: JgDayCode[] = ["ح", "غ", "ع", "ت"]

export const cellKey = (studentId: string, date: string) => `${studentId}|${date}`

export function nextCode(current: JgDayCode | null): JgDayCode {
  if (!current) return CYCLE[0]
  return CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length]
}

/** The code a cell shows: its draft, else what was loaded. */
export function shownCode(drafts: Drafts, key: string, loaded: JgDayCode | null): JgDayCode | null {
  const d = drafts[key]
  if (d === undefined || d === "auto") return loaded
  return d
}

/** Sets one cell; a value equal to what was loaded removes the cell from the draft. */
export function setCell(drafts: Drafts, key: string, value: Draft, loaded: JgDayCode | null): Drafts {
  const next = { ...drafts }
  if (value !== "auto" && value === loaded) delete next[key]
  else next[key] = value
  return next
}

/** One tap on a cell. */
export function tapCell(drafts: Drafts, key: string, loaded: JgDayCode | null): Drafts {
  return setCell(drafts, key, nextCode(shownCode(drafts, key, loaded)), loaded)
}

/** Quick entry: every empty cell of a day becomes ح. `cells` = [key, loaded code] for that day. */
export function fillPresent(drafts: Drafts, cells: [string, JgDayCode | null][]): Drafts {
  let next = drafts
  for (const [key, loaded] of cells) {
    if (shownCode(next, key, loaded) === null) next = setCell(next, key, "ح", loaded)
  }
  return next
}
