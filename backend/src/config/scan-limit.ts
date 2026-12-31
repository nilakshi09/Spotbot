// No plan limits the number of scans; plans differ by features and seats.
// This replaces organizations.scan_limit, which still holds the old limits.
// The frontend shows this value as "Unlimited" (see frontend/lib/plans.ts).
export const SCAN_LIMIT = 999_999;
