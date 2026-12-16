import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

// ─────────────────────────────────────────────────────────────────────────────
// Instagram via the Graph API "Business Discovery" endpoint (free).
//
// Using your own Instagram Business/Creator account, it returns public data
// about any other Business or Creator account: profile, follower count, and
// recent posts with like/comment counts. It does NOT return comment text, and
// it cannot see personal accounts. One scan = one API call; the limit is
// ~200 calls per hour per token. Setup steps: docs/instagram-setup.md
// ─────────────────────────────────────────────────────────────────────────────

export interface InstagramProfile {
  displayName: string;
  handle: string;
  followers: number;
  following: number;
  posts: number;
  bio: string;
  profilePictureUrl: string;
  isVerified: boolean;
  category: string;
}

export interface InstagramPost {
  id: string;
  timestamp: string;
  likes: number;
  commentsCount: number;
  caption: string;
}

export interface InstagramComment {
  text: string;
  username: string;
  timestamp: string;
}

export interface InstagramAccount {
  profile: InstagramProfile;
  posts: InstagramPost[];
  /** Posts whose owner hid the like count (excluded from `posts`) */
  hiddenLikePosts: number;
}

interface BusinessDiscoveryResponse {
  business_discovery?: {
    username?: string;
    name?: string;
    biography?: string;
    website?: string;
    followers_count?: number;
    follows_count?: number;
    media_count?: number;
    profile_picture_url?: string;
    media?: {
      data?: {
        id: string;
        timestamp?: string;
        like_count?: number;
        comments_count?: number;
        caption?: string;
      }[];
    };
  };
  error?: { message?: string; code?: number; error_subcode?: number };
}

export class InstagramClient {
  get isConfigured(): boolean {
    return Boolean(env.INSTAGRAM_ACCESS_TOKEN && env.INSTAGRAM_BUSINESS_ACCOUNT_ID);
  }

  // One Business Discovery call for `username`, requesting `fields`
  private async discover(username: string, fields: string) {
    if (!this.isConfigured) {
      throw new Error('Instagram scanning is not configured on this server yet');
    }

    const url = new URL(
      `https://graph.facebook.com/${env.META_GRAPH_API_VERSION}/${env.INSTAGRAM_BUSINESS_ACCOUNT_ID}`,
    );
    url.searchParams.set('fields', `business_discovery.username(${username}){${fields}}`);
    url.searchParams.set('access_token', env.INSTAGRAM_ACCESS_TOKEN!);

    const res = await fetch(url.toString());
    const body = (await res.json()) as BusinessDiscoveryResponse;

    if (body.error || !res.ok) {
      throw this.toError(body.error, username, res.status);
    }
    if (!body.business_discovery) {
      throw new Error(`Instagram account @${username} not found`);
    }
    return body.business_discovery;
  }

  /** Just the follower count — used by the daily follower-history job. */
  async getFollowerCount(handle: string): Promise<number> {
    const account = await this.discover(handle.replace(/^@/, '').trim(), 'followers_count');
    return account.followers_count ?? 0;
  }

  async getAccount(handle: string, postCount: number = 20): Promise<InstagramAccount> {
    const username = handle.replace(/^@/, '').trim();
    const account = await this.discover(
      username,
      'username,name,biography,website,followers_count,follows_count,media_count,profile_picture_url,' +
        `media.limit(${postCount}){id,timestamp,like_count,comments_count,caption}`,
    );

    const media = account.media?.data ?? [];
    const withLikes = media.filter((m) => typeof m.like_count === 'number');

    return {
      profile: {
        displayName: account.name || account.username || username,
        handle: account.username ?? username,
        followers: account.followers_count ?? 0,
        following: account.follows_count ?? 0,
        posts: account.media_count ?? 0,
        bio: account.biography ?? '',
        profilePictureUrl: account.profile_picture_url ?? '',
        isVerified: false, // not exposed by Business Discovery
        category: '', // not exposed; the engine detects the niche from the bio
      },
      posts: withLikes.map((m) => ({
        id: m.id,
        timestamp: m.timestamp ?? '',
        likes: m.like_count ?? 0,
        commentsCount: m.comments_count ?? 0,
        caption: m.caption ?? '',
      })),
      hiddenLikePosts: media.length - withLikes.length,
    };
  }

  // Turn Graph API errors into messages a user can act on. The scan worker
  // treats "not found", "not configured" and "Authentication failed" as final
  // (no retries); anything else (rate limits, outages) is retried.
  private toError(
    error: BusinessDiscoveryResponse['error'],
    username: string,
    status: number,
  ): Error {
    const code = error?.code;
    const message = error?.message ?? `HTTP ${status}`;
    logger.warn({ code, subcode: error?.error_subcode, message, username }, 'Instagram Graph API error');

    if (code === 190) {
      return new Error(
        'Authentication failed: the Instagram access token is invalid or expired. Generate a new one (see docs/instagram-setup.md).',
      );
    }
    if (code === 110 || error?.error_subcode === 2207013 || /cannot find user|invalid user/i.test(message)) {
      return new Error(
        `Instagram account @${username} not found, or it is a personal account. Only public Business and Creator accounts can be scanned.`,
      );
    }
    if (code === 4 || code === 17 || code === 32 || code === 613) {
      return new Error('Instagram API rate limit reached. The scan will retry shortly.');
    }
    return new Error(`Instagram API error: ${message}`);
  }
}

export const instagramClient = new InstagramClient();
