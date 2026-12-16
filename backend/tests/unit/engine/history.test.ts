import { describe, it, expect } from 'vitest';
import { fillDailyGaps, buildDailySeries, youtubeRoundingStep, addDays } from '../../../src/engine/history';
import { GrowthVelocityAnalyzer } from '../../../src/engine/analyzers/growth-velocity';
import { SpikeDetectionAnalyzer } from '../../../src/engine/analyzers/spike-detection';

describe('fillDailyGaps', () => {
  it('fills missing days by spreading the change evenly', () => {
    const series = fillDailyGaps([
      { date: '2026-12-01', followers: 1000 },
      { date: '2026-12-04', followers: 1300 },
    ]);
    expect(series).toEqual([
      { date: '2026-12-01', followers: 1000 },
      { date: '2026-12-02', followers: 1100 },
      { date: '2026-12-03', followers: 1200 },
      { date: '2026-12-04', followers: 1300 },
    ]);
  });

  it('sorts input and keeps the latest value for duplicate days', () => {
    const series = fillDailyGaps([
      { date: '2026-12-02', followers: 50 },
      { date: '2026-12-01', followers: 10 },
      { date: '2026-12-02', followers: 60 },
    ]);
    expect(series).toEqual([
      { date: '2026-12-01', followers: 10 },
      { date: '2026-12-02', followers: 60 },
    ]);
  });
});

describe('buildDailySeries', () => {
  it("adds the scan's current count as today's point", () => {
    const series = buildDailySeries(
      [{ date: '2026-12-14', followers: 900 }, { date: '2026-12-16', followers: 999 }],
      1000,
      '2026-12-16',
    );
    expect(series.at(-1)).toEqual({ date: '2026-12-16', followers: 1000 });
    expect(series.map((p) => p.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16']);
  });

  it('works with no stored history', () => {
    expect(buildDailySeries([], 500, '2026-12-16')).toEqual([{ date: '2026-12-16', followers: 500 }]);
  });
});

describe('youtubeRoundingStep', () => {
  it('matches YouTube rounding to 3 significant figures', () => {
    expect(youtubeRoundingStep(950)).toBe(1);
    expect(youtubeRoundingStep(12_345)).toBe(100);
    expect(youtubeRoundingStep(456_000)).toBe(1_000);
    expect(youtubeRoundingStep(21_500_000)).toBe(100_000);
  });
});

describe('rounded YouTube counts are not mistaken for spikes', () => {
  // A 21.5M channel growing ~10k/day shows as flat days with occasional
  // +100k rounding jumps.
  const start = '2026-09-01';
  const history = Array.from({ length: 60 }, (_, i) => ({
    date: addDays(start, i),
    followers: 21_500_000 + Math.floor((i * 10_000) / 100_000) * 100_000,
  }));
  const step = youtubeRoundingStep(21_500_000);

  it('growth velocity ignores single rounding steps', () => {
    const result = new GrowthVelocityAnalyzer().analyze(history, { minDailyGain: 2 * step });
    expect(result.score).toBe(0);
  });

  it('spike detection ignores single rounding steps', () => {
    const result = new SpikeDetectionAnalyzer().analyze(history, [], { minSpikeGain: 2 * step });
    expect(result.details.totalSpikes).toBe(0);
  });

  it('without the rounding guard, the same data would look suspicious', () => {
    const result = new SpikeDetectionAnalyzer().analyze(history, []);
    expect(result.details.totalSpikes as number).toBeGreaterThan(0);
  });
});
