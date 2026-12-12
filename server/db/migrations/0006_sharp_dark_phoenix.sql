CREATE TYPE "public"."consultation_status" AS ENUM('draft', 'published', 'cancelled', 'completed');--> statement-breakpoint
CREATE TABLE "consultation_subscriptions" (
	"consultation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consultation_subscriptions_consultation_id_user_id_pk" PRIMARY KEY("consultation_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "consultations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(180) NOT NULL,
	"summary" varchar(500) NOT NULL,
	"description" text NOT NULL,
	"organizer" varchar(180) NOT NULL,
	"county" varchar(80),
	"location" varchar(240),
	"online_url" text,
	"source_url" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"deadline_at" timestamp with time zone,
	"status" "consultation_status" DEFAULT 'draft' NOT NULL,
	"verification" "verification_status" DEFAULT 'pending' NOT NULL,
	"created_by" uuid NOT NULL,
	"verified_by" uuid,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "consultation_subscriptions" ADD CONSTRAINT "consultation_subscriptions_consultation_id_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "public"."consultations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultation_subscriptions" ADD CONSTRAINT "consultation_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consultation_subscriptions_user_idx" ON "consultation_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "consultations_status_start_idx" ON "consultations" USING btree ("status","starts_at");--> statement-breakpoint
CREATE INDEX "consultations_county_start_idx" ON "consultations" USING btree ("county","starts_at");--> statement-breakpoint
CREATE INDEX "consultations_verification_idx" ON "consultations" USING btree ("verification");