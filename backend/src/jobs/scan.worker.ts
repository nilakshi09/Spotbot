import { db } from '../db/client.js';
import { scans } from '../db/schema/scans.js';
import { users } from '../db/schema/users.js';
import { bulkScans, type BulkHandle } from '../db/schema/bulk-scans.js';
import { eq, inArray } from 'drizzle-orm';
import { redis } from '../config/redis.js';
import { scanQueue, UnrecoverableError, type ScanJobData } from './queue.js';
import { FraudEngine } from '../engine/engine.js';
import { InstagramClient } from '../integrations/instagram.client.js';
import { OpenAIClient } from '../integrations/openai.client.js';
import { quotaService } from '../services/quota.service.js';
import { scanCacheKey } from '../services/scan-cache.js';
import { captureMessage } from '../config/sentry.js';
import { track } from '../utils/metrics.js';
import { businessLogger, logger } from '../utils/logger.js';
import { bulkScanService } from '../services/bulk-scan.service.js';
import { followerHistoryService } from '../services/follower-history.service.js';

const instagramClient = new InstagramClient();
const openAIClient = new OpenAIClient();

const SCAN_TIMEOUT_MS = 80_000;
// Unfinished scans younger than this are re-queued after a restart;
// older ones are marked failed and their quota is refunded.
const RECOVERY_WINDOW_MS = 60 * 60 * 1000;

// Helper: update progress in Redis for frontend polling
async function updateProgress(scanId: string, step: string, stepsCompleted: number, totalSteps: number) {
  await redis.setex(`scan:progress:${scanId}`, 300, JSON.stringify({
    step,
    stepsCompleted,
    totalSteps,
    estimatedSecondsRemaining: Math.max(5, (totalSteps - stepsCompleted) * 5),
  })).catch((err) => logger.warn({ err, scanId }, 'Failed to write scan progress'));
}

async function processScan(data: ScanJobData) {
  const { scanId, platform, handle } = data;

  // 1. Update scan status → 'processing'
  await db.update(scans).set({ status: 'processing' }).where(eq(scans.id, scanId));

  businessLogger.scanCreated(scanId, data.userId || data.orgId, platform, handle);
  track.scanCreated();
  const startTime = Date.now();

  try {
    await updateProgress(scanId, 'initializing', 0, 6);

    // 2. Run fraud engine with progress callbacks, with a last-resort timeout
    const engine = new FraudEngine(instagramClient, openAIClient, (p, h) =>
      followerHistoryService.getHistory(p, h, 90),
    );
    let timer: NodeJS.Timeout | undefined;
    const result = await Promise.race([
      engine.analyze(platform, handle, (step, stepsCompleted, totalSteps) =>
        updateProgress(scanId, step, stepsCompleted, totalSteps),
      ),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Scan timed out after ${SCAN_TIMEOUT_MS / 1000} seconds`)),
          SCAN_TIMEOUT_MS,
        );
      }),
    ]).finally(() => clearTimeout(timer));

    // 3. Update scan with results → 'completed'
    await db.update(scans).set({
      status: 'completed',
      fraudScore: result.fraudScore,
      riskLevel: result.riskLevel,
      realReach: result.realReach,
      subScores: result.signals,
      profileData: result.profile,
      // The follower series this score was based on (drawn by the report chart)
      rawData: { followerHistory: result.followerHistory },
      errorMessage: null,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
    }).where(eq(scans.id, scanId));

    // Save today's follower count to build history for future scans.
    // Best-effort: a failure here must not fail the scan.
    const channelId = (result.profile as { extraData?: { channelId?: string } }).extraData?.channelId;
    await followerHistoryService
      .recordSnapshot(platform, handle, result.profile.followers, channelId)
      .catch((err) => logger.warn({ err, scanId }, 'Failed to record follower snapshot'));

    // 4. Cache result in Redis
    await redis.setex(
      scanCacheKey(platform, handle),
      86400, // 24 hours
      JSON.stringify({ scanId, fraudScore: result.fraudScore, riskLevel: result.riskLevel }),
    ).catch((err) => logger.warn({ err, scanId }, 'Failed to cache scan result'));

    await redis.del(`scan:progress:${scanId}`).catch(() => {});

    const durationMs = Date.now() - startTime;
    businessLogger.scanCompleted(scanId, result.fraudScore, durationMs);
    track.scanCompleted(durationMs);

    if (data.bulkScanId !== undefined && data.bulkIndex !== undefined) {
      await bulkScanService.updateProgress(data.bulkScanId, data.bulkIndex, {
        scanId,
        status: 'completed',
        fraudScore: result.fraudScore,
        riskLevel: result.riskLevel,
      }).catch((e) => logger.error({ e }, 'Failed to update bulk progress'));
    }

    if (durationMs > 30_000) {
      logger.warn({ scanId, durationMs }, 'Scan took longer than 30 seconds');
      captureMessage(`Slow scan detected: ${durationMs}ms for ${handle}`, 'warning', {
        scanId,
        handle,
        durationMs,
      });
    }
  } catch (error: unknown) {
    const err = error instanceof Error ? error : new Error(String(error));
    // Errors that retrying cannot fix: fail straight away
    if (/Authentication failed|not found|Invalid .* handle|not configured|quota exceeded|Not enough public data/i.test(err.message)) {
      throw new UnrecoverableError(err.message);
    }
    // Keep the progress key on transient failure so the UI doesn't drop back to step 0
    throw err;
  }
}

async function handleScanFailed(data: ScanJobData, err: Error, attempts: number) {
  logger.error({ scanId: data.scanId, attempts, err: err.message }, 'Scan failed permanently');
  businessLogger.scanFailed(data.scanId, err.message, attempts);
  track.scanFailed();

  await redis.del(`scan:progress:${data.scanId}`).catch(() => {});

  if (data.bulkScanId !== undefined && data.bulkIndex !== undefined) {
    await bulkScanService.updateProgress(data.bulkScanId, data.bulkIndex, {
      scanId: data.scanId,
      status: 'failed',
      error: err.message,
    }).catch((e) => logger.error({ e }, 'Failed to update bulk progress'));
  }

  // Give the quota back: the user got nothing for this scan
  await quotaService.decrementUsage(data.orgId);

  await db.update(scans).set({
    status: 'failed',
    errorMessage: err.message.slice(0, 1000),
  }).where(eq(scans.id, data.scanId));
}

// After a restart the in-memory queue is empty, but the database still has
// scans that were waiting or running. Pick them back up (or fail old ones).
async function recoverInterruptedScans() {
  const unfinished = await db
    .select({
      id: scans.id,
      platform: scans.platform,
      handle: scans.handle,
      userId: scans.userId,
      orgId: users.organizationId,
      createdAt: scans.createdAt,
    })
    .from(scans)
    .innerJoin(users, eq(scans.userId, users.id))
    .where(inArray(scans.status, ['pending', 'processing']));

  if (unfinished.length === 0) return;

  // Map scanId → its slot in an unfinished bulk scan, so bulk progress still updates
  const bulkSlots = new Map<string, { bulkScanId: string; bulkIndex: number }>();
  const openBulkScans = await db
    .select({ id: bulkScans.id, handles: bulkScans.handles })
    .from(bulkScans)
    .where(inArray(bulkScans.status, ['pending', 'processing']));
  for (const bulk of openBulkScans) {
    (bulk.handles as BulkHandle[]).forEach((h, index) => {
      if (h.scanId) bulkSlots.set(h.scanId, { bulkScanId: bulk.id, bulkIndex: index });
    });
  }

  const cutoff = new Date(Date.now() - RECOVERY_WINDOW_MS);
  let requeued = 0;
  let expired = 0;

  for (const scan of unfinished) {
    const job: ScanJobData = {
      scanId: scan.id,
      platform: scan.platform,
      handle: scan.handle,
      userId: scan.userId,
      orgId: scan.orgId,
      ...bulkSlots.get(scan.id),
    };

    if (scan.createdAt >= cutoff) {
      await db.update(scans).set({ status: 'pending' }).where(eq(scans.id, scan.id));
      scanQueue.add(job, requeued * 500);
      requeued++;
    } else {
      await handleScanFailed(job, new Error('Scan was interrupted by a server restart. Please run it again.'), 0);
      expired++;
    }
  }

  logger.info({ requeued, expired }, 'Recovered interrupted scans after startup');
}

let started = false;

export async function startScanWorker() {
  if (started) return;
  started = true;

  scanQueue.process(processScan, handleScanFailed);

  try {
    await recoverInterruptedScans();
  } catch (err) {
    logger.error({ err }, 'Failed to recover interrupted scans');
  }
}
