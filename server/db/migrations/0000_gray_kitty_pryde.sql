CREATE TYPE "public"."account_status" AS ENUM('active', 'suspended', 'pending_verification');--> statement-breakpoint
CREATE TYPE "public"."action_type" AS ENUM('parliamentary_question', 'petition', 'committee_recommendation', 'motion', 'bill', 'act', 'public_participation', 'other');--> statement-breakpoint
CREATE TYPE "public"."idea_category" AS ENUM('education', 'healthcare', 'agriculture', 'infrastructure', 'employment_youth', 'technology_innovation', 'environment_climate', 'security', 'justice_human_rights', 'devolution_county', 'economy_taxation', 'housing', 'transport', 'gender_social_protection', 'governance_accountability', 'other');--> statement-breakpoint
CREATE TYPE "public"."idea_status" AS ENUM('submitted', 'under_review', 'open_for_support', 'shortlisted', 'adopted_for_advocacy', 'legislator_engaged', 'parliamentary_action_initiated', 'motion_tabled', 'motion_debated', 'bill_introduced', 'under_committee_review', 'passed', 'presidential_assent', 'enacted', 'rejected', 'withdrawn', 'no_further_action', 'implementation_monitoring');--> statement-breakpoint
CREATE TYPE "public"."milestone_stage" AS ENUM('citizen_idea_submitted', 'public_discussion', 'idea_reviewed', 'legislator_interest', 'parliamentary_engagement', 'motion_submitted', 'motion_debated', 'bill_introduced', 'first_reading', 'second_reading', 'committee_stage', 'third_reading', 'passed_by_parliament', 'presidential_assent', 'act_published', 'implementation_monitoring', 'parliamentary_question', 'petition', 'committee_recommendation', 'other');--> statement-breakpoint
CREATE TYPE "public"."relationship_type" AS ENUM('direct_adoption', 'partial_adoption', 'inspired_by', 'related_policy', 'similar_no_verified_connection');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('super_admin', 'platform_admin', 'moderator', 'researcher', 'verification_officer', 'citizen');--> statement-breakpoint
CREATE TYPE "public"."verification_status" AS ENUM('unverified', 'pending', 'verified', 'rejected');--> statement-breakpoint
CREATE TABLE "announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(180) NOT NULL,
	"body" varchar(3000) NOT NULL,
	"published_at" timestamp with time zone,
	"author_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"action" varchar(100) NOT NULL,
	"entity_type" varchar(80) NOT NULL,
	"entity_id" uuid,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"idea_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"parent_id" uuid,
	"body" varchar(5000) NOT NULL,
	"status" varchar(20) DEFAULT 'visible' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "committees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(180) NOT NULL,
	"chamber" varchar(60) NOT NULL,
	"official_url" text,
	"verification" "verification_status" DEFAULT 'unverified' NOT NULL,
	CONSTRAINT "committees_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "contact_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(160) NOT NULL,
	"email" varchar(320) NOT NULL,
	"enquiry_type" varchar(40) NOT NULL,
	"message" varchar(5000) NOT NULL,
	"status" varchar(20) DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_id" uuid NOT NULL,
	"target_type" varchar(20) NOT NULL,
	"target_id" uuid NOT NULL,
	"reason" varchar(80) NOT NULL,
	"details" varchar(2000),
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_verification_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_verification_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "evidence_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"idea_id" uuid,
	"action_id" uuid,
	"title" varchar(240) NOT NULL,
	"source_url" text,
	"storage_key" text,
	"publication_date" date,
	"verification" "verification_status" DEFAULT 'pending' NOT NULL,
	"verified_at" timestamp with time zone,
	"verified_by" uuid,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "idea_action_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"idea_id" uuid NOT NULL,
	"action_id" uuid NOT NULL,
	"relationship" "relationship_type" NOT NULL,
	"verification" "verification_status" DEFAULT 'pending' NOT NULL,
	"evidence_summary" text NOT NULL,
	"verified_by" uuid,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "idea_supporters" (
	"idea_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idea_supporters_idea_id_user_id_pk" PRIMARY KEY("idea_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "ideas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tracking_code" varchar(32) NOT NULL,
	"slug" varchar(180) NOT NULL,
	"author_id" uuid NOT NULL,
	"title" varchar(160) NOT NULL,
	"problem" text NOT NULL,
	"solution" text NOT NULL,
	"why_it_matters" text NOT NULL,
	"expected_impact" text NOT NULL,
	"department" varchar(160),
	"institution" varchar(80),
	"county" varchar(80) NOT NULL,
	"category" "idea_category" NOT NULL,
	"status" "idea_status" DEFAULT 'submitted' NOT NULL,
	"verification" "verification_status" DEFAULT 'unverified' NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ideas_tracking_code_unique" UNIQUE("tracking_code"),
	CONSTRAINT "ideas_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "legislative_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action_type" "action_type" NOT NULL,
	"title" varchar(240) NOT NULL,
	"reference_number" varchar(100),
	"chamber" varchar(80),
	"sponsor_id" uuid,
	"committee_id" uuid,
	"status" varchar(80) NOT NULL,
	"introduced_at" date,
	"official_document_url" text,
	"hansard_url" text,
	"kenya_law_url" text,
	"verification" "verification_status" DEFAULT 'unverified' NOT NULL,
	"verified_at" timestamp with time zone,
	"verifier_id" uuid,
	"verification_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legislative_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"idea_id" uuid NOT NULL,
	"action_id" uuid,
	"stage" "milestone_stage" NOT NULL,
	"title" varchar(180) NOT NULL,
	"description" varchar(3000) NOT NULL,
	"occurred_at" timestamp with time zone,
	"source_url" text,
	"verification" "verification_status" DEFAULT 'pending' NOT NULL,
	"recorded_by" uuid NOT NULL,
	"verified_by" uuid,
	"verified_at" timestamp with time zone,
	"verification_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legislator_committees" (
	"legislator_id" uuid NOT NULL,
	"committee_id" uuid NOT NULL,
	"role" varchar(80),
	"verified_at" timestamp with time zone,
	CONSTRAINT "legislator_committees_legislator_id_committee_id_pk" PRIMARY KEY("legislator_id","committee_id")
);
--> statement-breakpoint
CREATE TABLE "legislators" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" varchar(180) NOT NULL,
	"position" varchar(100) NOT NULL,
	"chamber" varchar(60) NOT NULL,
	"county" varchar(80),
	"constituency" varchar(100),
	"party" varchar(100),
	"photo_url" text,
	"official_profile_url" text,
	"contact_url" text,
	"is_published" boolean DEFAULT false NOT NULL,
	"verification" "verification_status" DEFAULT 'unverified' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moderation_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"moderator_id" uuid NOT NULL,
	"target_type" varchar(20) NOT NULL,
	"target_id" uuid NOT NULL,
	"action" varchar(40) NOT NULL,
	"reason" varchar(2000),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"email_updates" boolean DEFAULT false NOT NULL,
	"in_app_updates" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" varchar(80) NOT NULL,
	"title" varchar(180) NOT NULL,
	"body" varchar(1000) NOT NULL,
	"href" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(320) NOT NULL,
	"password_hash" text NOT NULL,
	"full_name" varchar(160) NOT NULL,
	"public_name" varchar(100),
	"county" varchar(80) NOT NULL,
	"constituency" varchar(100),
	"role" "user_role" DEFAULT 'citizen' NOT NULL,
	"status" "account_status" DEFAULT 'pending_verification' NOT NULL,
	"email_verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_idea_id_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."ideas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_verification_tokens" ADD CONSTRAINT "email_verification_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_documents" ADD CONSTRAINT "evidence_documents_idea_id_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."ideas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_documents" ADD CONSTRAINT "evidence_documents_action_id_legislative_actions_id_fk" FOREIGN KEY ("action_id") REFERENCES "public"."legislative_actions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_documents" ADD CONSTRAINT "evidence_documents_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_action_links" ADD CONSTRAINT "idea_action_links_idea_id_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."ideas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_action_links" ADD CONSTRAINT "idea_action_links_action_id_legislative_actions_id_fk" FOREIGN KEY ("action_id") REFERENCES "public"."legislative_actions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_action_links" ADD CONSTRAINT "idea_action_links_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_supporters" ADD CONSTRAINT "idea_supporters_idea_id_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."ideas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_supporters" ADD CONSTRAINT "idea_supporters_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legislative_actions" ADD CONSTRAINT "legislative_actions_sponsor_id_legislators_id_fk" FOREIGN KEY ("sponsor_id") REFERENCES "public"."legislators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legislative_actions" ADD CONSTRAINT "legislative_actions_committee_id_committees_id_fk" FOREIGN KEY ("committee_id") REFERENCES "public"."committees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legislative_actions" ADD CONSTRAINT "legislative_actions_verifier_id_users_id_fk" FOREIGN KEY ("verifier_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legislative_milestones" ADD CONSTRAINT "legislative_milestones_idea_id_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."ideas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legislative_milestones" ADD CONSTRAINT "legislative_milestones_action_id_legislative_actions_id_fk" FOREIGN KEY ("action_id") REFERENCES "public"."legislative_actions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legislative_milestones" ADD CONSTRAINT "legislative_milestones_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legislative_milestones" ADD CONSTRAINT "legislative_milestones_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legislator_committees" ADD CONSTRAINT "legislator_committees_legislator_id_legislators_id_fk" FOREIGN KEY ("legislator_id") REFERENCES "public"."legislators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legislator_committees" ADD CONSTRAINT "legislator_committees_committee_id_committees_id_fk" FOREIGN KEY ("committee_id") REFERENCES "public"."committees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_moderator_id_users_id_fk" FOREIGN KEY ("moderator_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_actor_created_idx" ON "audit_logs" USING btree ("actor_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_entity_idx" ON "audit_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "comments_idea_created_idx" ON "comments" USING btree ("idea_id","created_at");--> statement-breakpoint
CREATE INDEX "comments_author_idx" ON "comments" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "content_reports_status_created_idx" ON "content_reports" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "verification_tokens_user_idx" ON "email_verification_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "evidence_idea_idx" ON "evidence_documents" USING btree ("idea_id");--> statement-breakpoint
CREATE INDEX "evidence_action_idx" ON "evidence_documents" USING btree ("action_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idea_action_relationship_unique" ON "idea_action_links" USING btree ("idea_id","action_id","relationship");--> statement-breakpoint
CREATE INDEX "idea_action_idea_idx" ON "idea_action_links" USING btree ("idea_id");--> statement-breakpoint
CREATE INDEX "idea_action_action_idx" ON "idea_action_links" USING btree ("action_id");--> statement-breakpoint
CREATE INDEX "idea_supporters_user_idx" ON "idea_supporters" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ideas_status_created_idx" ON "ideas" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "ideas_county_category_idx" ON "ideas" USING btree ("county","category");--> statement-breakpoint
CREATE INDEX "ideas_author_idx" ON "ideas" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "legislative_actions_type_date_idx" ON "legislative_actions" USING btree ("action_type","introduced_at");--> statement-breakpoint
CREATE INDEX "legislative_actions_verification_idx" ON "legislative_actions" USING btree ("verification");--> statement-breakpoint
CREATE INDEX "milestones_idea_date_idx" ON "legislative_milestones" USING btree ("idea_id","occurred_at");--> statement-breakpoint
CREATE INDEX "milestones_verification_idx" ON "legislative_milestones" USING btree ("verification");--> statement-breakpoint
CREATE INDEX "legislators_chamber_county_idx" ON "legislators" USING btree ("chamber","county");--> statement-breakpoint
CREATE INDEX "legislators_name_idx" ON "legislators" USING btree ("full_name");--> statement-breakpoint
CREATE INDEX "moderation_target_idx" ON "moderation_actions" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "notifications_user_created_idx" ON "notifications" USING btree ("user_id","created_at");