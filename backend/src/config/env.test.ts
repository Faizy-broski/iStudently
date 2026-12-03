import { validateEnv } from './env'

const base = {
  SUPABASE_URL: 'u',
  SUPABASE_SERVICE_ROLE_KEY: 'k',
  CREDENTIALS_ENCRYPTION_KEY: 'c',
}
const full = {
  ...base,
  SIGNUP_ENCRYPTION_KEY: 'a', QAIDA_TOKEN_SECRET: 'a', JC_QR_SECRET: 'a', QUIZ_SHUFFLE_SECRET: 'a', ICAL_SECRET: 'a',
  CORS_ORIGINS: 'https://x.y', FRONTEND_URL: 'https://x.y', JAHBADH_LAB_LINK_SECRET: 'a', CRON_SECRET: 'a',
}

describe('validateEnv', () => {
  it('development: nothing fatal, lists fallback secrets', () => {
    const r = validateEnv({ NODE_ENV: 'development' })
    expect(r.fatal).toEqual([])
    expect(r.warnings).toEqual([])
    expect(r.fallbackSecrets).toContain('SIGNUP_ENCRYPTION_KEY')
  })

  it('production: missing hard-required vars are fatal', () => {
    const r = validateEnv({ NODE_ENV: 'production' })
    expect(r.fatal.join('\n')).toMatch(/SUPABASE_URL/)
    expect(r.fatal.join('\n')).toMatch(/CREDENTIALS_ENCRYPTION_KEY/)
  })

  it('production without strict: fallbacks and deploy vars only warn', () => {
    const r = validateEnv({ NODE_ENV: 'production', ...base })
    expect(r.fatal).toEqual([])
    expect(r.warnings.join('\n')).toMatch(/QAIDA_TOKEN_SECRET/)
    expect(r.warnings.join('\n')).toMatch(/CORS_ORIGINS/)
  })

  it('production with ENV_STRICT=true: fallbacks and deploy vars are fatal', () => {
    const r = validateEnv({ NODE_ENV: 'production', ENV_STRICT: 'true', ...base })
    expect(r.fatal.join('\n')).toMatch(/SIGNUP_ENCRYPTION_KEY/)
    expect(r.fatal.join('\n')).toMatch(/FRONTEND_URL/)
  })

  it('ENV_STRICT outside production does not fail', () => {
    expect(validateEnv({ NODE_ENV: 'development', ENV_STRICT: 'true' }).fatal).toEqual([])
  })

  it('fully configured production is clean', () => {
    const r = validateEnv({ NODE_ENV: 'production', ENV_STRICT: 'true', ...full })
    expect(r).toEqual({ fatal: [], warnings: [], fallbackSecrets: [] })
  })

  it('malformed PORT is fatal', () => {
    expect(validateEnv({ PORT: 'abc' }).fatal.join()).toMatch(/PORT/)
  })
})
