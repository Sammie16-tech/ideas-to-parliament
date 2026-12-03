CREATE TYPE "public"."legal_source_type" AS ENUM('constitution', 'statute', 'parliamentary_record', 'official_guidance');--> statement-breakpoint
CREATE TABLE "legal_source_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"reference_label" varchar(180) NOT NULL,
	"content" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legal_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(240) NOT NULL,
	"citation" varchar(240) NOT NULL,
	"source_url" text NOT NULL,
	"source_type" "legal_source_type" NOT NULL,
	"publication_date" date,
	"verification" "verification_status" DEFAULT 'pending' NOT NULL,
	"created_by" uuid NOT NULL,
	"verified_by" uuid,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "legal_source_chunks" ADD CONSTRAINT "legal_source_chunks_source_id_legal_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."legal_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_sources" ADD CONSTRAINT "legal_sources_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_sources" ADD CONSTRAINT "legal_sources_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "legal_source_chunks_source_ordinal_unique" ON "legal_source_chunks" USING btree ("source_id","ordinal");--> statement-breakpoint
CREATE INDEX "legal_source_chunks_source_idx" ON "legal_source_chunks" USING btree ("source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "legal_sources_url_unique" ON "legal_sources" USING btree ("source_url");--> statement-breakpoint
CREATE INDEX "legal_sources_verification_idx" ON "legal_sources" USING btree ("verification");