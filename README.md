<div align="center">

# 🤖 SpotBot

**Fraud detection for influencer marketing agencies.**

Know if the audience is real before you sign the deal.

[![License: MIT](https://img.shields.io/badge/License-MIT-cyan.svg)](./LICENSE)
[![Frontend: Next.js](https://img.shields.io/badge/Frontend-Next.js-black?logo=next.js)](./frontend)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![CI](https://img.shields.io/github/actions/workflow/status/your-username/Spotbot2/ci.yml?label=CI&logo=github)](../../actions)

---

[Live Demo](#demo) · [How It Works](#architecture) · [Getting Started](#getting-started) · [Contributing](#contributing)

</div>

## The Problem

Influencer marketing agencies spend millions on creator partnerships — but up to **40% of influencer followers are fake**. Manual vetting takes days, enterprise tools cost $1,500+/month, and neither gives you a result before the contract is signed.

## The Solution

SpotBot scans any Instagram or YouTube handle in **under 60 seconds** and returns a multi-signal fraud score. No onboarding. No sales call. Just the truth.

### How It Works

| Signal | What It Detects |
|---|---|
| 📈 **Growth Velocity** | Sudden follower spikes from purchased followers |
| 📊 **Engagement Benchmark** | Abnormally low engagement vs. niche peers |
| 💬 **Comment Analysis** | Bot-pattern language in comment sections |
| ⚡ **Spike Detection** | Follower bursts uncorrelated with content |

## Architecture

```
Spotbot/
├── frontend/            # Next.js app — landing page + dashboard
│   ├── app/             # App Router pages (auth, dashboard, public reports)
│   ├── components/      # React components (report, billing, team, sections, ui)
│   ├── hooks/           # React Query hooks for every API call
│   └── lib/             # API client, auth, formatting helpers
│
├── backend/             # Fastify API + fraud engine + scan worker
│   └── src/
│       ├── engine/      # Fraud model: 4 analyzers + weighted scoring
│       ├── integrations/# YouTube, Instagram, Groq, Stripe clients
│       ├── jobs/        # Scan queue + worker, cleanup jobs
│       ├── routes/      # REST endpoints
│       ├── services/    # Business logic
│       └── db/          # Drizzle schema + client
│
├── docs/                # Project documentation
└── .github/workflows/   # CI
```

> See [docs/architecture.md](./docs/architecture.md) for a detailed architecture overview.

## Getting Started

### Prerequisites

- **Node.js** ≥ 20
- **Docker** (for local Postgres + Redis) — or free hosted Neon/Upstash databases

### 1. Databases

```bash
docker compose up -d
```

### 2. Backend

```bash
cd backend
cp .env.example .env     # only the REQUIRED block is needed to boot
npm install
npx drizzle-kit migrate
npm run dev              # http://localhost:8000
```

All third-party services (YouTube, Instagram, Groq, email, Stripe) are optional and have free tiers —
leave a key blank and that feature degrades gracefully.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev              # http://localhost:3000
```

Set `NEXT_PUBLIC_API_URL=http://localhost:8000` in `frontend/.env.local`.

### Tests

```bash
cd backend && npm test
```

## Deployment

Runs entirely on free tiers (Render, Vercel, Neon, Upstash, GitHub Actions,
Brevo, Stripe test mode). Step-by-step guide: [docs/deploy.md](docs/deploy.md).

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS v4, TanStack Query, Recharts |
| **Backend** | Fastify 5, TypeScript, Drizzle ORM, PostgreSQL, Redis, BullMQ |
| **Data** | YouTube Data API v3, Groq (LLM comment classification) |
| **CI/CD** | GitHub Actions |
| **Deployment** | Vercel (frontend), Render (backend), Neon (Postgres), Upstash (Redis) |

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

Distributed under the MIT License. See [LICENSE](./LICENSE) for details.

---

<div align="center">

**Built with ☕ and a mission to make influencer marketing honest.**

</div>
