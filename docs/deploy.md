# Deploying SpotBot (free tiers)

| Part | Host | Free tier notes |
|------|------|-----------------|
| Backend (Fastify) | Render web service | Sleeps after 15 min idle; first request wakes it (~30–60 s) |
| Frontend (Next.js) | Vercel | — |
| Postgres | Neon | 0.5 GB |
| Redis | Upstash | 10k commands/day |
| Daily follower snapshots | GitHub Actions | See `.github/workflows/daily-snapshots.yml` |
| Email | Brevo | 300/day |
| Billing | Stripe **test mode** | No real money — see [stripe-setup.md](stripe-setup.md) |

Everything except the database, Redis and JWT secrets is optional: a missing
key turns that feature off instead of breaking the app.

---

## 1. Database (Neon)

Apply the schema once, and again whenever a new file appears in
`backend/drizzle/manual/`:

- **Option A:** from `backend/`, with `DATABASE_URL` pointing at Neon:
  `npx drizzle-kit push`. Read the list of changes it shows before you
  confirm; it compares the whole schema, not only the new tables.
- **Option B:** paste each file from `backend/drizzle/manual/` into the Neon
  SQL editor. Each one is safe to run more than once.

## 2. Backend (Render)

New → Web Service → this repository.

| Setting | Value |
|---------|-------|
| Root directory | `backend` |
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health/live` |

`--include=dev` matters: with `NODE_ENV=production` set, a plain `npm ci`
skips TypeScript and the build fails.

### Environment variables

Required:

| Name | Value |
|------|-------|
| `NODE_ENV` | `production` |
| `FRONTEND_URL` | your Vercel URL, e.g. `https://spotbot.vercel.app` (no trailing slash) |
| `BACKEND_URL` | your Render URL, e.g. `https://spotbot-xxxx.onrender.com` |
| `DATABASE_URL` | Neon connection string |
| `REDIS_URL` | Upstash Redis URL (`rediss://...`) |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | two different random strings, 32+ characters |

Optional (each turns a feature on):

| Feature | Variables |
|---------|-----------|
| YouTube scans | `YOUTUBE_API_KEY` |
| Instagram scans | `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_BUSINESS_ACCOUNT_ID` — see [instagram-setup.md](instagram-setup.md) |
| AI comment analysis | `GROQ_API_KEY` |
| Email | `BREVO_API_KEY`, `EMAIL_FROM` (a sender verified in Brevo), `ADMIN_EMAIL` |
| Google sign-in | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (see below) |
| Billing | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_STARTER_PRICE_ID`, `STRIPE_PRO_PRICE_ID` |
| Daily snapshots | `CRON_SECRET` (16+ random characters) |
| Error tracking | `SENTRY_DSN`, `SENTRY_ENVIRONMENT=production` |

Generate random secrets in PowerShell:

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

## 3. Frontend (Vercel)

New Project → this repository → Root directory `frontend`.

| Name | Value |
|------|-------|
| `NEXT_PUBLIC_API_URL` | your Render URL (same as `BACKEND_URL`) |
| `NEXT_PUBLIC_APP_ENV` | `production` |
| `NEXT_PUBLIC_STRIPE_STARTER_PRICE_ID`, `NEXT_PUBLIC_STRIPE_PRO_PRICE_ID` | same price IDs as the backend (optional) |

`NEXT_PUBLIC_*` values are baked in at build time: redeploy after changing
them.

## 4. Daily follower snapshots (GitHub Actions)

Repository → Settings → Secrets and variables → Actions → New secret:

- `BACKEND_URL`: your Render URL
- `CRON_SECRET`: same value as on Render

Then Actions → "Daily follower snapshots" → Run workflow, to test it once.
GitHub pauses scheduled workflows after 60 days without repository activity;
re-enable it from the Actions tab, or use cron-job.org (free) to send the
same `POST` request.

## 5. Third-party callbacks

- **Google sign-in:** Google Cloud Console → Credentials → your OAuth client →
  Authorized redirect URIs: `https://<render-url>/api/auth/google/callback`
- **Stripe webhook:** `https://<render-url>/api/billing/webhook` (events listed
  in [stripe-setup.md](stripe-setup.md))

## 6. Smoke test after deploy

1. `https://<render-url>/api/health/live` returns `ok`.
2. Sign up, log out, log in. Reload the page: you should stay logged in.
3. Scan a YouTube channel (e.g. `mkbhd`); the report opens with a score.
4. Share the report and open the link in a private window.
5. Billing → upgrade with card `4242 4242 4242 4242`; the plan changes.
6. Download the PDF (needs the Starter plan or higher).
7. Forgot password: the email arrives (needs Brevo).

## Notes

- Login uses a refresh-token cookie sent across sites (Vercel → Render), so
  it is `SameSite=None; Secure` in production. Safari blocks such cookies by
  default, so Safari users must log in again after a reload. Serving both
  apps from one domain (e.g. `app.example.com` and `api.example.com`) avoids
  this.
- The first request after the Render service sleeps is slow. A free uptime
  pinger (see [uptime-monitoring.md](uptime-monitoring.md)) keeps it awake,
  within Render's free monthly hours.
