import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { whiteLabelService } from '../services/white-label.service.js'
import { verifyAccessToken } from '../middleware/auth.middleware.js'
import { requireAdmin } from '../middleware/role.middleware.js'
import { ValidationError } from '../middleware/error-handler.js'
import { env } from '../config/env.js'
import { logoService, LOGO_MAX_BYTES, LOGO_MIME_TYPES } from '../services/logo.service.js'

export default async function whiteLabelRoutes(
  app: FastifyInstance
) {

  // GET /api/org/branding
  // Get current branding config
  // Auth: required (any member can view)
  app.get('/branding', {
    preHandler: [verifyAccessToken],
  }, async (req, reply) => {
    const branding = await whiteLabelService.getBranding(
      (req as FastifyRequest & { user: { orgId: string } }).user.orgId
    )
    return reply.send(branding)
  })

  // PATCH /api/org/branding
  // Update branding settings (enterprise + admin only)
  app.patch('/branding', {
    preHandler: [verifyAccessToken, requireAdmin],
  }, async (req, reply) => {
    const schema = z.object({
        companyName: z.string().min(1).max(255).optional(),
        logoUrl: z.string().url().optional(),
        primaryColor: z.string()
          .regex(/^#[0-9A-Fa-f]{6}$/, 'Must be hex color')
          .optional(),
        accentColor: z.string()
          .regex(/^#[0-9A-Fa-f]{6}$/, 'Must be hex color')
          .optional(),
        reportFooterText: z.string().max(500).optional(),
        reportHeaderText: z.string().max(255).optional(),
        hidePoweredBySpotbot: z.boolean().optional(),
        hideSpotbotLogo: z.boolean().optional(),
    });
    const updates = schema.parse(req.body);
    const branding = await whiteLabelService.updateBranding(
      (req as FastifyRequest & { user: { orgId: string } }).user.orgId,
      updates,
    )
    return reply.send(branding)
  })

  // DELETE /api/org/branding
  // Reset branding to Spotbot defaults
  app.delete('/branding', {
    preHandler: [verifyAccessToken, requireAdmin],
  }, async (req, reply) => {
    await whiteLabelService.resetBranding((req as FastifyRequest & { user: { orgId: string } }).user.orgId)
    return reply.send({ reset: true })
  })

  // POST /api/org/branding/logo
  // Upload logo image
  app.post('/branding/logo', {
    preHandler: [verifyAccessToken, requireAdmin],
    config: { rawBody: false },
  }, async (req, reply) => {
    const data = await req.file()

    if (!data) {
      throw new ValidationError('No file uploaded')
    }

    // Validate file type
    if (!LOGO_MIME_TYPES.includes(data.mimetype)) {
      throw new ValidationError('Logo must be PNG, JPEG, SVG, or WebP')
    }

    // Read file
    const chunks: Buffer[] = []
    for await (const chunk of data.file) {
      chunks.push(chunk)
    }
    const fileBuffer = Buffer.concat(chunks)

    if (data.file.truncated || fileBuffer.length > LOGO_MAX_BYTES) {
      throw new ValidationError('Logo must be under 500 KB')
    }

    // Stored in Postgres (no paid file storage) and served by the public logo route.
    // The ?v= part changes on every upload so browsers fetch the new logo.
    const orgId = (req as FastifyRequest & { user: { orgId: string } }).user.orgId
    await whiteLabelService.assertEnterprise(orgId)
    const updatedAt = await logoService.save(orgId, fileBuffer, data.mimetype)
    const baseUrl = env.BACKEND_URL ?? `${req.protocol}://${req.host}`
    const logoUrl = `${baseUrl}/api/public/logos/${orgId}?v=${updatedAt.getTime()}`

    await whiteLabelService.updateLogoUrl(orgId, logoUrl)

    return reply.send({ logoUrl })
  })
}
