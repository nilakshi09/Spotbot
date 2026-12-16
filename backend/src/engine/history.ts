import type { FollowerSnapshot } from './types.js';

// Pure helpers for follower history (no database access).

const DAY_MS = 24 * 60 * 60 * 1000;

/** Today's date in UTC as YYYY-MM-DD */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/**
 * Turn stored snapshots into one point per day, which the analyzers expect.
 * Missing days are filled by spreading the change evenly across the gap, so
 * a day the job didn't run never looks like a sudden spike.
 */
export function fillDailyGaps(points: FollowerSnapshot[]): FollowerSnapshot[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const result: FollowerSnapshot[] = [];

  for (const current of sorted) {
    const previous = result[result.length - 1];

    if (previous) {
      const gap = daysBetween(previous.date, current.date);
      if (gap <= 0) {
        result[result.length - 1] = current; // same day: keep the latest value
        continue;
      }
      for (let d = 1; d < gap; d++) {
        result.push({
          date: addDays(previous.date, d),
          followers: Math.round(previous.followers + ((current.followers - previous.followers) * d) / gap),
        });
      }
    }
    result.push(current);
  }

  return result;
}

/** Stored history plus the count just fetched by this scan (as today's point). */
export function buildDailySeries(
  stored: FollowerSnapshot[],
  currentFollowers: number,
  today = todayUtc(),
): FollowerSnapshot[] {
  const withoutToday = stored.filter((p) => p.date !== today);
  return fillDailyGaps([...withoutToday, { date: today, followers: currentFollowers }]);
}

/**
 * YouTube shows subscriber counts rounded to 3 significant figures
 * (21,543,210 → 21,500,000), so counts move in steps of this size. Changes
 * smaller than ~2 steps are rounding, not real spikes.
 */
export function youtubeRoundingStep(subscribers: number): number {
  if (subscribers < 1000) return 1;
  const digits = Math.floor(Math.log10(subscribers)) + 1;
  return 10 ** (digits - 3);
}
