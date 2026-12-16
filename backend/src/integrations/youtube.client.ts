import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { UpstreamError } from '../utils/errors.js';

// YouTube API base URL
const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

// ─────────────────────────────────────────────────────────────────────────────
// Quota notes (free tier = 10,000 units/day)
//   channels.list       1 unit     playlistItems.list  1 unit
//   videos.list         1 unit     commentThreads.list 1 unit
//   search.list       100 units  ← only used as a last-resort fallback
// A typical scan costs ~8 units, so the free tier covers ~1,000 scans/day.
// ─────────────────────────────────────────────────────────────────────────────

export interface YouTubeChannel {
  displayName: string;
  handle: string;
  subscribers: number;
  videoCount: number;
  viewCount: number;
  bio: string;
  profilePictureUrl: string;
  isVerified: boolean;
  category: string;
  channelId: string;
  uploadsPlaylistId: string;
}

export interface YouTubeVideo {
  id: string;
  title: string;
  publishedAt: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
}

export interface YouTubeComment {
  text: string;
  authorName: string;
  likeCount: number;
  publishedAt: string;
}

interface ApiErrorBody {
  error?: { code?: number; message?: string; errors?: { reason?: string }[] };
}

interface ChannelItem {
  id: string;
  snippet?: {
    title?: string;
    description?: string;
    customUrl?: string;
    thumbnails?: { high?: { url?: string }; default?: { url?: string } };
  };
  statistics?: {
    subscriberCount?: string;
    videoCount?: string;
    viewCount?: string;
  };
  contentDetails?: { relatedPlaylists?: { uploads?: string } };
  topicDetails?: { topicCategories?: string[] };
}

export class YouTubeClient {
  private apiKey: string;

  constructor() {
    this.apiKey = env.YOUTUBE_API_KEY ?? '';
  }

  // GET a YouTube API endpoint. Throws a readable error on API failures
  // (bad key, quota exceeded, ...), which the YouTube API reports in the body.
  private async get<T>(endpoint: string, params: Record<string, string>): Promise<T> {
    if (!this.apiKey) {
      throw new Error('YouTube scanning is not configured (YOUTUBE_API_KEY not set)');
    }

    const url = new URL(`${YOUTUBE_API_BASE}/${endpoint}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    url.searchParams.set('key', this.apiKey);

    const res = await fetch(url.toString());
    const body = (await res.json()) as T & ApiErrorBody;

    if (!res.ok || body.error) {
      const reason = body.error?.errors?.[0]?.reason;
      const message = body.error?.message ?? `HTTP ${res.status}`;
      if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
        throw new Error('YouTube daily API quota exceeded. Please try again tomorrow.');
      }
      throw new Error(`YouTube API error (${endpoint}): ${message}`);
    }

    return body;
  }

  private async fetchChannel(params: Record<string, string>): Promise<ChannelItem | null> {
    const data = await this.get<{ items?: ChannelItem[] }>('channels', {
      part: 'snippet,statistics,contentDetails,topicDetails',
      ...params,
    });
    return data.items?.[0] ?? null;
  }

  // Find a channel by @handle, channel ID, or (last resort) by name search.
  async getChannel(handle: string): Promise<YouTubeChannel> {
    const cleanHandle = handle.replace(/^@/, '').trim();

    try {
      let item: ChannelItem | null = null;

      // 1. Channel ID pasted directly (UCxxxxxxxxxxxxxxxxxxxxxx) — 1 unit
      if (/^UC[\w-]{22}$/.test(cleanHandle)) {
        item = await this.fetchChannel({ id: cleanHandle });
      }

      // 2. @handle lookup — 1 unit
      if (!item) {
        item = await this.fetchChannel({ forHandle: `@${cleanHandle}` });
      }

      // 3. Fallback: search by name — 100 units, only when the handle lookup failed
      if (!item) {
        const search = await this.get<{ items?: { snippet: { channelId: string } }[] }>('search', {
          part: 'snippet',
          q: cleanHandle,
          type: 'channel',
          maxResults: '1',
        });
        const channelId = search.items?.[0]?.snippet.channelId;
        if (channelId) item = await this.fetchChannel({ id: channelId });
      }

      if (!item) {
        throw new Error(`YouTube channel not found: ${cleanHandle}`);
      }

      return this.toChannel(item, cleanHandle);
    } catch (error) {
      logger.error({ error, handle }, 'YouTube getChannel failed');
      throw new UpstreamError((error as Error).message);
    }
  }

  private toChannel(item: ChannelItem, handle: string): YouTubeChannel {
    const snippet = item.snippet ?? {};
    const stats = item.statistics ?? {};
    // Topic URLs look like https://en.wikipedia.org/wiki/Video_game_culture —
    // turn them into words the niche detector can match ("video game culture").
    const topics = (item.topicDetails?.topicCategories ?? [])
      .map((url) => decodeURIComponent(url.split('/').pop() ?? '').replace(/_/g, ' '))
      .join(' ');

    return {
      displayName: snippet.title ?? handle,
      handle: snippet.customUrl?.replace(/^@/, '') ?? handle,
      subscribers: parseInt(stats.subscriberCount ?? '0', 10),
      videoCount: parseInt(stats.videoCount ?? '0', 10),
      viewCount: parseInt(stats.viewCount ?? '0', 10),
      bio: snippet.description ?? '',
      profilePictureUrl: snippet.thumbnails?.high?.url ?? snippet.thumbnails?.default?.url ?? '',
      isVerified: false, // YouTube API doesn't expose verification status
      category: topics || 'general',
      channelId: item.id,
      // Every channel's uploads playlist is its ID with "UC" swapped for "UU"
      uploadsPlaylistId: item.contentDetails?.relatedPlaylists?.uploads ?? `UU${item.id.slice(2)}`,
    };
  }

  // Current subscriber counts for many channels — 1 unit per 50 channels.
  // Used by the daily follower-history job. Missing/deleted channels are omitted.
  async getSubscriberCounts(channelIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    for (let i = 0; i < channelIds.length; i += 50) {
      const batch = channelIds.slice(i, i + 50);
      const data = await this.get<{ items?: { id: string; statistics?: { subscriberCount?: string } }[] }>(
        'channels',
        { part: 'statistics', id: batch.join(','), maxResults: '50' },
      );
      for (const item of data.items ?? []) {
        counts.set(item.id, parseInt(item.statistics?.subscriberCount ?? '0', 10));
      }
    }
    return counts;
  }

  // Get the channel's most recent videos with statistics — 2 units
  async getRecentVideos(uploadsPlaylistId: string, count: number = 20): Promise<YouTubeVideo[]> {
    try {
      const playlist = await this.get<{ items?: { contentDetails?: { videoId?: string } }[] }>(
        'playlistItems',
        {
          part: 'contentDetails',
          playlistId: uploadsPlaylistId,
          maxResults: String(Math.min(count, 50)),
        },
      );

      const videoIds = (playlist.items ?? [])
        .map((item) => item.contentDetails?.videoId)
        .filter((id): id is string => Boolean(id));

      if (videoIds.length === 0) return [];

      const videoData = await this.get<{
        items?: {
          id: string;
          snippet?: { title?: string; publishedAt?: string };
          statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
        }[];
      }>('videos', {
        part: 'snippet,statistics',
        id: videoIds.join(','),
      });

      return (videoData.items ?? []).map((video) => ({
        id: video.id,
        title: video.snippet?.title ?? '',
        publishedAt: video.snippet?.publishedAt ?? '',
        viewCount: parseInt(video.statistics?.viewCount ?? '0', 10),
        likeCount: parseInt(video.statistics?.likeCount ?? '0', 10),
        commentCount: parseInt(video.statistics?.commentCount ?? '0', 10),
      }));
    } catch (error) {
      logger.error({ error, uploadsPlaylistId }, 'YouTube getRecentVideos failed');
      return [];
    }
  }

  // Get top comments from the most recent videos — 1 unit per video
  async getComments(videos: YouTubeVideo[], videoCount: number = 5): Promise<YouTubeComment[]> {
    const allComments: YouTubeComment[] = [];

    for (const video of videos.filter((v) => v.commentCount > 0).slice(0, videoCount)) {
      try {
        const data = await this.get<{
          items?: {
            snippet?: {
              topLevelComment?: {
                snippet?: {
                  textOriginal?: string;
                  textDisplay?: string;
                  authorDisplayName?: string;
                  likeCount?: number;
                  publishedAt?: string;
                };
              };
            };
          }[];
        }>('commentThreads', {
          part: 'snippet',
          videoId: video.id,
          maxResults: '40',
          order: 'relevance',
          textFormat: 'plainText',
        });

        for (const item of data.items ?? []) {
          const c = item.snippet?.topLevelComment?.snippet;
          allComments.push({
            text: c?.textOriginal ?? c?.textDisplay ?? '',
            authorName: c?.authorDisplayName ?? '',
            likeCount: c?.likeCount ?? 0,
            publishedAt: c?.publishedAt ?? '',
          });
        }
      } catch {
        // Comments disabled on this video — skip it
        continue;
      }
    }

    return allComments.slice(0, 200);
  }
}

export const youtubeClient = new YouTubeClient();
