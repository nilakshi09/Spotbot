'use client';

import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import { DashboardStats } from '../types/scan';

export const DASHBOARD_STATS_KEY = ['dashboard-stats'];

export function useDashboardStats() {
  return useQuery({
    queryKey: DASHBOARD_STATS_KEY,
    queryFn: () => apiClient.get<DashboardStats>('/api/users/me/stats'),
  });
}
