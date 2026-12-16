-- Phase 3: follower history table. Safe to run more than once.
-- Apply with `npx drizzle-kit push`, or paste into the Neon SQL editor.
CREATE TABLE IF NOT EXISTS "follower_snapshots" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "platform" "platform" NOT NULL,
  "handle" varchar(255) NOT NULL,
  "external_id" varchar(255),
  "snapshot_date" date NOT NULL,
  "followers" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "follower_snapshots_account_date_idx"
  ON "follower_snapshots" USING btree ("platform", "handle", "snapshot_date");

CREATE INDEX IF NOT EXISTS "follower_snapshots_date_idx"
  ON "follower_snapshots" USING btree ("snapshot_date");
