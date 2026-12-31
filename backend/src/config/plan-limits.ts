// Monthly limits per plan. Kept in code, so changing a number here applies to
// every org at once; organizations.scan_limit is not used for checks.
// Keep in step with frontend/lib/plans.ts.
export const UNLIMITED = 999_999;

export const PLAN_LIMITS = {
  free: { scans: 100, pdfs: 100 },
  starter: { scans: 500, pdfs: 500 },
  pro: { scans: 2000, pdfs: 2000 },
  enterprise: { scans: UNLIMITED, pdfs: UNLIMITED },
} as const;

export function getPlanLimits(plan: string): { scans: number; pdfs: number } {
  return PLAN_LIMITS[plan as keyof typeof PLAN_LIMITS] ?? PLAN_LIMITS.free;
}
