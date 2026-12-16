-- Phase 4: white-label logos stored in Postgres. Safe to run more than once.
-- Apply with `npx drizzle-kit push`, or paste into the Neon SQL editor.
CREATE TABLE IF NOT EXISTS "org_logos" (
  "organization_id" uuid PRIMARY KEY NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "mime_type" varchar(50) NOT NULL,
  "data" text NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
