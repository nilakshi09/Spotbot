import { pgTable, uuid, varchar, integer, date, timestamp, uniqueIndex, index } from 'drizzle-orm/pg-core';
import { platformEnum } from './scans.js';

// One follower/subscriber count per account per day. SpotBot builds this
// history itself (on every scan + a daily job) instead of paying for a
// third-party history API. It feeds the growth-velocity and spike signals.
export const followerSnapshots = pgTable('follower_snapshots', {
  id: uuid('id').primaryKey().defaultRandom(),
  platform: platformEnum('platform').notNull(),
  handle: varchar('handle', { length: 255 }).notNull(), // lower-case, no @
  // Stable platform ID (YouTube channel ID) so the daily job can batch lookups
  externalId: varchar('external_id', { length: 255 }),
  snapshotDate: date('snapshot_date', { mode: 'string' }).notNull(), // YYYY-MM-DD (UTC)
  followers: integer('followers').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('follower_snapshots_account_date_idx').on(table.platform, table.handle, table.snapshotDate),
  index('follower_snapshots_date_idx').on(table.snapshotDate),
]);
