import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { getLastSnapshotRun, runDailySnapshots } from '../jobs/snapshot.job.js';

// Endpoints for scheduled jobs (e.g. a daily GitHub Actions cron).
// Protected by the CRON_SECRET env var, sent as the `x-cron-secret` header.

function secretMatches(provided: string | undefined): boolean {
  if (!env.CRON_SECRET || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(env.CRON_SECRET);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function requireCronSecret(request: FastifyRequest, reply: FastifyReply) {
  if (!env.CRON_SECRET) {
    return reply.status(503).send({ error: 'Scheduled jobs are not enabled (CRON_SECRET not set)' });
  }
  if (!secretMatches(request.headers['x-cron-secret'] as string | undefined)) {
    return reply.status(401).send({ error: 'Invalid cron secret' });
  }
}

export default async function internalRoutes(app: FastifyInstance) {
  // POST /api/internal/snapshots/run — start today's follower snapshots.
  // Returns immediately; the job keeps running in the background.
  app.post('/snapshots/run', { preHandler: requireCronSecret }, async (_request, reply) => {
    const alreadyRunning = getLastSnapshotRun().running;
    runDailySnapshots().catch((err) => app.log.error({ err }, 'Daily follower snapshots failed'));
    return reply.status(202).send({ started: !alreadyRunning, alreadyRunning });
  });

  // GET /api/internal/snapshots/status — result of the last run
  app.get('/snapshots/status', { preHandler: requireCronSecret }, async () => getLastSnapshotRun());
}
