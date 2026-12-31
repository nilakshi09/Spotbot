import type { FastifyRequest } from 'fastify'
import { db } from '../db/client'
import { organizations } from '../db/schema'
import { eq } from 'drizzle-orm'
import { logger } from '../utils/logger'
import { AppError, NotFoundError } from './error-handler'
import { quotaService } from '../services/quota.service'
import { getPlanLimits } from '../config/plan-limits'

export class ScanLimitError extends AppError {
  constructor(used: number, limit: number, plan: string) {
    super(402, `Monthly scan limit reached (${used}/${limit})`, 'SCAN_LIMIT_REACHED', {
      used,
      limit,
      plan,
      upgradeUrl: '/billing',
    })
  }
}

export async function checkScanQuota(
  req: FastifyRequest,
): Promise<void> {
  const orgId = req.user.orgId
  await quotaService.startNewCycleIfDue(orgId)

  const org = await db.query.organizations.findFirst({
    where: eq(organizations.id, orgId),
    columns: {
      id: true,
      plan: true,
      scansUsed: true,
    },
  })

  if (!org) {
    throw new NotFoundError('Organization')
  }

  const scanLimit = getPlanLimits(org.plan).scans
  if (org.scansUsed >= scanLimit) {
    logger.info(
      { orgId, scansUsed: org.scansUsed, scanLimit, plan: org.plan },
      'Scan quota exceeded',
    )
    throw new ScanLimitError(org.scansUsed, scanLimit, org.plan)
  }
}
