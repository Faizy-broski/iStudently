import crypto from 'crypto'

/**
 * Stateless, purpose-bound, expiring HMAC-SHA256 tokens (`<base64url payload>.<base64url sig>`).
 * The purpose is mixed into the signed bytes, so a token minted for one flow never verifies in another.
 * Secret: the dedicated env var named by the caller, else CREDENTIALS_ENCRYPTION_KEY, else the
 * service-role key (server-only, same fallback pattern as the iCal tokens). No secret = fails closed.
 */
function secretFor(dedicatedEnv: string): string {
  const key = process.env[dedicatedEnv] || process.env.CREDENTIALS_ENCRYPTION_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) throw new Error('No signing secret available')
  return key
}

function sign(purpose: string, data: string, dedicatedEnv: string): string {
  return crypto.createHmac('sha256', secretFor(dedicatedEnv)).update(`${purpose}.${data}`).digest('base64url')
}

export function signToken(purpose: string, dedicatedEnv: string, payload: Record<string, unknown>, ttlSeconds: number): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds
  const data = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url')
  return `${data}.${sign(purpose, data, dedicatedEnv)}`
}

export function verifyToken<T extends Record<string, any>>(purpose: string, dedicatedEnv: string, token: unknown): (T & { exp: number }) | null {
  try {
    if (typeof token !== 'string' || token.length > 2048) return null
    const parts = token.split('.')
    if (parts.length !== 2) return null
    const [data, sig] = parts
    const expected = Buffer.from(sign(purpose, data, dedicatedEnv))
    const given = Buffer.from(sig)
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'))
    if (typeof payload?.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}
