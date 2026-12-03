import dotenv from 'dotenv';
import { z } from 'zod';

// Load .env file
dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

// ---------------------------------------------------------------------------
// Environment validation
// ---------------------------------------------------------------------------

/** Always required in production (startup fails when missing). */
export const HARD_REQUIRED_VARS = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'CREDENTIALS_ENCRYPTION_KEY'] as const;

/**
 * Secrets that silently fall back to a literal (or to another secret) when unset.
 * The fallback is NOT changed (existing encrypted signup passwords and printed QR
 * codes must keep verifying); production only warns, or refuses to start when
 * ENV_STRICT=true.
 */
export const FALLBACK_SECRET_VARS = [
  'SIGNUP_ENCRYPTION_KEY',
  'QAIDA_TOKEN_SECRET',
  'JC_QR_SECRET',
  'QUIZ_SHUFFLE_SECRET',
  'ICAL_SECRET',
] as const;

/** Production deployment settings that must be explicit (staged like the fallback secrets). */
export const DEPLOY_VARS = ['CORS_ORIGINS', 'FRONTEND_URL'] as const;

/** Recommended: features fail closed without them, so only a warning in production. */
export const RECOMMENDED_VARS = ['JAHBADH_LAB_LINK_SECRET', 'CRON_SECRET'] as const;

const envSchema = z.object({
  NODE_ENV: z.string().optional(),
  PORT: z.string().regex(/^\d+$/, 'must be a number').optional(),
  ENV_STRICT: z.string().optional(),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  CREDENTIALS_ENCRYPTION_KEY: z.string().optional(),
  CORS_ORIGINS: z.string().optional(),
  FRONTEND_URL: z.string().optional(),
});

export interface EnvValidation {
  /** Problems that must stop the process. */
  fatal: string[];
  /** Problems that are only logged. */
  warnings: string[];
  /** Fallback secrets currently in use (unset). */
  fallbackSecrets: string[];
}

const isSet = (env: NodeJS.ProcessEnv, key: string): boolean => !!(env[key] && env[key]!.trim());

/** Pure: inspects `env` and reports what is missing. Never throws, never logs. */
export function validateEnv(env: NodeJS.ProcessEnv): EnvValidation {
  const out: EnvValidation = { fatal: [], warnings: [], fallbackSecrets: [] };
  const prod = env.NODE_ENV === 'production';
  const strict = env.ENV_STRICT === 'true';

  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      out.fatal.push(`${issue.path.join('.') || 'env'}: ${issue.message}`);
    }
  }

  out.fallbackSecrets = FALLBACK_SECRET_VARS.filter((k) => !isSet(env, k));

  if (!prod) return out;

  for (const k of HARD_REQUIRED_VARS) {
    if (!isSet(env, k)) out.fatal.push(`${k} is required in production`);
  }

  const staged: string[] = [];
  if (out.fallbackSecrets.length) {
    staged.push(`secrets on a built-in fallback (set them): ${out.fallbackSecrets.join(', ')}`);
  }
  const missingDeploy = DEPLOY_VARS.filter((k) => !isSet(env, k));
  if (missingDeploy.length) {
    staged.push(`not set, using built-in defaults: ${missingDeploy.join(', ')}`);
  }
  if (strict) out.fatal.push(...staged.map((m) => `ENV_STRICT: ${m}`));
  else out.warnings.push(...staged);

  const missingRecommended = RECOMMENDED_VARS.filter((k) => !isSet(env, k));
  if (missingRecommended.length) {
    out.warnings.push(`recommended variables not set: ${missingRecommended.join(', ')}`);
  }
  return out;
}

/** Logs the result of validateEnv and throws on fatal problems. */
export function enforceEnv(env: NodeJS.ProcessEnv = process.env): EnvValidation {
  const result = validateEnv(env);
  if (result.warnings.length) {
    console.warn(`⚠️ Environment check:\n - ${result.warnings.join('\n - ')}`);
  }
  if (result.fatal.length) {
    const msg = `Invalid environment configuration:\n - ${result.fatal.join('\n - ')}`;
    console.error(`❌ ${msg}`);
    throw new Error(msg);
  }
  return result;
}

if (isProduction) enforceEnv();

export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  
  supabase: {
    url: process.env.SUPABASE_URL || '',
    anonKey: process.env.SUPABASE_ANON_KEY || '',
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  },

  frontend: {
    // If FRONTEND_URL is in .env, use it. 
    // Otherwise, default based on mode.
    url: process.env.FRONTEND_URL || (isProduction
      ? 'https://istudent.ly'
      : 'http://localhost:3000'),
  },

  cors: {
    // 1. If CORS_ORIGINS exists in .env, split it into an array
    // 2. Otherwise, use the smart defaults below
    origins: process.env.CORS_ORIGINS
      ? process.env.CORS_ORIGINS.split(',').map(origin => origin.trim()).filter(Boolean)
      : (isProduction
          ? [
              // Production should set CORS_ORIGINS explicitly (see enforceEnv).
              'https://istudent.ly',
              'https://demo.istudent.ly',
            ]
          : [
              'http://localhost:3000',
              'http://localhost:3005',
              'http://127.0.0.1:3000'
            ]
        ),
  },

  miqat: {
    // Platform enrolment-authority keypair — signs device certificates
    // (Layer 4). PEM strings with literal \n escapes, matching the common
    // convention for multi-line PEM values in single-line .env files.
    authorityPrivateKey: (process.env.MIQAT_AUTHORITY_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    authorityPublicKey: (process.env.MIQAT_AUTHORITY_PUBLIC_KEY || '').replace(/\\n/g, '\n'),
    // AES-256-GCM master key (base64, 32 raw bytes) encrypting card-signing
    // keys and other Miqat secrets at rest — see services/miqat/key-management.ts.
    masterKeyBase64: process.env.MIQAT_MASTER_KEY || '',
  },

  weather: {
    // Single platform-wide weatherapi.com key (the client holds one key, not
    // per-school) — server-only, never sent to the frontend.
    apiKey: process.env.WEATHER_API_KEY || '',
  },
};

if (isProduction && (!config.miqat.authorityPrivateKey || !config.miqat.masterKeyBase64)) {
  console.warn('⚠️ WARNING: MIQAT_AUTHORITY_PRIVATE_KEY / MIQAT_MASTER_KEY are not set in production — Miqat device enrolment and key storage will fail closed.');
}

if (isProduction && !config.weather.apiKey) {
  console.warn('⚠️ WARNING: WEATHER_API_KEY is not set in production — the Weather & Safety Alerts module will fail closed.');
}

// Simple validation to warn you if critical keys are missing
if (!config.supabase.url || !config.supabase.anonKey) {
  console.warn('⚠️ WARNING: Supabase configuration is incomplete in .env file');
}