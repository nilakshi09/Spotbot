import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { Platform } from '@/types/scan';

interface PublicConfig {
  platforms: Record<Platform, boolean>;
}

/** Which platforms the backend has API credentials for. */
export function useAvailablePlatforms() {
  return useQuery({
    queryKey: ['public-config'],
    queryFn: () => apiClient.get<PublicConfig>('/api/public/config'),
    staleTime: 5 * 60 * 1000,
    select: (data) => data.platforms,
  });
}
