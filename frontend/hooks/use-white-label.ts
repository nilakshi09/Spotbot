import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient as api } from '@/lib/api-client'
import type { BrandingConfig } from '@/types/white-label'

export function useBranding() {
  return useQuery({
    queryKey: ['branding'],
    queryFn: () => api.get<BrandingConfig>('/api/org/branding'),
    staleTime: 1000 * 60 * 5,
  })
}

export function useUpdateBranding() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (updates: Partial<BrandingConfig>) =>
      api.patch<BrandingConfig>('/api/org/branding', updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['branding'] })
    },
  })
}

export function useResetBranding() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: () => api.delete('/api/org/branding'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['branding'] })
    },
  })
}

export function useUploadLogo() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData()
      formData.append('file', file)

      return api.postForm<{ logoUrl: string }>('/api/org/branding/logo', formData)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['branding'] })
    },
  })
}
