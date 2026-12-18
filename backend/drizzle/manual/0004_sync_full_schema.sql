-- Brings an existing SpotBot database up to the current schema.
-- Safe to run more than once: it only ADDS missing types, values, tables,
-- columns, foreign keys and indexes. It never drops or changes data.
-- Generated from `npx drizzle-kit export`. Paste into the Neon SQL editor.

-- 1. Enum types (and any missing values)
DO $$ BEGIN CREATE TYPE "public"."plan" AS ENUM('free', 'starter', 'pro', 'enterprise'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE "public"."plan" ADD VALUE IF NOT EXISTS 'free';
ALTER TYPE "public"."plan" ADD VALUE IF NOT EXISTS 'starter';
ALTER TYPE "public"."plan" ADD VALUE IF NOT EXISTS 'pro';
ALTER TYPE "public"."plan" ADD VALUE IF NOT EXISTS 'enterprise';
DO $$ BEGIN CREATE TYPE "public"."role" AS ENUM('admin', 'member'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE "public"."role" ADD VALUE IF NOT EXISTS 'admin';
ALTER TYPE "public"."role" ADD VALUE IF NOT EXISTS 'member';
DO $$ BEGIN CREATE TYPE "public"."platform" AS ENUM('instagram', 'youtube'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE "public"."platform" ADD VALUE IF NOT EXISTS 'instagram';
ALTER TYPE "public"."platform" ADD VALUE IF NOT EXISTS 'youtube';
DO $$ BEGIN CREATE TYPE "public"."risk_level" AS ENUM('low', 'medium', 'high'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE "public"."risk_level" ADD VALUE IF NOT EXISTS 'low';
ALTER TYPE "public"."risk_level" ADD VALUE IF NOT EXISTS 'medium';
ALTER TYPE "public"."risk_level" ADD VALUE IF NOT EXISTS 'high';
DO $$ BEGIN CREATE TYPE "public"."status" AS ENUM('pending', 'processing', 'completed', 'failed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE "public"."status" ADD VALUE IF NOT EXISTS 'pending';
ALTER TYPE "public"."status" ADD VALUE IF NOT EXISTS 'processing';
ALTER TYPE "public"."status" ADD VALUE IF NOT EXISTS 'completed';
ALTER TYPE "public"."status" ADD VALUE IF NOT EXISTS 'failed';
DO $$ BEGIN CREATE TYPE "public"."bulk_scan_status" AS ENUM('pending', 'processing', 'completed', 'failed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE "public"."bulk_scan_status" ADD VALUE IF NOT EXISTS 'pending';
ALTER TYPE "public"."bulk_scan_status" ADD VALUE IF NOT EXISTS 'processing';
ALTER TYPE "public"."bulk_scan_status" ADD VALUE IF NOT EXISTS 'completed';
ALTER TYPE "public"."bulk_scan_status" ADD VALUE IF NOT EXISTS 'failed';
DO $$ BEGIN CREATE TYPE "public"."lead_status" AS ENUM('new', 'contacted', 'qualified', 'converted', 'closed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE "public"."lead_status" ADD VALUE IF NOT EXISTS 'new';
ALTER TYPE "public"."lead_status" ADD VALUE IF NOT EXISTS 'contacted';
ALTER TYPE "public"."lead_status" ADD VALUE IF NOT EXISTS 'qualified';
ALTER TYPE "public"."lead_status" ADD VALUE IF NOT EXISTS 'converted';
ALTER TYPE "public"."lead_status" ADD VALUE IF NOT EXISTS 'closed';

-- 2. Tables (created only if missing)
CREATE TABLE IF NOT EXISTS "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"plan" "plan" DEFAULT 'free' NOT NULL,
	"scan_limit" integer DEFAULT 5 NOT NULL,
	"scans_used" integer DEFAULT 0 NOT NULL,
	"billing_cycle_start" timestamp with time zone,
	"stripe_customer_id" varchar(255),
	"stripe_subscription_id" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"email" varchar(255) NOT NULL,
	"password_hash" varchar(255) NOT NULL,
	"name" varchar(255) NOT NULL,
	"role" "role" DEFAULT 'admin' NOT NULL,
	"google_id" varchar(255),
	"avatar_url" varchar(500),
	"email_verified" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_google_id_unique" UNIQUE("google_id")
);

CREATE TABLE IF NOT EXISTS "refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" varchar(255) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refresh_tokens_token_hash_unique" UNIQUE("token_hash")
);

CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" varchar(255) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "password_reset_tokens_token_hash_unique" UNIQUE("token_hash")
);

CREATE TABLE IF NOT EXISTS "scans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"platform" "platform" NOT NULL,
	"handle" varchar(255) NOT NULL,
	"status" "status" DEFAULT 'pending' NOT NULL,
	"fraud_score" integer,
	"real_reach" integer,
	"risk_level" "risk_level",
	"sub_scores" jsonb,
	"profile_data" jsonb,
	"raw_data" jsonb,
	"error_message" varchar(1000),
	"retry_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scan_id" uuid NOT NULL,
	"share_token" varchar(64),
	"share_expires_at" timestamp with time zone,
	"pdf_url" varchar(500),
	"pdf_generated_at" timestamp with time zone,
	"view_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_scan_id_unique" UNIQUE("scan_id"),
	CONSTRAINT "reports_share_token_unique" UNIQUE("share_token")
);

CREATE TABLE IF NOT EXISTS "billing_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"stripe_event_id" varchar(255) NOT NULL,
	"event_type" varchar(100) NOT NULL,
	"event_data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_events_stripe_event_id_unique" UNIQUE("stripe_event_id")
);

CREATE TABLE IF NOT EXISTS "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"invited_by_user_id" uuid NOT NULL,
	"email" varchar(255) NOT NULL,
	"role" varchar(20) DEFAULT 'member' NOT NULL,
	"token" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_token_unique" UNIQUE("token")
);

CREATE TABLE IF NOT EXISTS "bulk_scans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"status" "bulk_scan_status" DEFAULT 'pending' NOT NULL,
	"total_handles" integer NOT NULL,
	"completed_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"handles" jsonb NOT NULL,
	"result_url" varchar(500),
	"error_message" varchar(1000),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "white_label" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"company_name" varchar(255),
	"logo_url" varchar(500),
	"primary_color" varchar(7),
	"accent_color" varchar(7),
	"report_footer_text" varchar(500),
	"report_header_text" varchar(255),
	"hide_powered_by_spotbot" boolean DEFAULT false NOT NULL,
	"hide_spotbot_logo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "white_label_organization_id_unique" UNIQUE("organization_id")
);

CREATE TABLE IF NOT EXISTS "api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"key_hash" varchar(64) NOT NULL,
	"key_prefix" varchar(12) NOT NULL,
	"last_used_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"is_active" boolean DEFAULT true NOT NULL,
	"request_count" integer DEFAULT 0 NOT NULL,
	"rate_limit" integer DEFAULT 60 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_keys_key_hash_unique" UNIQUE("key_hash")
);

CREATE TABLE IF NOT EXISTS "sales_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"user_id" uuid,
	"company_name" varchar(255) NOT NULL,
	"contact_name" varchar(255) NOT NULL,
	"contact_email" varchar(255) NOT NULL,
	"team_size" varchar(50),
	"estimated_scans_per_month" varchar(50),
	"message" text,
	"status" "lead_status" DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "follower_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"platform" "platform" NOT NULL,
	"handle" varchar(255) NOT NULL,
	"external_id" varchar(255),
	"snapshot_date" date NOT NULL,
	"followers" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "org_logos" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"mime_type" varchar(50) NOT NULL,
	"data" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- 3. Columns missing from tables that already existed
--    (NOT NULL is only kept when there is a default, so this works on tables with rows)
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "name" varchar(255);
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "plan" "plan" DEFAULT 'free' NOT NULL;
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "scan_limit" integer DEFAULT 5 NOT NULL;
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "scans_used" integer DEFAULT 0 NOT NULL;
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "billing_cycle_start" timestamp with time zone;
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "stripe_customer_id" varchar(255);
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "stripe_subscription_id" varchar(255);
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "organization_id" uuid;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email" varchar(255);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_hash" varchar(255);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "name" varchar(255);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "role" "role" DEFAULT 'admin' NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "google_id" varchar(255);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "avatar_url" varchar(500);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified" boolean DEFAULT false NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "refresh_tokens" ADD COLUMN IF NOT EXISTS "user_id" uuid;
ALTER TABLE "refresh_tokens" ADD COLUMN IF NOT EXISTS "token_hash" varchar(255);
ALTER TABLE "refresh_tokens" ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone;
ALTER TABLE "refresh_tokens" ADD COLUMN IF NOT EXISTS "revoked" boolean DEFAULT false NOT NULL;
ALTER TABLE "refresh_tokens" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "password_reset_tokens" ADD COLUMN IF NOT EXISTS "user_id" uuid;
ALTER TABLE "password_reset_tokens" ADD COLUMN IF NOT EXISTS "token_hash" varchar(255);
ALTER TABLE "password_reset_tokens" ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone;
ALTER TABLE "password_reset_tokens" ADD COLUMN IF NOT EXISTS "used" boolean DEFAULT false NOT NULL;
ALTER TABLE "password_reset_tokens" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "user_id" uuid;
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "platform" "platform";
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "handle" varchar(255);
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "status" "status" DEFAULT 'pending' NOT NULL;
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "fraud_score" integer;
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "real_reach" integer;
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "risk_level" "risk_level";
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "sub_scores" jsonb;
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "profile_data" jsonb;
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "raw_data" jsonb;
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "error_message" varchar(1000);
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "retry_count" integer DEFAULT 0 NOT NULL;
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "scans" ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone;
ALTER TABLE "reports" ADD COLUMN IF NOT EXISTS "scan_id" uuid;
ALTER TABLE "reports" ADD COLUMN IF NOT EXISTS "share_token" varchar(64);
ALTER TABLE "reports" ADD COLUMN IF NOT EXISTS "share_expires_at" timestamp with time zone;
ALTER TABLE "reports" ADD COLUMN IF NOT EXISTS "pdf_url" varchar(500);
ALTER TABLE "reports" ADD COLUMN IF NOT EXISTS "pdf_generated_at" timestamp with time zone;
ALTER TABLE "reports" ADD COLUMN IF NOT EXISTS "view_count" integer DEFAULT 0 NOT NULL;
ALTER TABLE "reports" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "billing_events" ADD COLUMN IF NOT EXISTS "organization_id" uuid;
ALTER TABLE "billing_events" ADD COLUMN IF NOT EXISTS "stripe_event_id" varchar(255);
ALTER TABLE "billing_events" ADD COLUMN IF NOT EXISTS "event_type" varchar(100);
ALTER TABLE "billing_events" ADD COLUMN IF NOT EXISTS "event_data" jsonb;
ALTER TABLE "billing_events" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "organization_id" uuid;
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "invited_by_user_id" uuid;
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "email" varchar(255);
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "role" varchar(20) DEFAULT 'member' NOT NULL;
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "token" varchar(64);
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone;
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "accepted_at" timestamp with time zone;
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "revoked" boolean DEFAULT false NOT NULL;
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "bulk_scans" ADD COLUMN IF NOT EXISTS "user_id" uuid;
ALTER TABLE "bulk_scans" ADD COLUMN IF NOT EXISTS "organization_id" uuid;
ALTER TABLE "bulk_scans" ADD COLUMN IF NOT EXISTS "status" "bulk_scan_status" DEFAULT 'pending' NOT NULL;
ALTER TABLE "bulk_scans" ADD COLUMN IF NOT EXISTS "total_handles" integer;
ALTER TABLE "bulk_scans" ADD COLUMN IF NOT EXISTS "completed_count" integer DEFAULT 0 NOT NULL;
ALTER TABLE "bulk_scans" ADD COLUMN IF NOT EXISTS "failed_count" integer DEFAULT 0 NOT NULL;
ALTER TABLE "bulk_scans" ADD COLUMN IF NOT EXISTS "handles" jsonb;
ALTER TABLE "bulk_scans" ADD COLUMN IF NOT EXISTS "result_url" varchar(500);
ALTER TABLE "bulk_scans" ADD COLUMN IF NOT EXISTS "error_message" varchar(1000);
ALTER TABLE "bulk_scans" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "bulk_scans" ADD COLUMN IF NOT EXISTS "completed_at" timestamp with time zone;
ALTER TABLE "white_label" ADD COLUMN IF NOT EXISTS "organization_id" uuid;
ALTER TABLE "white_label" ADD COLUMN IF NOT EXISTS "company_name" varchar(255);
ALTER TABLE "white_label" ADD COLUMN IF NOT EXISTS "logo_url" varchar(500);
ALTER TABLE "white_label" ADD COLUMN IF NOT EXISTS "primary_color" varchar(7);
ALTER TABLE "white_label" ADD COLUMN IF NOT EXISTS "accent_color" varchar(7);
ALTER TABLE "white_label" ADD COLUMN IF NOT EXISTS "report_footer_text" varchar(500);
ALTER TABLE "white_label" ADD COLUMN IF NOT EXISTS "report_header_text" varchar(255);
ALTER TABLE "white_label" ADD COLUMN IF NOT EXISTS "hide_powered_by_spotbot" boolean DEFAULT false NOT NULL;
ALTER TABLE "white_label" ADD COLUMN IF NOT EXISTS "hide_spotbot_logo" boolean DEFAULT false NOT NULL;
ALTER TABLE "white_label" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "white_label" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "organization_id" uuid;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "created_by_user_id" uuid;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "name" varchar(100);
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "key_hash" varchar(64);
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "key_prefix" varchar(12);
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "last_used_at" timestamp with time zone;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "is_active" boolean DEFAULT true NOT NULL;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "request_count" integer DEFAULT 0 NOT NULL;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "rate_limit" integer DEFAULT 60 NOT NULL;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "sales_leads" ADD COLUMN IF NOT EXISTS "organization_id" uuid;
ALTER TABLE "sales_leads" ADD COLUMN IF NOT EXISTS "user_id" uuid;
ALTER TABLE "sales_leads" ADD COLUMN IF NOT EXISTS "company_name" varchar(255);
ALTER TABLE "sales_leads" ADD COLUMN IF NOT EXISTS "contact_name" varchar(255);
ALTER TABLE "sales_leads" ADD COLUMN IF NOT EXISTS "contact_email" varchar(255);
ALTER TABLE "sales_leads" ADD COLUMN IF NOT EXISTS "team_size" varchar(50);
ALTER TABLE "sales_leads" ADD COLUMN IF NOT EXISTS "estimated_scans_per_month" varchar(50);
ALTER TABLE "sales_leads" ADD COLUMN IF NOT EXISTS "message" text;
ALTER TABLE "sales_leads" ADD COLUMN IF NOT EXISTS "status" "lead_status" DEFAULT 'new' NOT NULL;
ALTER TABLE "sales_leads" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "follower_snapshots" ADD COLUMN IF NOT EXISTS "platform" "platform";
ALTER TABLE "follower_snapshots" ADD COLUMN IF NOT EXISTS "handle" varchar(255);
ALTER TABLE "follower_snapshots" ADD COLUMN IF NOT EXISTS "external_id" varchar(255);
ALTER TABLE "follower_snapshots" ADD COLUMN IF NOT EXISTS "snapshot_date" date;
ALTER TABLE "follower_snapshots" ADD COLUMN IF NOT EXISTS "followers" integer;
ALTER TABLE "follower_snapshots" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "org_logos" ADD COLUMN IF NOT EXISTS "mime_type" varchar(50);
ALTER TABLE "org_logos" ADD COLUMN IF NOT EXISTS "data" text;
ALTER TABLE "org_logos" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;

-- 4. Foreign keys (skipped if they already exist)
DO $$ BEGIN ALTER TABLE "users" ADD CONSTRAINT "users_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "scans" ADD CONSTRAINT "scans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "reports" ADD CONSTRAINT "reports_scan_id_scans_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."scans"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "billing_events" ADD CONSTRAINT "billing_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_user_id_users_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "bulk_scans" ADD CONSTRAINT "bulk_scans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "bulk_scans" ADD CONSTRAINT "bulk_scans_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "white_label" ADD CONSTRAINT "white_label_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "sales_leads" ADD CONSTRAINT "sales_leads_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "sales_leads" ADD CONSTRAINT "sales_leads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "org_logos" ADD CONSTRAINT "org_logos_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 5. Indexes
CREATE INDEX IF NOT EXISTS "idx_organizations_stripe_subscription_id" ON "organizations" USING btree ("stripe_subscription_id");
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_idx" ON "users" USING btree ("email");
CREATE INDEX IF NOT EXISTS "users_org_id_idx" ON "users" USING btree ("organization_id");
CREATE INDEX IF NOT EXISTS "refresh_tokens_hash_idx" ON "refresh_tokens" USING btree ("token_hash") WHERE revoked = false;
CREATE INDEX IF NOT EXISTS "password_reset_tokens_hash_idx" ON "password_reset_tokens" USING btree ("token_hash") WHERE used = false;
CREATE INDEX IF NOT EXISTS "scans_user_id_idx" ON "scans" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "scans_handle_platform_idx" ON "scans" USING btree ("handle","platform");
CREATE INDEX IF NOT EXISTS "scans_status_idx" ON "scans" USING btree ("status") WHERE "scans"."status" IN ('pending', 'processing');
CREATE INDEX IF NOT EXISTS "scans_created_at_idx" ON "scans" USING btree ("created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "follower_snapshots_account_date_idx" ON "follower_snapshots" USING btree ("platform","handle","snapshot_date");
CREATE INDEX IF NOT EXISTS "follower_snapshots_date_idx" ON "follower_snapshots" USING btree ("snapshot_date");

SELECT 'SpotBot schema is up to date' AS result;
