import { env } from '../config/env.js';
import { AppError } from '../middleware/error-handler.js';

export type Platform = 'instagram' | 'youtube';

/** Which platforms this server has API credentials for. */
export function getAvailablePlatforms(): Record<Platform, boolean> {
  return {
    instagram: Boolean(env.INSTAGRAM_ACCESS_TOKEN && env.INSTAGRAM_BUSINESS_ACCOUNT_ID),
    youtube: Boolean(env.YOUTUBE_API_KEY),
  };
}

/** Reject a scan up front (before any quota is used) if its platform isn't set up. */
export function assertPlatformAvailable(platform: Platform) {
  if (!getAvailablePlatforms()[platform]) {
    const name = platform === 'instagram' ? 'Instagram' : 'YouTube';
    throw new AppError(503, `${name} scanning isn't set up on this server yet.`, 'PLATFORM_NOT_CONFIGURED');
  }
}
