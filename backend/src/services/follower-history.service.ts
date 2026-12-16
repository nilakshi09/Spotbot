import { and, asc, eq, gte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { followerSnapshots } from '../db/schema/follower-snapshots.js';
import type { FollowerSnapshot } from '../engine/types.js';
import { addDays, todayUtc } from '../engine/history.js';

type Platform = 'instagram' | 'youtube';

// Stores and reads SpotBot's own daily follower history.
export class FollowerHistoryService {
  async recordSnapshot(platform: Platform, handle: string, followers: number, externalId?: string) {
    await db
      .insert(followerSnapshots)
      .values({
        platform,
        handle: handle.toLowerCase(),
        externalId: externalId ?? null,
        snapshotDate: todayUtc(),
        followers,
      })
      .onConflictDoUpdate({
        target: [followerSnapshots.platform, followerSnapshots.handle, followerSnapshots.snapshotDate],
        set: {
          followers,
          externalId: sql`COALESCE(EXCLUDED.external_id, ${followerSnapshots.externalId})`,
        },
      });
  }

  /** Stored snapshots for the last `days` days, oldest first (no gap filling). */
  async getHistory(platform: Platform, handle: string, days = 90): Promise<FollowerSnapshot[]> {
    return db
      .select({ date: followerSnapshots.snapshotDate, followers: followerSnapshots.followers })
      .from(followerSnapshots)
      .where(and(
        eq(followerSnapshots.platform, platform),
        eq(followerSnapshots.handle, handle.toLowerCase()),
        gte(followerSnapshots.snapshotDate, addDays(todayUtc(), -days)),
      ))
      .orderBy(asc(followerSnapshots.snapshotDate));
  }
}

export const followerHistoryService = new FollowerHistoryService();
