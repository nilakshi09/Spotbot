import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { organizations } from '../db/schema/index.js';
import { redis } from '../config/redis.js';
import { getPlanLimits } from '../config/plan-limits.js';
import { AppError, NotFoundError } from '../middleware/error-handler.js';
import { quotaService } from './quota.service.js';

// Longer than a billing cycle, so a counter never expires while in use
const COUNTER_TTL_SECONDS = 40 * 24 * 60 * 60;

// Counts PDF downloads per org in Redis. The cycle start is part of the key,
// so the count goes back to 0 together with the monthly scan count.
function counterKey(orgId: string, cycleStart: Date | null): string {
  return `pdf-usage:${orgId}:${cycleStart?.getTime() ?? 0}`;
}

export class PdfQuotaService {
  async getUsed(orgId: string, cycleStart: Date | null): Promise<number> {
    return Number(await redis.get(counterKey(orgId, cycleStart))) || 0;
  }

  /**
   * Count one download, or throw 402 if the plan's monthly limit is used up.
   * Returns a function that gives it back, for when the PDF can't be created.
   */
  async reserve(orgId: string): Promise<() => Promise<void>> {
    await quotaService.startNewCycleIfDue(orgId);
    const org = await db.query.organizations.findFirst({
      where: eq(organizations.id, orgId),
      columns: { plan: true, billingCycleStart: true },
    });
    if (!org) throw new NotFoundError('Organization');

    const limit = getPlanLimits(org.plan).pdfs;
    const key = counterKey(orgId, org.billingCycleStart);
    const release = async () => {
      await redis.decr(key);
    };

    // Increment first: it is atomic, so parallel downloads can't pass the limit
    const used = await redis.incr(key);
    if (used === 1) await redis.expire(key, COUNTER_TTL_SECONDS);
    if (used > limit) {
      await release();
      throw new AppError(402, `Monthly PDF limit reached (${limit}/${limit})`, 'PDF_LIMIT_REACHED', {
        used: limit,
        limit,
        plan: org.plan,
        upgradeUrl: '/billing',
      });
    }
    return release;
  }
}

export const pdfQuotaService = new PdfQuotaService();
