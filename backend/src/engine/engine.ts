import { InstagramClient } from '../integrations/instagram.client.js';
import { OpenAIClient } from '../integrations/openai.client.js';
import { YouTubeClient } from '../integrations/youtube.client.js';
import { mapYouTubeProfile, mapYouTubePosts, mapYouTubeComments } from '../integrations/youtube.mapper.js';
import { AnalyzerResult, FollowerSnapshot, FraudAnalysisResult, ProfileData } from './types.js';
import { GrowthVelocityAnalyzer } from './analyzers/growth-velocity.js';
import { EngagementBenchmarkAnalyzer } from './analyzers/engagement-benchmark.js';
import { CommentSentimentAnalyzer } from './analyzers/comment-sentiment.js';
import { SpikeDetectionAnalyzer } from './analyzers/spike-detection.js';
import { computeCompositeScore, classifyRisk, estimateRealReach, generateRiskSummary, hasEnoughEvidence } from './scoring.js';
import { getYouTubeBenchmark } from './benchmarks.js';
import { buildDailySeries, youtubeRoundingStep } from './history.js';

export type ProgressCallback = (step: string, stepsCompleted: number, totalSteps: number) => Promise<void> | void;

/** Returns stored daily follower counts for a handle, oldest first. */
export type FollowerHistoryProvider = (
  platform: 'instagram' | 'youtube',
  handle: string,
) => Promise<FollowerSnapshot[]>;

type Signals = FraudAnalysisResult['signals'];

export class FraudEngine {
  constructor(
    private instagram: InstagramClient,
    private openai: OpenAIClient,
    private getFollowerHistory: FollowerHistoryProvider = async () => [],
  ) {}

  async analyze(platform: 'instagram' | 'youtube', handle: string, onProgress?: ProgressCallback): Promise<FraudAnalysisResult> {
    if (platform === 'youtube') {
      return this.analyzeYouTube(handle, onProgress);
    }

    return this.analyzeInstagram(handle, onProgress);
  }

  // ── Instagram ───────────────────────────────────────────────────────────
  private async analyzeInstagram(handle: string, onProgress?: ProgressCallback): Promise<FraudAnalysisResult> {
    const totalSteps = 6;

    // 1. Fetch profile + recent posts (one Business Discovery call) and our
    //    own stored follower history
    await onProgress?.('fetching_profile', 0, totalSteps);
    const [account, storedHistory] = await Promise.all([
      this.instagram.getAccount(handle, 20),
      this.loadHistory('instagram', handle),
    ]);
    const { profile, posts } = account;
    const followerHistory = buildDailySeries(storedHistory, profile.followers);

    // 2. Run the analyzers
    await onProgress?.('analyzing_engagement', 2, totalSteps);
    const growthVelocity = new GrowthVelocityAnalyzer().analyze(followerHistory);
    const engagementRate = new EngagementBenchmarkAnalyzer().analyze(profile, posts);

    await onProgress?.('detecting_spikes', 3, totalSteps);
    const spikeDetection = new SpikeDetectionAnalyzer().analyze(followerHistory, posts);

    // Instagram's free API doesn't expose comment text, so this signal is
    // reported as unavailable and left out of the score.
    await onProgress?.('analyzing_comments', 4, totalSteps);
    const commentSentiment: AnalyzerResult = {
      score: 0,
      confidence: 0,
      summary: "Comment text isn't available for Instagram accounts, so this signal was skipped.",
      details: { totalAnalyzed: 0, unavailable: true },
    };

    await onProgress?.('computing_score', 5, totalSteps);
    return this.finalize(profile, { growthVelocity, engagementRate, commentSentiment, spikeDetection }, followerHistory);
  }

  // ── YouTube ─────────────────────────────────────────────────────────────
  private async analyzeYouTube(handle: string, onProgress?: ProgressCallback): Promise<FraudAnalysisResult> {
    const youtube = new YouTubeClient();
    const totalSteps = 6;

    // 1. Fetch YouTube data
    await onProgress?.('fetching_channel', 0, totalSteps);
    const channel = await youtube.getChannel(handle);

    await onProgress?.('fetching_videos', 1, totalSteps);
    const [videos, storedHistory] = await Promise.all([
      youtube.getRecentVideos(channel.uploadsPlaylistId, 20),
      this.loadHistory('youtube', handle),
    ]);

    await onProgress?.('fetching_comments', 2, totalSteps);
    const comments = await youtube.getComments(videos, 5);

    // 2. Map to unified format
    const profile = mapYouTubeProfile(channel);
    const mappedPosts = mapYouTubePosts(videos);
    const mappedComments = mapYouTubeComments(comments);

    const followerHistory = buildDailySeries(storedHistory, channel.subscribers);
    // Subscriber counts are rounded, so only jumps of 2+ rounding steps count
    const roundingStep = youtubeRoundingStep(channel.subscribers);

    // 3. Run analyzers
    await onProgress?.('analyzing_engagement', 3, totalSteps);
    const growthVelocity = new GrowthVelocityAnalyzer().analyze(followerHistory, {
      minDailyGain: Math.max(500, 2 * roundingStep),
    });
    const engagementRate = new EngagementBenchmarkAnalyzer().analyzeYouTube(
      channel,
      videos,
      getYouTubeBenchmark(profile.category, channel.subscribers),
    );

    await onProgress?.('analyzing_comments', 4, totalSteps);
    const commentSentiment = await new CommentSentimentAnalyzer(this.openai).analyze(mappedComments);
    const spikeDetection = new SpikeDetectionAnalyzer().analyze(followerHistory, mappedPosts, {
      minSpikeGain: Math.max(1000, 2 * roundingStep),
    });

    await onProgress?.('computing_score', 5, totalSteps);
    return this.finalize(profile, { growthVelocity, engagementRate, commentSentiment, spikeDetection }, followerHistory);
  }

  // ── Shared ──────────────────────────────────────────────────────────────
  private async loadHistory(platform: 'instagram' | 'youtube', handle: string): Promise<FollowerSnapshot[]> {
    try {
      return await this.getFollowerHistory(platform, handle);
    } catch (err) {
      console.warn(`Failed to load follower history for ${platform}:${handle}:`, err);
      return [];
    }
  }

  private finalize(profile: ProfileData, signals: Signals, followerHistory: FollowerSnapshot[]): FraudAnalysisResult {
    // A signal with confidence 0 had no data. If none had data, any score
    // would be made up, so fail the scan instead of reporting "low risk".
    if (Object.values(signals).every((s) => s.confidence === 0)) {
      throw new Error(
        'Not enough public data to score this account (it may have no posts or videos yet).',
      );
    }

    const fraudScore = computeCompositeScore(signals);
    const riskLevel = classifyRisk(fraudScore);
    const realReach = hasEnoughEvidence(signals) ? estimateRealReach(profile.followers, fraudScore) : null;
    const summary = generateRiskSummary(riskLevel, signals);

    return { fraudScore, riskLevel, realReach, summary, signals, profile, followerHistory };
  }
}
