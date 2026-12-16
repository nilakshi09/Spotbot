import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(8000),
  FRONTEND_URL: z.string().url(),
  BACKEND_URL: z.string().url().optional(),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  JWT_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  // ── Free / optional services ─────────────────────────────────────────
  // Everything below is optional: the app boots without it and the
  // related feature degrades gracefully (logged emails, rule-based
  // comment analysis, billing disabled, etc.).
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  ADMIN_EMAIL: z.string().email().optional(),
  YOUTUBE_API_KEY: z.string().optional(),
  // Instagram Graph API "Business Discovery" (free). See docs/instagram-setup.md
  INSTAGRAM_ACCESS_TOKEN: z.string().optional(),
  INSTAGRAM_BUSINESS_ACCOUNT_ID: z.string().optional(),
  META_GRAPH_API_VERSION: z.string().default('v23.0'),
  GROQ_API_KEY: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  SENTRY_DSN: z.string().url().optional(),
  SENTRY_ENVIRONMENT: z.enum(['development', 'staging', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  INTERNAL_METRICS_TOKEN: z.string().optional(),
  // Shared secret for scheduled-job endpoints (/api/internal/*)
  CRON_SECRET: z.string().min(16).optional(),
  // Stripe is optional — leave unset to run with billing disabled.
  STRIPE_SECRET_KEY: z.string().startsWith('sk_').optional(),
  STRIPE_WEBHOOK_SECRET: z.string().startsWith('whsec_').optional(),
  STRIPE_STARTER_PRICE_ID: z.string().startsWith('price_').optional(),
  STRIPE_PRO_PRICE_ID: z.string().startsWith('price_').optional(),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
});

// Treat empty values (e.g. `STRIPE_SECRET_KEY=`) as "not set" so optional
// services can be switched off just by leaving the value blank.
const rawEnv = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== undefined && value.trim() !== ''),
);

const _env = envSchema.safeParse(rawEnv);

if (!_env.success) {
  console.error('❌ Invalid environment variables:');
  console.error(_env.error.format());
  process.exit(1);
}

export const env = _env.data;
