import { and, eq, gte, isNotNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { scans } from '../db/schema/scans.js';
import { followerSnapshots } from '../db/schema/follower-snapshots.js';
import { InstagramClient } from '../integrations/instagram.client.js';
import { YouTubeClient } from '../integrations/youtube.client.js';
import { getAvailablePlatforms } from '../integrations/platforms.js';
import { followerHistoryService } from '../services/follower-history.service.js';
import { todayUtc } from '../engine/history.js';
import { logger } from '../utils/logger.js';

// ─────────────────────────────────────────────────────────────────────────────
// Daily follower snapshots
//
// Once a day, record the current follower count of every account that was
// scanned recently. Over time this builds the history the growth-velocity and
// spike signals need — for free, instead of a paid history API.
//
// Cost per run: YouTube ≈ 1 API unit per 50 channels; Instagram = 1 call per
// account (capped per run to stay well under the ~200/hour limit).
// ─────────────────────────────────────────────────────────────────────────────

/** Keep tracking an account for this many days after its last scan */
const TRACK_DAYS = 30;
/** Max Instagram lookups per run (Business Discovery allows ~200/hour) */
const MAX_INSTAGRAM_PER_RUN = 150;
/** Pause between Instagram lookups */
const INSTAGRAM_DELAY_MS = 1000;

export interface SnapshotRunResult {
  date: string;
  tracked: number;
  alreadyDone: number;
  recorded: number;
  failed: number;
  skippedPlatforms: string[];
  deferred: number; // Instagram accounts left for the next run (per-run cap)
  durationMs: number;
}

let running: Promise<SnapshotRunResult> | null = null;
let lastResult: SnapshotRunResult | null = null;

export function getLastSnapshotRun() {
  return { running: running !== null, lastResult };
}

/** Runs the job unless a run is already in progress (then returns that run). */
export function runDailySnapshots(): Promise<SnapshotRunResult> {
  if (!running) {
    running = doRun()
      .then((result) => {
        lastResult = result;
        logger.info(result, 'Daily follower snapshots finished');
        return result;
      })
      .finally(() => {
        running = null;
      });
  }
  return running;
}

/** True if today's run already happened in this process. */
export function snapshotsDoneToday(): boolean {
  return lastResult?.date === todayUtc();
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function doRun(): Promise<SnapshotRunResult> {
  const startedAt = Date.now();
  const today = todayUtc();
  const available = getAvailablePlatforms();
  const since = new Date(Date.now() - TRACK_DAYS * 24 * 60 * 60 * 1000);

  // Accounts scanned successfully in the last TRACK_DAYS days
  const tracked = await db
    .selectDistinct({ platform: scans.platform, handle: scans.handle })
    .from(scans)
    .where(and(eq(scans.status, 'completed'), gte(scans.createdAt, since)));

  // Skip accounts that already have today's snapshot (e.g. scanned today)
  const doneToday = await db
    .select({ platform: followerSnapshots.platform, handle: followerSnapshots.handle })
    .from(followerSnapshots)
    .where(eq(followerSnapshots.snapshotDate, today));
  const doneKeys = new Set(doneToday.map((r) => `${r.platform}:${r.handle}`));
  const todo = tracked.filter((a) => !doneKeys.has(`${a.platform}:${a.handle}`));

  const result: SnapshotRunResult = {
    date: today,
    tracked: tracked.length,
    alreadyDone: tracked.length - todo.length,
    recorded: 0,
    failed: 0,
    skippedPlatforms: [],
    deferred: 0,
    durationMs: 0,
  };

  // ── YouTube: batch by channel ID ──────────────────────────────────────────
  const youtubeTodo = todo.filter((a) => a.platform === 'youtube');
  if (youtubeTodo.length > 0 && !available.youtube) {
    result.skippedPlatforms.push('youtube');
  } else if (youtubeTodo.length > 0) {
    const youtube = new YouTubeClient();

    // Channel IDs saved by earlier snapshots
    const known = await db
      .selectDistinctOn([followerSnapshots.handle], {
        handle: followerSnapshots.handle,
        externalId: followerSnapshots.externalId,
      })
      .from(followerSnapshots)
      .where(and(eq(followerSnapshots.platform, 'youtube'), isNotNull(followerSnapshots.externalId)))
      .orderBy(followerSnapshots.handle, sql`${followerSnapshots.snapshotDate} DESC`);
    const channelIdByHandle = new Map(known.map((k) => [k.handle, k.externalId!]));

    // Look up any channel we don't have an ID for yet (1 unit each)
    for (const account of youtubeTodo) {
      if (channelIdByHandle.has(account.handle)) continue;
      try {
        const channel = await youtube.getChannel(account.handle);
        channelIdByHandle.set(account.handle, channel.channelId);
      } catch (err) {
        result.failed++;
        logger.warn({ err, handle: account.handle }, 'Snapshot: YouTube channel lookup failed');
      }
    }

    const handles = youtubeTodo.map((a) => a.handle).filter((h) => channelIdByHandle.has(h));
    try {
      const counts = await youtube.getSubscriberCounts(handles.map((h) => channelIdByHandle.get(h)!));
      for (const handle of handles) {
        const channelId = channelIdByHandle.get(handle)!;
        const subscribers = counts.get(channelId);
        if (subscribers === undefined) {
          result.failed++;
          continue;
        }
        await followerHistoryService.recordSnapshot('youtube', handle, subscribers, channelId);
        result.recorded++;
      }
    } catch (err) {
      result.failed += handles.length;
      logger.warn({ err }, 'Snapshot: YouTube batch lookup failed');
    }
  }

  // ── Instagram: one call per account, paced ────────────────────────────────
  const instagramTodo = todo.filter((a) => a.platform === 'instagram');
  if (instagramTodo.length > 0 && !available.instagram) {
    result.skippedPlatforms.push('instagram');
  } else if (instagramTodo.length > 0) {
    const instagram = new InstagramClient();
    const batch = instagramTodo.slice(0, MAX_INSTAGRAM_PER_RUN);
    result.deferred = instagramTodo.length - batch.length;

    for (const account of batch) {
      try {
        const followers = await instagram.getFollowerCount(account.handle);
        await followerHistoryService.recordSnapshot('instagram', account.handle, followers);
        result.recorded++;
      } catch (err) {
        result.failed++;
        const message = (err as Error).message;
        logger.warn({ handle: account.handle, err: message }, 'Snapshot: Instagram lookup failed');
        // Token problems or rate limits affect every account: stop this run
        if (/Authentication failed|rate limit/i.test(message)) break;
      }
      await sleep(INSTAGRAM_DELAY_MS);
    }
  }

  result.durationMs = Date.now() - startedAt;
  return result;
}
