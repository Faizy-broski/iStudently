// Browser-side generators for the "auto-generated" username suffix and temporary password in the add
// forms. Uses crypto (not Math.random) and longer values; the backend still enforces uniqueness
// (it retries with a fresh username on a conflict).

function randomInts(count: number): Uint32Array {
  const out = new Uint32Array(count)
  crypto.getRandomValues(out)
  return out
}

/** `length` random digits as a string (the first digit is never 0). */
export function randomDigits(length: number): string {
  const n = randomInts(length)
  return Array.from(n, (v, i) => (i === 0 ? 1 + (v % 9) : v % 10)).join('')
}

const PASSWORD_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'

/** A 12-character temporary password (no look-alike characters such as 0/O or 1/l). */
export function generatePassword(length = 12): string {
  return Array.from(randomInts(length), (v) => PASSWORD_CHARS[v % PASSWORD_CHARS.length]).join('')
}
