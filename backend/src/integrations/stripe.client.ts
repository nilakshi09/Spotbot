import { PLAN_LIMITS } from '../config/plan-limits.js';
import Stripe from 'stripe';
import { env } from '../config/env.js';
import { AppError } from '../middleware/error-handler.js';

// Billing is optional. Without STRIPE_SECRET_KEY the app runs with billing
// disabled: every org stays on its current plan and any Stripe call fails
// with a clear 503 instead of crashing the server at startup.
export const isStripeConfigured = Boolean(env.STRIPE_SECRET_KEY);

const stripeClient = env.STRIPE_SECRET_KEY
  ? new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: '2026-05-27.dahlia' })
  : null;

export const stripe: Stripe = new Proxy({} as Stripe, {
  get(_target, prop) {
    if (!stripeClient) {
      throw new AppError(503, 'Billing is not enabled on this server', 'BILLING_DISABLED');
    }
    return Reflect.get(stripeClient, prop, stripeClient);
  },
});

// Plan configuration — single source of truth
export const PLANS = {
  free: {
    name: 'Free',
    priceId: null,
    scanLimit: PLAN_LIMITS.free.scans,
    seats: 1,
    price: 0,
  },
  starter: {
    name: 'Starter',
    priceId: env.STRIPE_STARTER_PRICE_ID,
    scanLimit: PLAN_LIMITS.starter.scans,
    seats: 3,
    price: 49,
  },
  pro: {
    name: 'Pro',
    priceId: env.STRIPE_PRO_PRICE_ID,
    scanLimit: PLAN_LIMITS.pro.scans,
    seats: 10,
    price: 149,
  },
  enterprise: {
    name: 'Enterprise',
    priceId: null,   // custom pricing, handled manually
    scanLimit: PLAN_LIMITS.enterprise.scans,
    seats: 999999,
    price: null,
  },
} as const;

export type PlanName = keyof typeof PLANS;

// Get plan config from Stripe price ID
export function getPlanFromPriceId(priceId: string): PlanName | null {
  for (const [plan, config] of Object.entries(PLANS)) {
    if (config.priceId === priceId) return plan as PlanName;
  }
  return null;
}
