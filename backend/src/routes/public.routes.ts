import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';

import { reportShareService } from '../services/report-share.service.js';
import { NotFoundError, AppError } from '../middleware/error-handler.js';
import { db } from '../db/client.js';
import { users } from '../db/schema/users.js';
import { eq } from 'drizzle-orm';
import { whiteLabelService, DEFAULT_BRANDING } from '../services/white-label.service.js';
import { getAvailablePlatforms } from '../integrations/platforms.js';
import { toScanReport } from '../services/scan-report.js';
import { logoService } from '../services/logo.service.js';

// Public routes — NO authentication required
export default async function publicRoutes(app: FastifyInstance) {

  // GET /api/public/config
  // Which platforms this server can scan, so the UI can disable the rest
  app.get('/config', async () => ({
    platforms: getAvailablePlatforms(),
  }));

  // GET /api/public/logos/:orgId
  // White-label logo stored in Postgres (used on shared reports and in the UI)
  app.get('/logos/:orgId', async (request: FastifyRequest<{ Params: { orgId: string } }>, reply: FastifyReply) => {
    const { orgId } = request.params;
    if (!/^[0-9a-f-]{36}$/i.test(orgId)) throw new NotFoundError('Logo not found');

    const logo = await logoService.get(orgId);
    if (!logo) throw new NotFoundError('Logo not found');

    return reply
      .header('Content-Type', logo.mimeType)
      // URLs carry ?v=<upload time>, so the content for a URL never changes
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .header('Cross-Origin-Resource-Policy', 'cross-origin')
      .header('X-Content-Type-Options', 'nosniff')
      // SVGs can contain scripts: never let an uploaded file run anything
      .header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      .send(logo.data);
  });

  // GET /api/public/reports/:token
  // Returns full report data for a valid share token
  app.get('/reports/:token', async (request: FastifyRequest<{ Params: { token: string } }>, reply: FastifyReply) => {
    const { token } = request.params;

    try {
      const { scan, report } = await reportShareService.getPublicReport(token);

      const scanUser = await db.query.users.findFirst({
        where: eq(users.id, scan.userId),
        columns: { organizationId: true },
      })

      const branding = scanUser?.organizationId
        ? await whiteLabelService.getBranding(scanUser.organizationId)
        : DEFAULT_BRANDING

      // Return same structure as authenticated GET /api/scans/:id
      // but with additional share metadata
      return reply.send({
        ...toScanReport(scan),
        shareInfo: {
          expiresAt: report.shareExpiresAt,
          viewCount: report.viewCount,
        },
        branding,
      });
    } catch (error) {
      // For public endpoints, return 404 for any error
      // Don't leak information about whether token exists
      if (
        error instanceof NotFoundError ||
        (error instanceof AppError && error.statusCode === 410)
      ) {
        return reply.status(404).send({
          error: {
            code: 'NOT_FOUND',
            message: 'This report link is invalid or has expired',
          },
        });
      }
      throw error;
    }
  });
}
