# Stripe Setup Guide

SpotBot runs Stripe in **test mode**: the whole upgrade flow (checkout,
plan change, billing portal, invoices) works, but no real money moves. A test
mode account is free and needs no business verification.

Billing is optional: leave the `STRIPE_*` variables empty and the app runs
with billing disabled.

## 1. Create Stripe Account
Go to https://dashboard.stripe.com, create an account, and keep the
**Test mode** toggle on. Use the test keys (`sk_test_...`, `pk_test_...`).

To pay in checkout, use the test card `4242 4242 4242 4242`, any future
expiry date, any CVC and any postcode.

## 2. Create Products and Prices

In Stripe Dashboard → Products → Add Product:

### Starter Plan
- Name: Spotbot Starter
- Price: $49.00 / month (recurring)
- Copy the price ID → set as STRIPE_STARTER_PRICE_ID

### Pro Plan  
- Name: Spotbot Pro
- Price: $149.00 / month (recurring)
- Copy the price ID → set as STRIPE_PRO_PRICE_ID

## 3. Configure Webhook

In Stripe Dashboard → Webhooks → Add Endpoint:
- URL: https://<your-backend>.onrender.com/api/billing/webhook
- Events to listen for:
  ✓ checkout.session.completed
  ✓ customer.subscription.updated
  ✓ customer.subscription.deleted
  ✓ invoice.payment_succeeded
  ✓ invoice.payment_failed

Copy the webhook signing secret → set as STRIPE_WEBHOOK_SECRET

Where each value goes:
- Backend (Render): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `STRIPE_STARTER_PRICE_ID`, `STRIPE_PRO_PRICE_ID`
- Frontend (Vercel): `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`,
  `NEXT_PUBLIC_STRIPE_STARTER_PRICE_ID`, `NEXT_PUBLIC_STRIPE_PRO_PRICE_ID`
  (same price IDs as the backend)

## 4. Enable Customer Portal

In Stripe Dashboard → Settings → Billing → Customer Portal:
- Enable customer portal
- Allow customers to: cancel subscriptions, update payment methods, view invoices

## 5. Test Mode vs Live Mode

This project uses test mode keys (sk_test_..., whsec_...) everywhere. Live
keys (sk_live_...) would need a verified Stripe business account.

Monthly scan and PDF limits (see backend/src/config/plan-limits.ts) reset when a
paid subscription renews, and for every plan (including Free) once a month has
passed since the cycle started.

## 6. Local Webhook Testing

Install Stripe CLI:
  brew install stripe/stripe-cli/stripe-cli

Login:
  stripe login

Forward webhooks to local server:
  stripe listen --forward-to localhost:8000/api/billing/webhook

Use the CLI webhook secret (different from dashboard secret) for local dev.
