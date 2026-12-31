<div align="center">

# 🤖 SpotBot

**Check if an influencer's audience is real before you pay for it.**

SpotBot scans a public Instagram or YouTube account and returns a fraud score from 0 to 100, with the evidence behind it.

[![CI](https://github.com/nilakshi09/Spotbot/actions/workflows/ci.yml/badge.svg)](https://github.com/nilakshi09/Spotbot/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](./frontend)
[![Fastify](https://img.shields.io/badge/Fastify-5-black?logo=fastify)](./backend)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

### [🚀 Live demo](https://spotbot-sigma.vercel.app) · [📖 API docs](https://spotbot-cn36.onrender.com/api/docs/ui)

</div>

> The demo runs on free hosting. If nobody has used it for a while, the first request can take up to a minute while the server wakes up.

## Features

- **Fraud score** from four signals, each shown with its own result and explanation
- **Instagram and YouTube** support through their official APIs
- **PDF reports** and public share links that expire
- **Dashboard** with scan history, risk breakdown and trends
- **Bulk scanning** from a CSV file
- **Teams**, API keys and white-label branding
- **Sign-in** with email or Google

### Try it

Sign up on the [live demo](https://spotbot-sigma.vercel.app) and scan one of these Instagram accounts: `virat.kohli`, `nasa` or `zomato`.

## How the score works

| Signal | Weight | What it looks for |
|---|---|---|
| Engagement rate | 30% | Likes and comments that are too low, or suspiciously high, for the account's size and niche |
| Follower growth | 25% | Unusual jumps in the daily growth rate |
| Comment authenticity | 25% | Generic, emoji-only and spam comments, found with rules and an LLM |
| Follower spikes | 20% | Sudden bursts of followers |

| Score | Risk |
|---|---|
| 0–29 | Low |
| 30–59 | Medium |
| 60–100 | High |

**Missing data is never counted as clean.** A signal with nothing to measure is left out, and the other weights are adjusted. If only one signal has data, the score can't go above Medium and the report says it is based on limited data.

### Limits to know about

- Instagram only allows scanning **public Business and Creator accounts**, and its API doesn't share comment text. Comment analysis therefore works on YouTube only.
- Neither API provides past follower counts, so SpotBot records them itself once a day. After the first scan, the growth signal needs **7 days** of history and the spike signal needs **14**.
- Engagement benchmarks are estimates. A score is a hint about where to look, not proof of fraud.

## Architecture

```mermaid
flowchart LR
    User([Browser]) --> Web[Next.js app<br/>Vercel]
    Web --> API[Fastify API<br/>Render]
    API --> Queue[In-process<br/>scan queue]
    Queue --> Engine[Fraud engine<br/>4 signals]
    Engine --> YT[YouTube<br/>Data API]
    Engine --> IG[Instagram<br/>Graph API]
    Engine --> LLM[Groq LLM]
    API --> DB[(PostgreSQL<br/>Neon)]
    API --> Cache[(Redis<br/>Upstash)]
    Cron[GitHub Actions<br/>daily] --> API
```

1. A scan request is checked against the plan's monthly limit and added to the queue.
2. The worker fetches public data and runs the four analyzers.
3. The result is saved in Postgres and cached in Redis for 24 hours.
4. Every day, GitHub Actions triggers a job that records follower counts for scanned accounts.

### Decisions worth reading

- **Queue inside the API process.** It avoids paying for a separate worker. Unfinished scans are picked up again after a restart, and failed scans are not charged to the user.
- **Optional integrations.** Only Postgres, Redis and two secrets are required. A missing API key switches off that feature instead of breaking the app.
- **First-party login cookie.** Auth calls are proxied through the frontend's domain, so sign-in works in browsers that block third-party cookies.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4, TanStack Query, Recharts, Framer Motion |
| Backend | Node.js, Fastify 5, TypeScript, Drizzle ORM, Zod |
| Data | PostgreSQL, Redis |
| Integrations | YouTube Data API, Instagram Graph API, Groq, Google OAuth, Brevo, Stripe |
| Testing and CI | Vitest, ESLint, GitHub Actions |
| Hosting | Vercel, Render, Neon, Upstash (all free tiers) |

## Run it locally

You need **Node.js 22** and **Docker**.

**1. Start Postgres and Redis**

```bash
docker compose up -d
```

**2. Start the backend** at http://localhost:8000

```bash
cd backend
npm install
cp .env.example .env
npx drizzle-kit push
npm run dev
```

The example values are enough to start the server. To run real scans, add a `YOUTUBE_API_KEY` or the Instagram values to `.env`.

**3. Start the frontend** at http://localhost:3000, in a second terminal

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

**4. Run the tests**

```bash
cd backend
npm test
```

## Project structure

```
Spotbot/
├── frontend/
│   ├── app/              Pages: landing, auth, dashboard, public reports
│   ├── components/       UI components
│   ├── hooks/            Data fetching
│   └── lib/              API client, plans, helpers
├── backend/
│   ├── src/engine/       Analyzers, benchmarks and scoring
│   ├── src/integrations/ YouTube, Instagram, Groq and Stripe clients
│   ├── src/jobs/         Scan queue, worker and daily snapshots
│   ├── src/routes/       REST endpoints
│   ├── src/services/     Business logic
│   ├── src/db/           Database schema
│   └── tests/            Unit tests
├── docs/                 Setup guides
└── .github/workflows/    CI and the daily snapshot job
```

## Guides

- [Deploy it on free tiers](docs/deploy.md)
- [Connect Instagram](docs/instagram-setup.md)
- [Set up billing in Stripe test mode](docs/stripe-setup.md)

## Author

**Nilakshi Rahangdale** · [@nilakshi09](https://github.com/nilakshi09)

Released under the [MIT License](LICENSE).
