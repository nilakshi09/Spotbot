# SpotBot backend

Fastify API, fraud engine and scan worker. For the project overview and local setup, see the [main README](../README.md).

| Command | What it does |
|---|---|
| `npm run dev` | Start with auto-reload at http://localhost:8000 |
| `npm test` | Run the unit tests |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Check types |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run the compiled server |
| `npx drizzle-kit push` | Create or update the database tables |

- **Environment variables:** every variable is explained in [.env.example](.env.example).
- **API docs:** http://localhost:8000/api/docs/ui while the server is running.
- **Plan limits:** [src/config/plan-limits.ts](src/config/plan-limits.ts).
- **Scoring:** [src/engine/scoring.ts](src/engine/scoring.ts), with one file per signal in `src/engine/analyzers/`.
