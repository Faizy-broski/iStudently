import { z } from 'zod'

// Shared building blocks for request-body schemas. Rules: unknown keys are stripped (z.object
// default), numbers may arrive as numeric strings (older web forms send "12.5"), ids are UUIDs.

export const MAX_MONEY = 1e9

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** "12.5" -> 12.5; "" and null become undefined so optional fields stay optional. */
const toNumber = (v: unknown) => {
  if (typeof v === 'string') return v.trim() === '' ? undefined : Number(v)
  if (v === null) return undefined
  return v
}

/** UUID string; an empty string counts as "not sent" (the database would reject it anyway). */
export const uuid = z.string().regex(UUID_RE, 'must be a valid id')
export const optUuid = z.preprocess((v) => (v === '' ? undefined : v), uuid.nullish())

/** Finite number >= 0, at most MAX_MONEY. */
export const money = z.preprocess(toNumber, z.number('must be a number').finite().min(0, 'must not be negative').max(MAX_MONEY, 'is too large'))
/** Finite number > 0, at most MAX_MONEY (a payment). */
export const positiveMoney = z.preprocess(toNumber, z.number('must be a number').finite().gt(0, 'must be greater than 0').max(MAX_MONEY, 'is too large'))
export const optMoney = z.preprocess(toNumber, z.number('must be a number').finite().min(0, 'must not be negative').max(MAX_MONEY, 'is too large').optional())
export const optPositiveMoney = z.preprocess(toNumber, z.number('must be a number').finite().gt(0, 'must be greater than 0').max(MAX_MONEY, 'is too large').optional())

/** Whole number in a range (accepts numeric strings). */
export const int = (min: number, max: number) =>
  z.preprocess(toNumber, z.number('must be a number').int('must be a whole number').min(min).max(max))
export const optInt = (min: number, max: number) =>
  z.preprocess(toNumber, z.number('must be a number').int('must be a whole number').min(min).max(max).optional())

/** Length-capped string. */
export const str = (max: number) => z.string().max(max, `must be at most ${max} characters`)
export const reqStr = (max: number) => z.string().trim().min(1, 'is required').max(max, `must be at most ${max} characters`)
export const optStr = (max: number) => str(max).nullish()

/** YYYY-MM-DD, or a full ISO date-time. */
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}([T ][0-9:.+\-Zz]*)?$/, 'must be an ISO date (YYYY-MM-DD)')
  .refine((s) => !Number.isNaN(Date.parse(s)), 'must be a real date')
export const optIsoDate = z.preprocess((v) => (v === '' ? undefined : v), isoDate.nullish())

/** http(s) URL, capped (attachment links). */
export const optUrl = z.preprocess(
  (v) => (v === '' ? undefined : v),
  z.string().max(2048, 'is too long').regex(/^https?:\/\//i, 'must be an http(s) link').nullish(),
)

/** true/false, also the strings "true"/"false". */
export const bool = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean('must be true or false'))
export const optBool = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean('must be true or false').optional())

/** school/campus id fields the clients attach next to the payload. */
export const scopeIds = {
  school_id: optUuid,
  campus_id: optUuid,
}
