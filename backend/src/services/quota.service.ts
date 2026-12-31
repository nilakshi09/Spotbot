import { db } from '../db/client'
import { organizations } from '../db/schema'
import { and, eq, isNull, lte, sql } from 'drizzle-orm'
import { logger } from '../utils/logger'
import { NotFoundError } from '../middleware/error-handler'
import { getPlanLimits } from '../config/plan-limits'

export class QuotaService {

  // Start a new monthly cycle when the current one is over: scansUsed goes
  // back to 0. Runs lazily whenever quota is checked, so it needs no cron or
  // Stripe webhook and works the same for free and paid plans.
  async startNewCycleIfDue(orgId: string): Promise<void> {
    // Orgs without a cycle yet: start one now, keeping their current usage
    await db
      .update(organizations)
      .set({ billingCycleStart: new Date() })
      .where(and(eq(organizations.id, orgId), isNull(organizations.billingCycleStart)))

    const reset = await db
      .update(organizations)
      .set({ scansUsed: 0, billingCycleStart: new Date(), updatedAt: new Date() })
      .where(and(
        eq(organizations.id, orgId),
        lte(organizations.billingCycleStart, sql`now() - interval '1 month'`),
      ))
      .returning({ id: organizations.id })

    if (reset.length > 0) {
      logger.info({ orgId }, 'Monthly scan quota reset')
    }
  }

  // Atomically increment scan usage
  // Uses SQL increment to prevent race conditions
  // Returns the new scansUsed value
  async incrementUsage(orgId: string): Promise<number> {
    const result = await db
      .update(organizations)
      .set({
        scansUsed: sql`scans_used + 1`,
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, orgId))
      .returning({ scansUsed: organizations.scansUsed })

    const newCount = result[0]?.scansUsed ?? 0

    logger.info({ orgId, scansUsed: newCount }, 'Scan quota incremented')

    return newCount
  }

  // Decrement usage (called if scan fails after quota was incremented)
  async decrementUsage(orgId: string): Promise<void> {
    await db
      .update(organizations)
      .set({
        scansUsed: sql`GREATEST(scans_used - 1, 0)`,  // never go below 0
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, orgId))

    logger.info({ orgId }, 'Scan quota decremented (scan failed)')
  }

  // Get current quota status
  async getQuotaStatus(orgId: string) {
    await this.startNewCycleIfDue(orgId)

    const org = await db.query.organizations.findFirst({
      where: eq(organizations.id, orgId),
      columns: {
        plan: true,
        scansUsed: true,
        billingCycleStart: true,
      },
    })

    if (!org) throw new NotFoundError('Organization')

    const scanLimit = getPlanLimits(org.plan).scans
    const remaining = Math.max(0, scanLimit - org.scansUsed)
    const percentUsed = Math.round((org.scansUsed / scanLimit) * 100)

    return {
      plan: org.plan,
      scanLimit,
      scansUsed: org.scansUsed,
      remaining,
      percentUsed,
      isAtLimit: org.scansUsed >= scanLimit,
      billingCycleStart: org.billingCycleStart,
    }
  }
}

export const quotaService = new QuotaService()
