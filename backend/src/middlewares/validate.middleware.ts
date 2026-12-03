import type { NextFunction, Request, Response } from 'express'
import type { ZodType } from 'zod'

/** Field-level issues from a zod error: `{ field: 'items.0.amount', message }`. */
export function zodIssues(error: { issues: ReadonlyArray<{ path: PropertyKey[]; message: string }> }) {
  return error.issues.map((i) => ({
    field: i.path.map(String).join('.') || '(body)',
    message: i.message,
  }))
}

function reject(res: Response, where: 'body' | 'query', error: Parameters<typeof zodIssues>[0]) {
  const details = zodIssues(error)
  const first = details[0]
  res.status(400).json({
    success: false,
    error: `Invalid ${where}: ${first.field}: ${first.message}`,
    details,
  })
}

/**
 * Validates `req.body` with a zod schema. On success `req.body` is replaced by the parsed value
 * (unknown keys stripped by the schema, so old clients that send extra fields keep working);
 * on failure responds 400 `{ success:false, error, details:[{field,message}] }`.
 */
export function validateBody<T>(schema: ZodType<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body ?? {})
    if (!parsed.success) return reject(res, 'body', parsed.error)
    req.body = parsed.data
    next()
  }
}

/** Same for `req.query`; the parsed values are stored on `req.validatedQuery` and merged into `req.query`. */
export function validateQuery<T>(schema: ZodType<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.query ?? {})
    if (!parsed.success) return reject(res, 'query', parsed.error)
    // Express 5 makes req.query a getter; mutate the existing object instead of reassigning it.
    Object.assign(req.query as Record<string, unknown>, parsed.data)
    next()
  }
}
