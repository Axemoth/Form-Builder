ALTER TABLE "organization_forms" ADD COLUMN "review_id" uuid;--> statement-breakpoint
ALTER TABLE "organization_forms" ADD COLUMN "requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization_forms" ADD COLUMN "feedback" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "approval_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "branding" jsonb;