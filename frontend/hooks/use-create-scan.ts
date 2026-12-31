import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { DASHBOARD_STATS_KEY } from './use-dashboard-stats';
import type { Platform } from '@/types/scan';

interface CreateScanArgs {
  platform: Platform;
  handle: string;
}

export function useCreateScan() {
  const queryClient = useQueryClient();
  return useMutation({
    // Refresh the scan count in the header
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DASHBOARD_STATS_KEY }),
    mutationFn: async (args: CreateScanArgs) => {
      // rescan endpoint is actually POST /api/scans/:id/rescan,
      // but if we don't have the id here, we just use POST /api/scans
      const data = await apiClient.post<{ id: string }>('/api/scans', args);
      return data;
    },
  });
}
