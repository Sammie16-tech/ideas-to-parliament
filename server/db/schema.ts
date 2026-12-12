import {
  boolean,
  date,
  integer,
  index,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const roleValues = [
  "super_admin",
  "platform_admin",
  "moderator",
  "researcher",
  "verification_officer",
  "citizen",
] as const;
export const userRole = pgEnum("user_role", roleValues);
export const accountStatus = pgEnum("account_status", ["active", "suspended", "pending_verification"]);
export const ideaStatus = pgEnum("idea_status", [
  "submitted",
  "under_review",
  "open_for_support",
  "shortlisted",
  "adopted_for_advocacy",
  "legislator_engaged",
  "parliamentary_action_initiated",
  "motion_tabled",
  "motion_debated",
  "bill_introduced",
  "under_committee_review",
  "passed",
  "presidential_assent",
  "enacted",
  "rejected",
  "withdrawn",
  "no_further_action",
  "implementation_monitoring",
]);
export const ideaCategory = pgEnum("idea_category", [
  "education",
  "healthcare",
  "agriculture",
  "infrastructure",
  "employment_youth",
  "technology_innovation",
  "environment_climate",
  "security",
  "justice_human_rights",
  "devolution_county",
  "economy_taxation",
  "housing",
  "transport",
  "gender_social_protection",
  "governance_accountability",
  "other",
]);
export const actionType = pgEnum("action_type", [
  "parliamentary_question",
  "petition",
  "committee_recommendation",
  "motion",
  "bill",
  "act",
  "public_participation",
  "other",
]);
export const verificationStatus = pgEnum("verification_status", ["unverified", "pending", "verified", "rejected"]);
export const consultationStatus = pgEnum("consultation_status", ["draft", "published", "cancelled", "completed"]);
export const legalSourceType = pgEnum("legal_source_type", ["constitution", "statute", "parliamentary_record", "official_guidance"]);
export const milestoneStage = pgEnum("milestone_stage", [
  "citizen_idea_submitted",
  "public_discussion",
  "idea_reviewed",
  "legislator_interest",
  "parliamentary_engagement",
  "motion_submitted",
  "motion_debated",
  "bill_introduced",
  "first_reading",
  "second_reading",
  "committee_stage",
  "third_reading",
  "passed_by_parliament",
  "presidential_assent",
  "act_published",
  "implementation_monitoring",
  "parliamentary_question",
  "petition",
  "committee_recommendation",
  "other",
]);
export const relationshipType = pgEnum("relationship_type", [
  "direct_adoption",
  "partial_adoption",
  "inspired_by",
  "related_policy",
  "similar_no_verified_connection",
]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  googleSubject: varchar("google_subject", { length: 255 }),
  passwordHash: text("password_hash").notNull(),
  fullName: varchar("full_name", { length: 160 }).notNull(),
  publicName: varchar("public_name", { length: 100 }),
  county: varchar("county", { length: 80 }).notNull(),
  constituency: varchar("constituency", { length: 100 }),
  role: userRole("role").notNull().default("citizen"),
  status: accountStatus("status").notNull().default("pending_verification"),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("users_google_subject_unique").on(table.googleSubject),
]);

export const emailVerificationTokens = pgTable("email_verification_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("verification_tokens_user_idx").on(table.userId)]);

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("password_reset_tokens_user_idx").on(table.userId),
  index("password_reset_tokens_expiry_idx").on(table.expiresAt),
]);

export const staffInvitations = pgTable("staff_invitations", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  fullName: varchar("full_name", { length: 160 }).notNull(),
  role: userRole("role").notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  invitedBy: uuid("invited_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("staff_invitations_expiry_idx").on(table.expiresAt)]);

export const ideas = pgTable("ideas", {
  id: uuid("id").defaultRandom().primaryKey(),
  trackingCode: varchar("tracking_code", { length: 32 }).notNull().unique(),
  slug: varchar("slug", { length: 180 }).notNull().unique(),
  authorId: uuid("author_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  title: varchar("title", { length: 160 }).notNull(),
  problem: text("problem").notNull(),
  solution: text("solution").notNull(),
  whyItMatters: text("why_it_matters").notNull(),
  expectedImpact: text("expected_impact").notNull(),
  department: varchar("department", { length: 160 }),
  institution: varchar("institution", { length: 80 }),
  county: varchar("county", { length: 80 }).notNull(),
  category: ideaCategory("category").notNull(),
  status: ideaStatus("status").notNull().default("submitted"),
  verification: verificationStatus("verification").notNull().default("unverified"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("ideas_status_created_idx").on(table.status, table.createdAt),
  index("ideas_county_category_idx").on(table.county, table.category),
  index("ideas_author_idx").on(table.authorId),
]);

export const ideaDrafts = pgTable("idea_drafts", {
  id: uuid("id").defaultRandom().primaryKey(),
  authorId: uuid("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content: jsonb("content").$type<Record<string, string>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("idea_drafts_author_updated_idx").on(table.authorId, table.updatedAt),
]);

export const ideaSupporters = pgTable("idea_supporters", {
  ideaId: uuid("idea_id").notNull().references(() => ideas.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.ideaId, table.userId] }),
  index("idea_supporters_user_idx").on(table.userId),
]);

export const ideaBookmarks = pgTable("idea_bookmarks", {
  ideaId: uuid("idea_id").notNull().references(() => ideas.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.ideaId, table.userId] }),
  index("idea_bookmarks_user_idx").on(table.userId),
]);

export const comments = pgTable("comments", {
  id: uuid("id").defaultRandom().primaryKey(),
  ideaId: uuid("idea_id").notNull().references(() => ideas.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  parentId: uuid("parent_id"),
  body: varchar("body", { length: 5000 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("visible"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("comments_idea_created_idx").on(table.ideaId, table.createdAt),
  index("comments_author_idx").on(table.authorId),
]);

export const legislators = pgTable("legislators", {
  id: uuid("id").defaultRandom().primaryKey(),
  fullName: varchar("full_name", { length: 180 }).notNull(),
  position: varchar("position", { length: 100 }).notNull(),
  chamber: varchar("chamber", { length: 60 }).notNull(),
  county: varchar("county", { length: 80 }),
  constituency: varchar("constituency", { length: 100 }),
  ward: varchar("ward", { length: 100 }),
  officeLocation: varchar("office_location", { length: 240 }),
  party: varchar("party", { length: 100 }),
  photoUrl: text("photo_url"),
  officialProfileUrl: text("official_profile_url"),
  contactUrl: text("contact_url"),
  isPublished: boolean("is_published").notNull().default(false),
  verification: verificationStatus("verification").notNull().default("unverified"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("legislators_chamber_county_idx").on(table.chamber, table.county),
  index("legislators_name_idx").on(table.fullName),
  uniqueIndex("legislators_official_profile_url_unique").on(table.officialProfileUrl),
]);

export const committees = pgTable("committees", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 180 }).notNull().unique(),
  chamber: varchar("chamber", { length: 60 }).notNull(),
  officialUrl: text("official_url"),
  verification: verificationStatus("verification").notNull().default("unverified"),
});

export const legislatorCommittees = pgTable("legislator_committees", {
  legislatorId: uuid("legislator_id").notNull().references(() => legislators.id, { onDelete: "cascade" }),
  committeeId: uuid("committee_id").notNull().references(() => committees.id, { onDelete: "cascade" }),
  role: varchar("role", { length: 80 }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
}, (table) => [
  primaryKey({ columns: [table.legislatorId, table.committeeId] }),
]);

export const legislativeActions = pgTable("legislative_actions", {
  id: uuid("id").defaultRandom().primaryKey(),
  actionType: actionType("action_type").notNull(),
  title: varchar("title", { length: 240 }).notNull(),
  referenceNumber: varchar("reference_number", { length: 100 }),
  chamber: varchar("chamber", { length: 80 }),
  sponsorId: uuid("sponsor_id").references(() => legislators.id, { onDelete: "set null" }),
  committeeId: uuid("committee_id").references(() => committees.id, { onDelete: "set null" }),
  status: varchar("status", { length: 80 }).notNull(),
  introducedAt: date("introduced_at"),
  officialDocumentUrl: text("official_document_url"),
  hansardUrl: text("hansard_url"),
  kenyaLawUrl: text("kenya_law_url"),
  verification: verificationStatus("verification").notNull().default("unverified"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verifierId: uuid("verifier_id").references(() => users.id, { onDelete: "set null" }),
  verificationNotes: text("verification_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("legislative_actions_type_date_idx").on(table.actionType, table.introducedAt),
  index("legislative_actions_verification_idx").on(table.verification),
]);

export const ideaActionLinks = pgTable("idea_action_links", {
  id: uuid("id").defaultRandom().primaryKey(),
  ideaId: uuid("idea_id").notNull().references(() => ideas.id, { onDelete: "cascade" }),
  actionId: uuid("action_id").notNull().references(() => legislativeActions.id, { onDelete: "cascade" }),
  relationship: relationshipType("relationship").notNull(),
  verification: verificationStatus("verification").notNull().default("pending"),
  evidenceSummary: text("evidence_summary").notNull(),
  verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("idea_action_relationship_unique").on(table.ideaId, table.actionId, table.relationship),
  index("idea_action_idea_idx").on(table.ideaId),
  index("idea_action_action_idx").on(table.actionId),
]);

export const legislativeMilestones = pgTable("legislative_milestones", {
  id: uuid("id").defaultRandom().primaryKey(),
  ideaId: uuid("idea_id").notNull().references(() => ideas.id, { onDelete: "cascade" }),
  actionId: uuid("action_id").references(() => legislativeActions.id, { onDelete: "set null" }),
  stage: milestoneStage("stage").notNull(),
  title: varchar("title", { length: 180 }).notNull(),
  description: varchar("description", { length: 3000 }).notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }),
  sourceUrl: text("source_url"),
  verification: verificationStatus("verification").notNull().default("pending"),
  recordedBy: uuid("recorded_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verificationNotes: text("verification_notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("milestones_idea_date_idx").on(table.ideaId, table.occurredAt),
  index("milestones_verification_idx").on(table.verification),
]);

export const evidenceDocuments = pgTable("evidence_documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  ideaId: uuid("idea_id").references(() => ideas.id, { onDelete: "cascade" }),
  actionId: uuid("action_id").references(() => legislativeActions.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 240 }).notNull(),
  sourceUrl: text("source_url"),
  storageKey: text("storage_key"),
  publicationDate: date("publication_date"),
  verification: verificationStatus("verification").notNull().default("pending"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("evidence_idea_idx").on(table.ideaId),
  index("evidence_action_idx").on(table.actionId),
]);

export const legalSources = pgTable("legal_sources", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: varchar("title", { length: 240 }).notNull(),
  citation: varchar("citation", { length: 240 }).notNull(),
  sourceUrl: text("source_url").notNull(),
  sourceType: legalSourceType("source_type").notNull(),
  publicationDate: date("publication_date"),
  verification: verificationStatus("verification").notNull().default("pending"),
  createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("legal_sources_url_unique").on(table.sourceUrl),
  index("legal_sources_verification_idx").on(table.verification),
]);

export const legalSourceChunks = pgTable("legal_source_chunks", {
  id: uuid("id").defaultRandom().primaryKey(),
  sourceId: uuid("source_id").notNull().references(() => legalSources.id, { onDelete: "cascade" }),
  ordinal: integer("ordinal").notNull(),
  referenceLabel: varchar("reference_label", { length: 180 }).notNull(),
  content: text("content").notNull(),
}, (table) => [
  uniqueIndex("legal_source_chunks_source_ordinal_unique").on(table.sourceId, table.ordinal),
  index("legal_source_chunks_source_idx").on(table.sourceId),
]);

export const notifications = pgTable("notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: varchar("type", { length: 80 }).notNull(),
  title: varchar("title", { length: 180 }).notNull(),
  body: varchar("body", { length: 1000 }).notNull(),
  href: text("href"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("notifications_user_created_idx").on(table.userId, table.createdAt)]);

export const notificationPreferences = pgTable("notification_preferences", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  emailUpdates: boolean("email_updates").notNull().default(false),
  inAppUpdates: boolean("in_app_updates").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const contentReports = pgTable("content_reports", {
  id: uuid("id").defaultRandom().primaryKey(),
  reporterId: uuid("reporter_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  targetType: varchar("target_type", { length: 20 }).notNull(),
  targetId: uuid("target_id").notNull(),
  reason: varchar("reason", { length: 80 }).notNull(),
  details: varchar("details", { length: 2000 }),
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("content_reports_status_created_idx").on(table.status, table.createdAt)]);

export const moderationActions = pgTable("moderation_actions", {
  id: uuid("id").defaultRandom().primaryKey(),
  moderatorId: uuid("moderator_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  targetType: varchar("target_type", { length: 20 }).notNull(),
  targetId: uuid("target_id").notNull(),
  action: varchar("action", { length: 40 }).notNull(),
  reason: varchar("reason", { length: 2000 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("moderation_target_idx").on(table.targetType, table.targetId)]);

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  action: varchar("action", { length: 100 }).notNull(),
  entityType: varchar("entity_type", { length: 80 }).notNull(),
  entityId: uuid("entity_id"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("audit_actor_created_idx").on(table.actorId, table.createdAt),
  index("audit_entity_idx").on(table.entityType, table.entityId),
]);

export const announcements = pgTable("announcements", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: varchar("title", { length: 180 }).notNull(),
  body: varchar("body", { length: 3000 }).notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  authorId: uuid("author_id").notNull().references(() => users.id, { onDelete: "restrict" }),
});

export const consultations = pgTable("consultations", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: varchar("title", { length: 180 }).notNull(),
  summary: varchar("summary", { length: 500 }).notNull(),
  description: text("description").notNull(),
  organizer: varchar("organizer", { length: 180 }).notNull(),
  county: varchar("county", { length: 80 }),
  location: varchar("location", { length: 240 }),
  onlineUrl: text("online_url"),
  sourceUrl: text("source_url").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  deadlineAt: timestamp("deadline_at", { withTimezone: true }),
  status: consultationStatus("status").notNull().default("draft"),
  verification: verificationStatus("verification").notNull().default("pending"),
  createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("consultations_status_start_idx").on(table.status, table.startsAt),
  index("consultations_county_start_idx").on(table.county, table.startsAt),
  index("consultations_verification_idx").on(table.verification),
]);

export const consultationSubscriptions = pgTable("consultation_subscriptions", {
  consultationId: uuid("consultation_id").notNull().references(() => consultations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.consultationId, table.userId] }),
  index("consultation_subscriptions_user_idx").on(table.userId),
]);

export const contactMessages = pgTable("contact_messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  enquiryType: varchar("enquiry_type", { length: 40 }).notNull(),
  message: varchar("message", { length: 5000 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("new"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type UserRole = (typeof roleValues)[number];
