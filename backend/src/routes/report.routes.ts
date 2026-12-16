import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { db } from '../db/client.js';
import { eq } from 'drizzle-orm';
import { verifyAccessToken } from '../middleware/auth.middleware.js';
import { pdfService } from '../services/pdf.service.js';
import { logoService } from '../services/logo.service.js';
import { toScanReport } from '../services/scan-report.js';
import { ScanService } from '../services/scan.service.js';
import { reportShareService } from '../services/report-share.service.js';
import { redis } from '../config/redis.js';
import { AppError } from '../middleware/error-handler.js';
import { whiteLabelService, DEFAULT_BRANDING } from '../services/white-label.service.js';
import { users } from '../db/schema/users.js';

const scanService = new ScanService();

const ShareSchema = z.object({
  expiresInDays: z.number().int().min(1).max(30).default(7),
});

// ─── Rate Limiting Helper ──────────────────────────────────────────────────
// Prevent abuse — max 10 share links per user per hour

async function checkShareRateLimit(userId: string): Promise<void> {
  const key = `share:ratelimit:${userId}`;
  const count = await redis.incr(key);

  if (count === 1) {
    // First request — set expiry of 1 hour
    await redis.expire(key, 3600);
  }

  if (count > 10) {
    throw new AppError(
      429,
      'Too many share links generated. Please wait before creating more.',
      'RATE_LIMITED',
    );
  }
}

export default async function reportRoutes(app: FastifyInstance) {
  // Protected endpoints
  app.register(async (protectedApp) => {
    protectedApp.addHook('onRequest', verifyAccessToken);

    protectedApp.get('/reports/:scanId', async (request: FastifyRequest<{ Params: { scanId: string } }>, reply: FastifyReply) => {
      const userId = (request as FastifyRequest & { user: { sub: string } }).user.sub;
      const { scanId } = request.params;

      const scan = await scanService.getScan(scanId, userId);
      if (scan.status !== 'completed') {
        return reply.status(409).send({ error: 'Scan not yet completed' });
      }

      return reply.send({
        id: scan.id,
        status: scan.status,
        platform: scan.platform,
        handle: scan.handle,
        fraudScore: scan.fraudScore || 0,
        riskLevel: scan.riskLevel || 'low',
        realReach: scan.realReach || 0,
        cached: false,
        dataQuality: 'full',
        riskSummary: 'Analysis complete based on multiple signals',
        profile: scan.profileData || {
          displayName: '', followers: 0, following: 0, posts: 0, bio: '', profilePictureUrl: '', isVerified: false, category: ''
        },
        signals: scan.subScores || {},
        followerHistory: (scan.rawData as { followerHistory?: unknown[] })?.followerHistory || [],
        createdAt: scan.createdAt,
        expiresAt: scan.expiresAt
      });
    });

    protectedApp.get('/reports/:scanId/pdf', async (request: FastifyRequest<{ Params: { scanId: string } }>, reply: FastifyReply) => {
      const userId = (request as FastifyRequest & { user: { sub: string } }).user.sub;
      const { scanId } = request.params;

      const scan = await scanService.getScan(scanId, userId);
      if (scan.status !== 'completed') {
        return reply.status(409).send({ error: 'Scan not yet completed' });
      }

      // Branding and logo of the user's organization (white-label), if any
      const userResult = await db.query.users.findFirst({
        where: eq(users.id, userId),
        columns: { organizationId: true },
        with: { organization: { columns: { plan: true } } },
      });
      const orgId = userResult?.organizationId;

      // PDF export is a Starter+ feature (see pricing)
      if (!userResult?.organization || userResult.organization.plan === 'free') {
        throw new AppError(402, 'PDF export is available on the Starter plan and above.', 'PLAN_NOT_SUPPORTED');
      }
      const branding = orgId ? await whiteLabelService.getBranding(orgId) : DEFAULT_BRANDING;
      const logo = orgId && branding.logoUrl && !branding.hideSpotbotLogo
        ? await logoService.get(orgId)
        : null;

      // Generated on demand and sent straight back — nothing is stored
      const pdf = await pdfService.renderReport(toScanReport(scan), branding, logo ?? undefined);
      const fileName = `spotbot-${scan.platform}-${scan.handle.replace(/[^a-z0-9._-]/gi, '')}.pdf`;

      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="${fileName}"`)
        .header('Cache-Control', 'private, no-store')
        .send(pdf);
    });

    // ─── POST /api/reports/:scanId/share ──────────────────────────────────
    // Generate a public share link for a report
    protectedApp.post('/reports/:scanId/share', async (request: FastifyRequest<{ Params: { scanId: string } }>, reply: FastifyReply) => {
      const userId = (request as FastifyRequest & { user: { sub: string } }).user.sub;
      const { scanId } = request.params;
      const body = ShareSchema.parse(request.body);

      // Rate limit: max 10 share links per user per hour
      await checkShareRateLimit(userId);

      const result = await reportShareService.generateShareLink(
        scanId,
        userId,
        body.expiresInDays,
      );

      return reply.status(201).send(result);
    });

    // ─── DELETE /api/reports/:scanId/share ────────────────────────────────
    // Revoke an existing share link
    protectedApp.delete('/reports/:scanId/share', async (request: FastifyRequest<{ Params: { scanId: string } }>, reply: FastifyReply) => {
      const userId = (request as FastifyRequest & { user: { sub: string } }).user.sub;
      const { scanId } = request.params;

      const result = await reportShareService.revokeShareLink(
        scanId,
        userId,
      );

      return reply.send(result);
    });

    // ─── GET /api/reports/:scanId/share ───────────────────────────────────
    // Get current share status for a report
    protectedApp.get('/reports/:scanId/share', async (request: FastifyRequest<{ Params: { scanId: string } }>, reply: FastifyReply) => {
      const userId = (request as FastifyRequest & { user: { sub: string } }).user.sub;
      const { scanId } = request.params;

      const status = await reportShareService.getShareStatus(
        scanId,
        userId,
      );

      return reply.send(status);
    });
  });
}
