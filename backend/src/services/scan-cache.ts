// Bump when scoring changes, so results scored the old way aren't served from cache
const SCORING_VERSION = 2;

/** Redis key for the shared 24h result cache of a handle. */
export function scanCacheKey(platform: string, handle: string): string {
  return `scan:v${SCORING_VERSION}:${platform}:${handle.toLowerCase()}`;
}
