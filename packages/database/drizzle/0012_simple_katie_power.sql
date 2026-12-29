CREATE TABLE "ai_suite_saves" (
	"user_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"payload_hash" varchar(64) NOT NULL,
	"suite_id" uuid NOT NULL,
	CONSTRAINT "ai_suite_saves_user_id_request_id_pk" PRIMARY KEY("user_id","request_id")
);
--> statement-breakpoint
CREATE TABLE "form_suite_members" (
	"suite_id" uuid NOT NULL,
	"form_id" uuid NOT NULL,
	"stage_key" varchar(80) NOT NULL,
	"stage_order" integer NOT NULL,
	"stage_role" varchar(120) NOT NULL,
	"next_form_id" uuid,
	"handoff_params" jsonb,
	CONSTRAINT "form_suite_members_suite_id_form_id_pk" PRIMARY KEY("suite_id","form_id")
);
--> statement-breakpoint
CREATE TABLE "form_suites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(255) NOT NULL,
	"description" text,
	"prompt_summary" text,
	"design_config" jsonb,
	"workflow_edges" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forms" ADD COLUMN "interview_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_suite_saves" ADD CONSTRAINT "ai_suite_saves_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_suite_saves" ADD CONSTRAINT "ai_suite_saves_suite_id_form_suites_id_fk" FOREIGN KEY ("suite_id") REFERENCES "public"."form_suites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_suite_members" ADD CONSTRAINT "form_suite_members_suite_id_form_suites_id_fk" FOREIGN KEY ("suite_id") REFERENCES "public"."form_suites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_suite_members" ADD CONSTRAINT "form_suite_members_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_suite_members" ADD CONSTRAINT "form_suite_members_next_form_id_forms_id_fk" FOREIGN KEY ("next_form_id") REFERENCES "public"."forms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_suites" ADD CONSTRAINT "form_suites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;