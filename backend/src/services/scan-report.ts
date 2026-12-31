import type { scans, SubScores } from '../db/schema/scans.js';
import type { AnalyzerResult } from '../engine/types.js';
import { generateRiskSummary, hasEnoughEvidence } from '../engine/scoring.js';

// Turns a completed scan row into the report shape the frontend renders
// (frontend/types/scan.ts → ScanResult). Used by both the private report
// (GET /api/scans/:id) and the public shared report.

type ScanRow = typeof scans.$inferSelect;
type SignalKey = keyof SubScores;
type Risk = 'low' | 'medium' | 'high';

const SIGNAL_LABELS: Record<SignalKey, { instagram: string; youtube: string }> = {
  engagementRate: { instagram: 'Engagement Rate', youtube: 'Engagement Rate' },
  growthVelocity: { instagram: 'Follower Growth', youtube: 'Subscriber Growth' },
  spikeDetection: { instagram: 'Follower Spikes', youtube: 'Subscriber Spikes' },
  commentSentiment: { instagram: 'Comment Authenticity', youtube: 'Comment Authenticity' },
};

const SIGNAL_ORDER: SignalKey[] = ['engagementRate', 'growthVelocity', 'spikeDetection', 'commentSentiment'];

export function scoreToRisk(score: number): Risk {
  if (score < 30) return 'low';
  if (score < 60) return 'medium';
  return 'high';
}

function confidenceLabel(confidence: number): string {
  if (confidence >= 0.8) return 'High confidence';
  if (confidence >= 0.5) return 'Medium confidence';
  return 'Low confidence';
}

export interface ReportSignal {
  key: SignalKey;
  label: string;
  value: string;
  risk: Risk;
  score: number;
  confidence: number;
  insufficientData: boolean;
  description?: string;
}

export function toReportSignals(subScores: SubScores | null, platform: 'instagram' | 'youtube'): ReportSignal[] {
  if (!subScores) return [];

  return SIGNAL_ORDER.flatMap((key) => {
    const signal = subScores[key] as AnalyzerResult | undefined;
    if (!signal) return [];

    const insufficientData = signal.confidence === 0;
    return [{
      key,
      label: SIGNAL_LABELS[key][platform],
      value: signal.summary,
      risk: scoreToRisk(signal.score),
      score: signal.score,
      confidence: signal.confidence,
      insufficientData,
      description: insufficientData
        ? 'Not included in the fraud score'
        : `${confidenceLabel(signal.confidence)} · weighted into the fraud score`,
    }];
  });
}

export function toScanReport(scan: ScanRow) {
  const profile = scan.profileData ?? {
    displayName: '', followers: 0, following: 0, posts: 0, bio: '',
    profilePictureUrl: '', isVerified: false, category: '',
  };
  const fraudScore = scan.fraudScore ?? 0;
  const riskLevel: Risk = scan.riskLevel ?? scoreToRisk(fraudScore);
  const signals = toReportSignals(scan.subScores, scan.platform);

  const engagement = scan.subScores?.engagementRate;
  const engagementDetails =
    engagement && engagement.confidence > 0 && typeof engagement.details?.accountER === 'number'
      ? engagement.details
      : undefined;

  const followers = profile.followers ?? 0;
  const estimatedReal = scan.realReach ?? followers;

  const rawHistory = (scan.rawData as { followerHistory?: { date: string; followers: number }[] } | null)
    ?.followerHistory ?? [];

  const subScores = scan.subScores as unknown as Record<string, AnalyzerResult> | null;
  // Checked here too, so reports saved before this rule also hide the estimate
  const canEstimateReach = subScores !== null && hasEnoughEvidence(subScores);

  const availableSignals = signals.filter((s) => !s.insufficientData).length;

  return {
    id: scan.id,
    status: scan.status,
    platform: scan.platform,
    handle: scan.handle,
    fraudScore,
    // Report components expect upper-case risk levels
    riskLevel: riskLevel.toUpperCase() as 'LOW' | 'MEDIUM' | 'HIGH',
    riskSummary: subScores ? generateRiskSummary(riskLevel, subScores) : '',
    realReach: canEstimateReach
      ? {
          estimatedReal,
          total: followers,
          percentage: followers > 0 ? Math.round((estimatedReal / followers) * 100) : 0,
        }
      : null,
    dataQuality: availableSignals === signals.length ? 'full' : 'partial',
    signalsUsed: availableSignals,
    signalsTotal: signals.length,
    profile: { ...profile, platform: scan.platform },
    signals,
    engagementDetails,
    followerHistory: rawHistory.map((p) => ({ date: p.date, count: p.followers })),
    cached: false,
    createdAt: scan.createdAt,
    expiresAt: scan.expiresAt,
  };
}
