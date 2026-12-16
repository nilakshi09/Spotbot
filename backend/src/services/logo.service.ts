import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { orgLogos } from '../db/schema/org-logos.js';

export const LOGO_MAX_BYTES = 500 * 1024;
export const LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];

export interface StoredLogo {
  data: Buffer;
  mimeType: string;
  updatedAt: Date;
}

// Stores white-label logos in Postgres instead of paid object storage.
export class LogoService {
  async save(orgId: string, data: Buffer, mimeType: string): Promise<Date> {
    const updatedAt = new Date();
    await db
      .insert(orgLogos)
      .values({ organizationId: orgId, mimeType, data: data.toString('base64'), updatedAt })
      .onConflictDoUpdate({
        target: orgLogos.organizationId,
        set: { mimeType, data: data.toString('base64'), updatedAt },
      });
    return updatedAt;
  }

  async get(orgId: string): Promise<StoredLogo | null> {
    const [row] = await db.select().from(orgLogos).where(eq(orgLogos.organizationId, orgId)).limit(1);
    if (!row) return null;
    return { data: Buffer.from(row.data, 'base64'), mimeType: row.mimeType, updatedAt: row.updatedAt };
  }

  async remove(orgId: string): Promise<void> {
    await db.delete(orgLogos).where(eq(orgLogos.organizationId, orgId));
  }
}

export const logoService = new LogoService();
