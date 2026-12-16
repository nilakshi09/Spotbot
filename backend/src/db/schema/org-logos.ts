import { pgTable, uuid, varchar, text, timestamp } from 'drizzle-orm/pg-core';
import { organizations } from './organizations.js';

// White-label logos, stored in Postgres (base64) so no paid file storage is
// needed. Logos are small (≤ 500 KB) and served by GET /api/public/logos/:orgId.
export const orgLogos = pgTable('org_logos', {
  organizationId: uuid('organization_id')
    .primaryKey()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  mimeType: varchar('mime_type', { length: 50 }).notNull(),
  data: text('data').notNull(), // base64
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
