import { describe, it, expect } from 'vitest';
import { toScanReport, toReportSignals } from '../../../src/services/scan-report';
import { computeCompositeScore } from '../../../src/engine/scoring';

const signal = (score: number, confidence: number, summary = 's', details: Record<string, unknown> = {}) => ({
  score, confidence, summary, details,
});

const subScores = {
  engagementRate: signal(70, 1, 'Engagement is low', { accountER: 0.5, benchmarkER: 2, ratio: 0.25 }),
  growthVelocity: signal(0, 0, 'Not enough follower history yet'),
  spikeDetection: signal(0, 0, 'Not enough follower history yet'),
  commentSentiment: signal(40, 0.5, '30% bot comments'),
};

const baseScan = {
  id: 'scan_1',
  userId: 'user_1',
  platform: 'youtube' as const,
  handle: 'somechannel',
  status: 'completed' as const,
  fraudScore: 61,
  realReach: 60_000,
  riskLevel: 'high' as const,
  subScores,
  profileData: {
    displayName: 'Some Channel', followers: 100_000, following: 0, posts: 50,
    bio: '', profilePictureUrl: '', isVerified: false, category: 'tech',
  },
  rawData: null,
  errorMessage: null,
  retryCount: 0,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  expiresAt: null,
};

describe('computeCompositeScore', () => {
  it('leaves out signals with no data (confidence 0)', () => {
    const score = computeCompositeScore({
      engagementRate: signal(80, 1),
      growthVelocity: signal(80, 1),
      spikeDetection: signal(0, 0),
      commentSentiment: signal(0, 0),
    });
    expect(score).toBe(80);
  });

  it('never calls an account high risk on one signal alone', () => {
    const withMissing = computeCompositeScore({
      engagementRate: signal(80, 1),
      growthVelocity: signal(0, 0),
      spikeDetection: signal(0, 0),
      commentSentiment: signal(0, 0),
    });
    // Only engagement had data, so the score is engagement's score — not
    // dragged down toward 0 by signals that had nothing to measure.
    // It is capped at "medium", because one signal is not enough for a verdict.
    expect(withMissing).toBe(59);
  });
});

describe('toReportSignals', () => {
  it('returns a list in a fixed order with platform-specific labels', () => {
    const signals = toReportSignals(subScores, 'youtube');
    expect(signals.map((s) => s.key)).toEqual([
      'engagementRate', 'growthVelocity', 'spikeDetection', 'commentSentiment',
    ]);
    expect(signals[1].label).toBe('Subscriber Growth');
    expect(toReportSignals(subScores, 'instagram')[1].label).toBe('Follower Growth');
  });

  it('marks no-data signals as insufficient', () => {
    const signals = toReportSignals(subScores, 'youtube');
    expect(signals.find((s) => s.key === 'growthVelocity')!.insufficientData).toBe(true);
    expect(signals.find((s) => s.key === 'engagementRate')!.insufficientData).toBe(false);
    expect(signals.find((s) => s.key === 'engagementRate')!.risk).toBe('high');
  });

  it('handles a scan without sub-scores', () => {
    expect(toReportSignals(null, 'instagram')).toEqual([]);
  });
});

describe('toScanReport', () => {
  it('produces the shape the report page renders', () => {
    const report = toScanReport(baseScan);
    expect(report.riskLevel).toBe('HIGH');
    expect(report.realReach).toEqual({ estimatedReal: 60_000, total: 100_000, percentage: 60 });
    expect(Array.isArray(report.signals)).toBe(true);
    expect(report.engagementDetails).toMatchObject({ accountER: 0.5, benchmarkER: 2 });
    expect(report.dataQuality).toBe('partial');
    expect(report.signalsUsed).toBe(2);
    expect(report.riskSummary).toContain('strong signs');
  });

  it('does not estimate reach or claim manipulation from one signal', () => {
    const report = toScanReport({
      ...baseScan,
      subScores: { ...subScores, commentSentiment: signal(0, 0) },
    });
    expect(report.realReach).toBeNull();
    expect(report.riskSummary).not.toContain('manipulation');
    expect(report.riskSummary).toContain('Only 1 of 4 signals');
  });

  it('maps stored follower history to chart points', () => {
    const report = toScanReport({
      ...baseScan,
      rawData: { followerHistory: [{ date: '2026-12-01', followers: 1000 }] },
    });
    expect(report.followerHistory).toEqual([{ date: '2026-12-01', count: 1000 }]);
  });
});
