import { createHash } from "node:crypto";
import { Router } from "express";
import { and, count, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db/index.js";
import { sendStaffInvitationEmail } from "../email.js";
import {
  auditLogs,
  comments,
  committees,
  contentReports,
  contactMessages,
  evidenceDocuments,
  legalSources,
  legalSourceChunks,
  ideaActionLinks,
  ideas,
  ideaSupporters,
  legislativeActions,
  legislativeMilestones,
  legislators,
  moderationActions,
  announcements,
  notifications,
  users,
  ideaStatus,
  actionType,
  relationshipType,
  milestoneStage,
  verificationStatus,
  legalSourceType,
  staffInvitations,
  type UserRole,
} from "../db/schema.js";
import { fetchOfficialSourceText, normalizeOfficialSourceUrl, splitLegalSource } from "../legal-corpus.js";
import {
  ApiError,
  canModerate,
  canResearch,
  canVerify,
  requireAuth,
  requireRoles,
  createOpaqueToken,
  getPathParam,
} from "../security.js";

export const adminRouter = Router();

const staffRoles: UserRole[] = ["super_admin", "platform_admin", "moderator", "researcher", "verification_officer"];
const adminRoles: UserRole[] = ["super_admin", "platform_admin"];
const researcherRoles: UserRole[] = ["super_admin", "platform_admin", "researcher"];
const verifierRoles: UserRole[] = ["super_admin", "platform_admin", "verification_officer"];

adminRouter.use(requireAuth);

function assertRole(role: UserRole, check: (role: UserRole) => boolean, message: string) {
  if (!check(role)) throw new ApiError(403, "permission_denied", message);
}

async function writeAudit(actorId: string, action: string, entityType: string, entityId: string | null, metadata: Record<string, unknown> = {}) {
  await getDb().insert(auditLogs).values({ actorId, action, entityType, entityId, metadata });
}

async function persistLegalSource(actorId: string, input: {
  title: string;
  citation: string;
  sourceUrl: string;
  sourceType: (typeof legalSourceType.enumValues)[number];
  publicationDate?: string;
  fullText: string;
}) {
  const sourceUrl = normalizeOfficialSourceUrl(input.sourceUrl);
  const chunks = splitLegalSource(input.fullText);
  if (!chunks.length) throw new ApiError(400, "legal_source_text_invalid", "The source text did not contain any indexable content.");
  const [duplicate] = await getDb().select({ id: legalSources.id }).from(legalSources)
    .where(eq(legalSources.sourceUrl, sourceUrl)).limit(1);
  if (duplicate) throw new ApiError(409, "legal_source_exists", "This official source URL is already in the corpus.");
  const source = await getDb().transaction(async (tx) => {
    const [created] = await tx.insert(legalSources).values({
      title: input.title,
      citation: input.citation,
      sourceUrl,
      sourceType: input.sourceType,
      publicationDate: input.publicationDate || null,
      createdBy: actorId,
      verification: "pending",
    }).returning();
    await tx.insert(legalSourceChunks).values(chunks.map((chunk) => ({ ...chunk, sourceId: created.id })));
    await tx.insert(auditLogs).values({
      actorId,
      action: "legal_source.created",
      entityType: "legal_source",
      entityId: created.id,
      metadata: { sourceType: input.sourceType, sourceUrl, chunkCount: chunks.length },
    });
    return created;
  });
  return { source, chunkCount: chunks.length };
}

adminRouter.get("/overview", requireRoles(...adminRoles), async (_request, response) => {
  const db = getDb();
  const [
    [totalUsers],
    [totalIdeas],
    [pendingIdeas],
    [publishedIdeas],
    [reportedContent],
    [actions],
    [verificationQueue],
  ] = await Promise.all([
    db.select({ value: count() }).from(users),
    db.select({ value: count() }).from(ideas),
    db.select({ value: count() }).from(ideas).where(inArray(ideas.status, ["submitted", "under_review"])),
    db.select({ value: count() }).from(ideas).where(sql`${ideas.publishedAt} is not null`),
    db.select({ value: count() }).from(contentReports).where(eq(contentReports.status, "pending")),
    db.select({ value: count() }).from(legislativeActions),
    db.select({ value: count() }).from(legislativeActions).where(eq(legislativeActions.verification, "pending")),
  ]);
  response.json({
    registeredUsers: Number(totalUsers.value),
    submissions: Number(totalIdeas.value),
    pendingSubmissions: Number(pendingIdeas.value),
    approvedIdeas: Number(publishedIdeas.value),
    reportedContent: Number(reportedContent.value),
    legislativeActions: Number(actions.value),
    verificationQueue: Number(verificationQueue.value),
  });
});

adminRouter.get("/ideas", requireRoles(...adminRoles, "moderator"), async (request, response) => {
  const status = typeof request.query.status === "string" ? request.query.status : undefined;
  const where = status === "needs_review"
    ? inArray(ideas.status, ["submitted", "under_review"])
    : status && ideaStatus.enumValues.includes(status as (typeof ideaStatus.enumValues)[number])
      ? eq(ideas.status, status as (typeof ideaStatus.enumValues)[number])
      : undefined;
  const rows = await getDb().select({
    id: ideas.id,
    trackingCode: ideas.trackingCode,
    title: ideas.title,
    county: ideas.county,
    category: ideas.category,
    status: ideas.status,
    createdAt: ideas.createdAt,
    authorId: users.id,
    authorName: users.fullName,
    authorEmail: users.email,
  }).from(ideas).innerJoin(users, eq(users.id, ideas.authorId))
    .where(where)
    .orderBy(desc(ideas.createdAt))
    .limit(100);
  response.json({ submissions: rows });
});

adminRouter.patch("/ideas/:id/status", requireRoles(...staffRoles), async (request, response) => {
  const role = request.user!.role;
  assertRole(role, canModerate, "Only moderators and administrators can review submissions.");
  const input = z.object({
    status: z.enum(ideaStatus.enumValues),
    reason: z.string().trim().min(4).max(2000),
  }).parse(request.body);
  const ideaId = getPathParam(request, "id");
  const [existing] = await getDb().select({ id: ideas.id, authorId: ideas.authorId, title: ideas.title, publishedAt: ideas.publishedAt })
    .from(ideas).where(eq(ideas.id, ideaId)).limit(1);
  if (!existing) throw new ApiError(404, "idea_not_found", "Idea not found.");
  const isPublic = !["submitted", "under_review", "rejected", "withdrawn"].includes(input.status);
  const updated = await getDb().transaction(async (tx) => {
    const [idea] = await tx.update(ideas).set({
      status: input.status,
      publishedAt: isPublic ? existing.publishedAt ?? new Date() : null,
      updatedAt: new Date(),
    }).where(eq(ideas.id, existing.id)).returning({
      id: ideas.id,
      trackingCode: ideas.trackingCode,
      status: ideas.status,
      publishedAt: ideas.publishedAt,
    });
    await tx.insert(moderationActions).values({
      moderatorId: request.user!.id,
      targetType: "idea",
      targetId: existing.id,
      action: input.status,
      reason: input.reason,
    });
    await tx.insert(auditLogs).values({
      actorId: request.user!.id,
      action: "idea.status_changed",
      entityType: "idea",
      entityId: existing.id,
      metadata: { status: input.status, reason: input.reason },
    });
    await tx.insert(notifications).values({
      userId: existing.authorId,
      type: input.status === "under_review" ? "idea_changes_requested" : "idea_status_changed",
      title: input.status === "under_review" ? "Your idea needs attention" : "Your idea status changed",
      body: `${existing.title}: ${input.reason}`,
      href: `/tracker?code=${encodeURIComponent(idea.trackingCode)}`,
    });
    return idea;
  });
  response.json({ idea: updated });
});

adminRouter.post("/ideas/:id/merge", requireRoles(...adminRoles), async (request, response) => {
  const input = z.object({ duplicateId: z.string().uuid(), reason: z.string().trim().min(5).max(2000) }).parse(request.body);
  const canonicalId = getPathParam(request, "id");
  if (canonicalId === input.duplicateId) throw new ApiError(400, "merge_invalid", "Choose two different ideas.");
  const db = getDb();
  const [canonical, duplicate] = await Promise.all([
    db.select({ id: ideas.id }).from(ideas).where(eq(ideas.id, canonicalId)).limit(1),
    db.select({ id: ideas.id }).from(ideas).where(eq(ideas.id, input.duplicateId)).limit(1),
  ]);
  if (!canonical.length || !duplicate.length) throw new ApiError(404, "idea_not_found", "One of the selected ideas was not found.");
  await db.transaction(async (tx) => {
    const supporters = await tx.select({ userId: ideaSupporters.userId }).from(ideaSupporters)
      .where(eq(ideaSupporters.ideaId, input.duplicateId));
    if (supporters.length) {
      await tx.insert(ideaSupporters).values(supporters.map(({ userId }) => ({ ideaId: canonicalId, userId }))).onConflictDoNothing();
    }
    await tx.delete(ideaSupporters).where(eq(ideaSupporters.ideaId, input.duplicateId));
    await tx.update(comments).set({ ideaId: canonicalId }).where(eq(comments.ideaId, input.duplicateId));
    const oldLinks = await tx.select().from(ideaActionLinks).where(eq(ideaActionLinks.ideaId, input.duplicateId));
    for (const link of oldLinks) {
      await tx.insert(ideaActionLinks).values({
        ideaId: canonicalId,
        actionId: link.actionId,
        relationship: link.relationship,
        verification: link.verification,
        evidenceSummary: link.evidenceSummary,
        verifiedBy: link.verifiedBy,
        verifiedAt: link.verifiedAt,
      }).onConflictDoNothing();
    }
    await tx.delete(ideaActionLinks).where(eq(ideaActionLinks.ideaId, input.duplicateId));
    await tx.update(ideas).set({ status: "withdrawn", updatedAt: new Date() }).where(eq(ideas.id, input.duplicateId));
    await tx.insert(moderationActions).values({
      moderatorId: request.user!.id,
      targetType: "idea",
      targetId: input.duplicateId,
      action: "merged",
      reason: input.reason,
    });
    await tx.insert(auditLogs).values({
      actorId: request.user!.id,
      action: "idea.merged",
      entityType: "idea",
      entityId: input.duplicateId,
      metadata: { canonicalId, reason: input.reason },
    });
  });
  response.json({ message: "Duplicate merged. Supporters, comments and legislative links were preserved on the canonical idea." });
});

adminRouter.get("/reports", requireRoles(...staffRoles), async (request, response) => {
  assertRole(request.user!.role, canModerate, "Only moderators and administrators can review reports.");
  const rows = await getDb().select().from(contentReports)
    .where(eq(contentReports.status, "pending"))
    .orderBy(desc(contentReports.createdAt))
    .limit(100);
  response.json({ reports: rows });
});

adminRouter.patch("/reports/:id", requireRoles(...staffRoles), async (request, response) => {
  assertRole(request.user!.role, canModerate, "Only moderators and administrators can review reports.");
  const input = z.object({
    status: z.enum(["resolved", "dismissed"]),
    moderationAction: z.enum(["none", "hide", "restore"]).default("none"),
    reason: z.string().trim().min(4).max(2000),
  }).parse(request.body);
  const [report] = await getDb().select().from(contentReports).where(eq(contentReports.id, getPathParam(request, "id"))).limit(1);
  if (!report) throw new ApiError(404, "report_not_found", "Report not found.");
  if (report.targetType === "idea" && input.moderationAction === "restore") {
    throw new ApiError(400, "idea_restore_requires_review", "Review the hidden idea and choose its correct publication status in the moderation queue.");
  }
  await getDb().transaction(async (tx) => {
    await tx.update(contentReports).set({
      status: input.status,
      reviewedBy: request.user!.id,
      reviewedAt: new Date(),
    }).where(eq(contentReports.id, report.id));
    if (input.moderationAction !== "none") {
      if (report.targetType === "comment") {
        await tx.update(comments).set({ status: input.moderationAction === "hide" ? "hidden" : "visible" })
          .where(eq(comments.id, report.targetId));
      } else {
        await tx.update(ideas).set({
          status: "under_review",
          publishedAt: null,
          updatedAt: new Date(),
        }).where(eq(ideas.id, report.targetId));
      }
      await tx.insert(moderationActions).values({
        moderatorId: request.user!.id,
        targetType: report.targetType,
        targetId: report.targetId,
        action: input.moderationAction,
        reason: input.reason,
      });
    }
    await tx.insert(auditLogs).values({
      actorId: request.user!.id,
      action: "content_report.reviewed",
      entityType: "content_report",
      entityId: report.id,
      metadata: { status: input.status, moderationAction: input.moderationAction, reason: input.reason },
    });
  });
  response.json({ message: "Report reviewed." });
});

adminRouter.post("/legislators", requireRoles(...adminRoles), async (request, response) => {
  const input = z.object({
    fullName: z.string().trim().min(2).max(180),
    position: z.string().trim().min(2).max(100),
    chamber: z.string().trim().min(2).max(60),
    county: z.string().trim().max(80).optional(),
    constituency: z.string().trim().max(100).optional(),
    ward: z.string().trim().max(100).optional(),
    officeLocation: z.string().trim().max(240).optional(),
    party: z.string().trim().max(100).optional(),
    photoUrl: z.url().optional(),
    officialProfileUrl: z.url().optional(),
    contactUrl: z.url().optional(),
    isPublished: z.boolean().default(false),
  }).parse(request.body);
  const [legislator] = await getDb().insert(legislators).values({
    ...input,
    county: input.county || null,
    constituency: input.constituency || null,
    ward: input.ward || null,
    officeLocation: input.officeLocation || null,
    party: input.party || null,
    photoUrl: input.photoUrl || null,
    officialProfileUrl: input.officialProfileUrl || null,
    contactUrl: input.contactUrl || null,
  }).returning();
  await writeAudit(request.user!.id, "legislator.created", "legislator", legislator.id);
  response.status(201).json({ legislator });
});

adminRouter.patch("/legislators/:id", requireRoles(...adminRoles), async (request, response) => {
  const input = z.object({
    fullName: z.string().trim().min(2).max(180).optional(),
    position: z.string().trim().min(2).max(100).optional(),
    chamber: z.string().trim().min(2).max(60).optional(),
    county: z.string().trim().max(80).nullable().optional(),
    constituency: z.string().trim().max(100).nullable().optional(),
    ward: z.string().trim().max(100).nullable().optional(),
    officeLocation: z.string().trim().max(240).nullable().optional(),
    party: z.string().trim().max(100).nullable().optional(),
    photoUrl: z.url().nullable().optional(),
    officialProfileUrl: z.url().nullable().optional(),
    contactUrl: z.url().nullable().optional(),
    isPublished: z.boolean().optional(),
    verification: z.enum(verificationStatus.enumValues).optional(),
  }).parse(request.body);
  const [updated] = await getDb().update(legislators)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(legislators.id, getPathParam(request, "id")))
    .returning();
  if (!updated) throw new ApiError(404, "legislator_not_found", "Legislator not found.");
  await writeAudit(request.user!.id, "legislator.updated", "legislator", updated.id, input);
  response.json({ legislator: updated });
});

adminRouter.post("/actions", requireRoles(...researcherRoles), async (request, response) => {
  assertRole(request.user!.role, canResearch, "Only legislative researchers and administrators can add parliamentary actions.");
  const input = z.object({
    actionType: z.enum(actionType.enumValues),
    title: z.string().trim().min(4).max(240),
    referenceNumber: z.string().trim().max(100).optional(),
    chamber: z.string().trim().max(80).optional(),
    sponsorId: z.string().uuid().optional(),
    committeeId: z.string().uuid().optional(),
    status: z.string().trim().min(2).max(80),
    introducedAt: z.iso.date().optional(),
    officialDocumentUrl: z.url().optional(),
    hansardUrl: z.url().optional(),
    kenyaLawUrl: z.url().optional(),
    verificationNotes: z.string().trim().max(3000).optional(),
  }).parse(request.body);
  const [action] = await getDb().insert(legislativeActions).values({
    ...input,
    sponsorId: input.sponsorId || null,
    committeeId: input.committeeId || null,
    introducedAt: input.introducedAt || null,
    officialDocumentUrl: input.officialDocumentUrl || null,
    hansardUrl: input.hansardUrl || null,
    kenyaLawUrl: input.kenyaLawUrl || null,
    verificationNotes: input.verificationNotes || null,
    verification: "pending",
  }).returning();
  await writeAudit(request.user!.id, "legislative_action.created", "legislative_action", action.id);
  response.status(201).json({ action });
});

adminRouter.post("/actions/:id/verify", requireRoles(...verifierRoles), async (request, response) => {
  assertRole(request.user!.role, canVerify, "Only verification officers and administrators can verify parliamentary records.");
  const input = z.object({
    verification: z.enum(["verified", "rejected"]),
    notes: z.string().trim().min(5).max(3000),
  }).parse(request.body);
  const actionId = getPathParam(request, "id");
  if (input.verification === "verified") {
    const [existing] = await getDb().select().from(legislativeActions).where(eq(legislativeActions.id, actionId)).limit(1);
    if (!existing) throw new ApiError(404, "action_not_found", "Parliamentary action not found.");
    const hasOfficialUrl = Boolean(existing.officialDocumentUrl || existing.hansardUrl || existing.kenyaLawUrl);
    const hasVerifiedEvidence = (await getDb().select({ id: evidenceDocuments.id }).from(evidenceDocuments)
      .where(and(
        eq(evidenceDocuments.actionId, actionId),
        eq(evidenceDocuments.verification, "verified"),
        or(isNotNull(evidenceDocuments.sourceUrl), isNotNull(evidenceDocuments.storageKey)),
      )).limit(1)).length > 0;
    if (!hasOfficialUrl && !hasVerifiedEvidence) {
      throw new ApiError(400, "evidence_required", "A source document, Hansard, Kenya Law URL or separately verified evidence record is required.");
    }
  }
  const [action] = await getDb().update(legislativeActions).set({
    verification: input.verification,
    verifiedAt: input.verification === "verified" ? new Date() : null,
    verifierId: request.user!.id,
    verificationNotes: input.notes,
    updatedAt: new Date(),
  }).where(eq(legislativeActions.id, actionId)).returning();
  if (!action) throw new ApiError(404, "action_not_found", "Parliamentary action not found.");
  await writeAudit(request.user!.id, "legislative_action.verified", "legislative_action", action.id, input);
  response.json({ action });
});

adminRouter.post("/ideas/:ideaId/milestones", requireRoles(...researcherRoles), async (request, response) => {
  const input = z.object({
    actionId: z.string().uuid().optional(),
    stage: z.enum(milestoneStage.enumValues),
    title: z.string().trim().min(3).max(180),
    description: z.string().trim().min(8).max(3000),
    occurredAt: z.iso.datetime().optional(),
    sourceUrl: z.url().optional(),
  }).parse(request.body);
  const ideaId = getPathParam(request, "ideaId");
  const [idea] = await getDb().select({ id: ideas.id }).from(ideas).where(eq(ideas.id, ideaId)).limit(1);
  if (!idea) throw new ApiError(404, "idea_not_found", "Idea not found.");
  if (input.actionId) {
    const [action] = await getDb().select({ id: legislativeActions.id }).from(legislativeActions)
      .where(eq(legislativeActions.id, input.actionId)).limit(1);
    if (!action) throw new ApiError(404, "action_not_found", "Linked parliamentary action not found.");
  }
  const [milestone] = await getDb().insert(legislativeMilestones).values({
    ideaId,
    actionId: input.actionId || null,
    stage: input.stage,
    title: input.title,
    description: input.description,
    occurredAt: input.occurredAt ? new Date(input.occurredAt) : null,
    sourceUrl: input.sourceUrl || null,
    recordedBy: request.user!.id,
    verification: "pending",
  }).returning();
  await writeAudit(request.user!.id, "milestone.created", "legislative_milestone", milestone.id);
  response.status(201).json({ milestone });
});

adminRouter.patch("/milestones/:id/verify", requireRoles(...verifierRoles), async (request, response) => {
  assertRole(request.user!.role, canVerify, "Only verification officers and administrators can verify milestones.");
  const input = z.object({
    verification: z.enum(["verified", "rejected"]),
    notes: z.string().trim().min(5).max(3000),
  }).parse(request.body);
  const [existing] = await getDb().select().from(legislativeMilestones)
    .where(eq(legislativeMilestones.id, getPathParam(request, "id"))).limit(1);
  if (!existing) throw new ApiError(404, "milestone_not_found", "Milestone not found.");
  if (input.verification === "verified") {
    const hasVerifiedAction = existing.actionId
      ? (await getDb().select({ id: legislativeActions.id }).from(legislativeActions)
        .where(and(eq(legislativeActions.id, existing.actionId), eq(legislativeActions.verification, "verified"))).limit(1)).length > 0
      : false;
    if (!existing.sourceUrl && !hasVerifiedAction) {
      throw new ApiError(400, "evidence_required", "A public source URL or separately verified parliamentary action is required.");
    }
  }
  const [milestone] = await getDb().update(legislativeMilestones).set({
    verification: input.verification,
    verifiedBy: request.user!.id,
    verifiedAt: input.verification === "verified" ? new Date() : null,
    verificationNotes: input.notes,
  }).where(eq(legislativeMilestones.id, existing.id)).returning();
  await writeAudit(request.user!.id, "milestone.verified", "legislative_milestone", milestone.id, input);
  response.json({ milestone });
});

adminRouter.post("/ideas/:ideaId/actions", requireRoles(...researcherRoles), async (request, response) => {
  assertRole(request.user!.role, canResearch, "Only legislative researchers and administrators can link parliamentary actions.");
  const input = z.object({
    actionId: z.string().uuid(),
    relationship: z.enum(relationshipType.enumValues),
    evidenceSummary: z.string().trim().min(12).max(3000),
  }).parse(request.body);
  const [idea] = await getDb().select({ id: ideas.id }).from(ideas).where(eq(ideas.id, getPathParam(request, "ideaId"))).limit(1);
  const [action] = await getDb().select({ id: legislativeActions.id }).from(legislativeActions)
    .where(eq(legislativeActions.id, input.actionId)).limit(1);
  if (!idea || !action) throw new ApiError(404, "record_not_found", "Idea or parliamentary action not found.");
  const [link] = await getDb().insert(ideaActionLinks).values({
    ideaId: idea.id,
    actionId: action.id,
    relationship: input.relationship,
    evidenceSummary: input.evidenceSummary,
    verification: "pending",
  }).onConflictDoNothing().returning();
  if (!link) throw new ApiError(409, "connection_exists", "This relationship is already recorded.");
  await writeAudit(request.user!.id, "idea_action_link.created", "idea_action_link", link.id, input);
  response.status(201).json({ link });
});

adminRouter.patch("/ideas/:ideaId/actions/:linkId/verify", requireRoles(...verifierRoles), async (request, response) => {
  assertRole(request.user!.role, canVerify, "Only verification officers and administrators can verify idea-to-action links.");
  const input = z.object({
    verification: z.enum(["verified", "rejected"]),
    notes: z.string().trim().min(5).max(3000),
  }).parse(request.body);
  const ideaId = getPathParam(request, "ideaId");
  const linkId = getPathParam(request, "linkId");
  const [link] = await getDb().select().from(ideaActionLinks).where(and(
    eq(ideaActionLinks.id, linkId),
    eq(ideaActionLinks.ideaId, ideaId),
  )).limit(1);
  if (!link) throw new ApiError(404, "idea_action_link_not_found", "Idea-to-action connection not found.");
  if (input.verification === "verified") {
    const [action] = await getDb().select({ verification: legislativeActions.verification })
      .from(legislativeActions).where(eq(legislativeActions.id, link.actionId)).limit(1);
    const [evidence] = await getDb().select({ id: evidenceDocuments.id }).from(evidenceDocuments)
      .where(and(
        eq(evidenceDocuments.verification, "verified"),
        or(eq(evidenceDocuments.ideaId, ideaId), eq(evidenceDocuments.actionId, link.actionId)),
        or(isNotNull(evidenceDocuments.sourceUrl), isNotNull(evidenceDocuments.storageKey)),
      )).limit(1);
    if (action?.verification !== "verified" || !evidence) {
      throw new ApiError(400, "evidence_required", "A verified parliamentary action and verified source evidence are both required.");
    }
  }
  const [updated] = await getDb().update(ideaActionLinks).set({
    verification: input.verification,
    verifiedBy: request.user!.id,
    verifiedAt: input.verification === "verified" ? new Date() : null,
  }).where(eq(ideaActionLinks.id, link.id)).returning();
  await writeAudit(request.user!.id, "idea_action_link.verified", "idea_action_link", updated.id, input);
  response.json({ link: updated });
});

adminRouter.post("/evidence", requireRoles(...researcherRoles), async (request, response) => {
  const input = z.object({
    ideaId: z.string().uuid().optional(),
    actionId: z.string().uuid().optional(),
    title: z.string().trim().min(3).max(240),
    sourceUrl: z.url().optional(),
    publicationDate: z.iso.date().optional(),
    notes: z.string().trim().max(3000).optional(),
  }).refine((value) => Boolean(value.ideaId || value.actionId), "Evidence must be attached to an idea or action.")
    .parse(request.body);
  const [evidence] = await getDb().insert(evidenceDocuments).values({
    ...input,
    ideaId: input.ideaId || null,
    actionId: input.actionId || null,
    sourceUrl: input.sourceUrl || null,
    publicationDate: input.publicationDate || null,
    notes: input.notes || null,
    verification: "pending",
  }).returning();
  await writeAudit(request.user!.id, "evidence.created", "evidence_document", evidence.id);
  response.status(201).json({ evidence });
});

adminRouter.patch("/evidence/:id/verify", requireRoles(...verifierRoles), async (request, response) => {
  assertRole(request.user!.role, canVerify, "Only verification officers and administrators can verify evidence.");
  const input = z.object({ verification: z.enum(["verified", "rejected"]), notes: z.string().trim().min(5).max(3000) }).parse(request.body);
  const evidenceId = getPathParam(request, "id");
  const [existing] = await getDb().select().from(evidenceDocuments).where(eq(evidenceDocuments.id, evidenceId)).limit(1);
  if (!existing) throw new ApiError(404, "evidence_not_found", "Evidence record not found.");
  if (input.verification === "verified" && !existing.sourceUrl && !existing.storageKey) {
    throw new ApiError(400, "evidence_source_required", "Evidence needs a source URL or a file in configured storage before verification.");
  }
  const [evidence] = await getDb().update(evidenceDocuments).set({
    verification: input.verification,
    verifiedAt: input.verification === "verified" ? new Date() : null,
    verifiedBy: request.user!.id,
    notes: input.notes,
  }).where(eq(evidenceDocuments.id, evidenceId)).returning();
  await writeAudit(request.user!.id, "evidence.verified", "evidence_document", evidence.id, input);
  response.json({ evidence });
});

adminRouter.get("/audit-log", requireRoles(...adminRoles), async (_request, response) => {
  const rows = await getDb().select({
    id: auditLogs.id,
    actorId: auditLogs.actorId,
    actorName: users.fullName,
    action: auditLogs.action,
    entityType: auditLogs.entityType,
    entityId: auditLogs.entityId,
    metadata: auditLogs.metadata,
    createdAt: auditLogs.createdAt,
  }).from(auditLogs).leftJoin(users, eq(users.id, auditLogs.actorId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(200);
  response.json({ auditLog: rows });
});

adminRouter.get("/users", requireRoles("super_admin"), async (_request, response) => {
  const rows = await getDb().select({
    id: users.id,
    email: users.email,
    fullName: users.fullName,
    role: users.role,
    status: users.status,
    createdAt: users.createdAt,
  }).from(users).orderBy(desc(users.createdAt)).limit(200);
  response.json({ users: rows });
});

adminRouter.post("/users/invite", requireRoles("super_admin"), async (request, response) => {
  const input = z.object({
    email: z.string().trim().email().max(320),
    fullName: z.string().trim().min(2).max(160),
    role: z.enum(["super_admin", "platform_admin", "moderator", "researcher", "verification_officer"]),
  }).parse(request.body);
  const email = input.email.toLowerCase();
  const configuredOrigin = process.env.APP_ORIGIN?.replace(/\/$/, "");
  if (process.env.NODE_ENV === "production" && !configuredOrigin) {
    throw new ApiError(503, "app_origin_missing", "APP_ORIGIN must be configured before staff invitations can be sent.");
  }
  const origin = configuredOrigin ?? "http://127.0.0.1:5174";
  const [existingUser] = await getDb().select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existingUser) throw new ApiError(409, "account_exists", "This email already has an account. Update its role in the staff list instead.");

  const token = createOpaqueToken();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const [existingInvitation] = await getDb().select({
    id: staffInvitations.id,
    acceptedAt: staffInvitations.acceptedAt,
  }).from(staffInvitations).where(eq(staffInvitations.email, email)).limit(1);
  if (existingInvitation?.acceptedAt) {
    throw new ApiError(409, "invitation_already_accepted", "This staff invitation has already been accepted.");
  }

  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const invitation = existingInvitation
    ? (await getDb().update(staffInvitations).set({
      fullName: input.fullName,
      role: input.role,
      tokenHash,
      invitedBy: request.user!.id,
      expiresAt,
      createdAt: new Date(),
    }).where(eq(staffInvitations.id, existingInvitation.id)).returning({ id: staffInvitations.id }))[0]
    : (await getDb().insert(staffInvitations).values({
      email,
      fullName: input.fullName,
      role: input.role,
      tokenHash,
      invitedBy: request.user!.id,
      expiresAt,
    }).returning({ id: staffInvitations.id }))[0];
  await writeAudit(request.user!.id, "user.invitation_created", "staff_invitation", invitation.id, {
    email,
    role: input.role,
    expiresAt: expiresAt.toISOString(),
  });

  const invitationUrl = `${origin}/staff-invitation?token=${encodeURIComponent(token)}`;
  const developmentInvitationUrl = await sendStaffInvitationEmail(email, invitationUrl);
  response.status(201).json({
    message: "Staff invitation sent. It expires in seven days.",
    ...(developmentInvitationUrl ? { developmentInvitationUrl } : {}),
  });
});

adminRouter.patch("/users/:id/status", requireRoles(...adminRoles), async (request, response) => {
  const input = z.object({ status: z.enum(["active", "suspended"]) }).parse(request.body);
  const userId = getPathParam(request, "id");
  if (userId === request.user!.id && input.status === "suspended") {
    throw new ApiError(400, "self_suspension_forbidden", "You cannot suspend your own administrator account.");
  }
  const updated = await getDb().transaction(async (tx) => {
    const [user] = await tx.update(users).set({ status: input.status, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning({ id: users.id, status: users.status });
    if (user) await tx.insert(auditLogs).values({
      actorId: request.user!.id,
      action: "user.status_changed",
      entityType: "user",
      entityId: user.id,
      metadata: input,
    });
    return user;
  });
  if (!updated) throw new ApiError(404, "user_not_found", "User not found.");
  response.json({ user: updated });
});

adminRouter.patch("/legislators/:id/verify", requireRoles(...verifierRoles), async (request, response) => {
  const input = z.object({
    verification: z.enum(["verified", "rejected"]),
    notes: z.string().trim().min(5).max(3000),
  }).parse(request.body);
  const id = getPathParam(request, "id");
  const [existing] = await getDb().select().from(legislators).where(eq(legislators.id, id)).limit(1);
  if (!existing) throw new ApiError(404, "legislator_not_found", "Legislator not found.");
  if (input.verification === "verified" && !existing.officialProfileUrl) {
    throw new ApiError(400, "official_source_required", "Add an official profile URL before verifying this legislator.");
  }
  const [updated] = await getDb().update(legislators).set({
    verification: input.verification,
    updatedAt: new Date(),
  }).where(eq(legislators.id, id)).returning();
  await writeAudit(request.user!.id, "legislator.verified", "legislator", id, input);
  response.json({ legislator: updated });
});

adminRouter.patch("/users/:id/role", requireRoles("super_admin"), async (request, response) => {
  const input = z.object({ role: z.enum(["super_admin", "platform_admin", "moderator", "researcher", "verification_officer", "citizen"]) }).parse(request.body);
  const userId = getPathParam(request, "id");
  const [existing] = await getDb().select({ id: users.id, role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  if (!existing) throw new ApiError(404, "user_not_found", "User not found.");
  if (existing.role === "super_admin") {
    const [{ value: superAdminCount }] = await getDb().select({ value: count() }).from(users).where(eq(users.role, "super_admin"));
    if (Number(superAdminCount) <= 1) {
      throw new ApiError(400, "last_super_admin", "At least one super administrator must remain.");
    }
  }
  if (userId === request.user!.id) {
    throw new ApiError(400, "self_role_change_forbidden", "Use another super administrator account to change your own role.");
  }
  const updated = await getDb().transaction(async (tx) => {
    const [user] = await tx.update(users).set({ role: input.role, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning({ id: users.id, role: users.role });
    if (user) await tx.insert(auditLogs).values({
      actorId: request.user!.id,
      action: "user.role_changed",
      entityType: "user",
      entityId: user.id,
      metadata: input,
    });
    return user;
  });
  if (!updated) throw new ApiError(404, "user_not_found", "User not found.");
  response.json({ user: updated });
});

adminRouter.get("/committees", requireRoles(...staffRoles), async (_request, response) => {
  const rows = await getDb().select().from(committees).orderBy(committees.name).limit(300);
  response.json({ committees: rows });
});

adminRouter.get("/legislators", requireRoles(...adminRoles), async (_request, response) => {
  const rows = await getDb().select().from(legislators).orderBy(legislators.fullName).limit(500);
  response.json({ legislators: rows });
});

adminRouter.post("/committees", requireRoles(...adminRoles), async (request, response) => {
  const input = z.object({
    name: z.string().trim().min(3).max(180),
    chamber: z.string().trim().min(2).max(60),
    officialUrl: z.url().optional(),
  }).parse(request.body);
  const [committee] = await getDb().insert(committees).values({
    ...input,
    officialUrl: input.officialUrl || null,
    verification: "pending",
  }).returning();
  await writeAudit(request.user!.id, "committee.created", "committee", committee.id);
  response.status(201).json({ committee });
});

adminRouter.patch("/committees/:id/verify", requireRoles(...verifierRoles), async (request, response) => {
  const input = z.object({
    verification: z.enum(["verified", "rejected"]),
    notes: z.string().trim().min(5).max(3000),
  }).parse(request.body);
  const id = getPathParam(request, "id");
  const [existing] = await getDb().select().from(committees).where(eq(committees.id, id)).limit(1);
  if (!existing) throw new ApiError(404, "committee_not_found", "Committee not found.");
  if (input.verification === "verified" && !existing.officialUrl) {
    throw new ApiError(400, "official_source_required", "Add an official committee URL before verifying this record.");
  }
  const [updated] = await getDb().update(committees).set({ verification: input.verification }).where(eq(committees.id, id)).returning();
  await writeAudit(request.user!.id, "committee.verified", "committee", id, input);
  response.json({ committee: updated });
});

adminRouter.get("/legal-sources", requireRoles(...staffRoles), async (_request, response) => {
  const rows = await getDb().select({
    id: legalSources.id,
    title: legalSources.title,
    citation: legalSources.citation,
    sourceUrl: legalSources.sourceUrl,
    sourceType: legalSources.sourceType,
    publicationDate: legalSources.publicationDate,
    verification: legalSources.verification,
    verifiedAt: legalSources.verifiedAt,
    createdAt: legalSources.createdAt,
  }).from(legalSources).orderBy(desc(legalSources.createdAt)).limit(200);
  response.json({ sources: rows });
});

adminRouter.post("/legal-sources", requireRoles(...researcherRoles), async (request, response) => {
  const input = z.object({
    title: z.string().trim().min(4).max(240),
    citation: z.string().trim().min(4).max(240),
    sourceUrl: z.url(),
    sourceType: z.enum(legalSourceType.enumValues),
    publicationDate: z.iso.date().optional(),
    fullText: z.string().trim().min(100).max(500_000),
  }).parse(request.body);
  const result = await persistLegalSource(request.user!.id, input);
  response.status(201).json(result);
});

adminRouter.post("/legal-sources/import", requireRoles(...researcherRoles), async (request, response) => {
  const input = z.object({
    title: z.string().trim().min(4).max(240),
    citation: z.string().trim().min(4).max(240),
    sourceUrl: z.url(),
    sourceType: z.enum(legalSourceType.enumValues),
    publicationDate: z.iso.date().optional(),
  }).parse(request.body);
  const imported = await fetchOfficialSourceText(input.sourceUrl);
  const result = await persistLegalSource(request.user!.id, {
    ...input,
    sourceUrl: imported.finalUrl,
    fullText: imported.text,
  });
  response.status(201).json(result);
});

adminRouter.patch("/legal-sources/:id/verify", requireRoles(...verifierRoles), async (request, response) => {
  const input = z.object({
    verification: z.enum(["verified", "rejected"]),
    notes: z.string().trim().min(5).max(3000),
  }).parse(request.body);
  const id = getPathParam(request, "id");
  const [existing] = await getDb().select({ id: legalSources.id }).from(legalSources)
    .where(eq(legalSources.id, id)).limit(1);
  if (!existing) throw new ApiError(404, "legal_source_not_found", "Legal source not found.");
  const [{ value: chunkCount }] = await getDb().select({ value: count() }).from(legalSourceChunks)
    .where(eq(legalSourceChunks.sourceId, id));
  if (input.verification === "verified" && Number(chunkCount) === 0) {
    throw new ApiError(400, "legal_source_empty", "Add source text before verifying this document.");
  }
  const updated = await getDb().transaction(async (tx) => {
    const [source] = await tx.update(legalSources).set({
      verification: input.verification,
      verifiedBy: request.user!.id,
      verifiedAt: input.verification === "verified" ? new Date() : null,
      updatedAt: new Date(),
    }).where(eq(legalSources.id, id)).returning({
      id: legalSources.id,
      verification: legalSources.verification,
      verifiedAt: legalSources.verifiedAt,
    });
    await tx.insert(auditLogs).values({
      actorId: request.user!.id,
      action: "legal_source.verified",
      entityType: "legal_source",
      entityId: id,
      metadata: input,
    });
    return source;
  });
  response.json({ source: updated });
});

adminRouter.get("/verification-queue", requireRoles(...verifierRoles, "researcher"), async (_request, response) => {
  const db = getDb();
  const [actions, milestones, evidence, links, legislatorQueue, committeeQueue, legalSourceQueue] = await Promise.all([
    db.select({
      id: legislativeActions.id,
      title: legislativeActions.title,
      referenceNumber: legislativeActions.referenceNumber,
      actionType: legislativeActions.actionType,
      officialDocumentUrl: legislativeActions.officialDocumentUrl,
      hansardUrl: legislativeActions.hansardUrl,
      kenyaLawUrl: legislativeActions.kenyaLawUrl,
      verification: legislativeActions.verification,
      createdAt: legislativeActions.createdAt,
    }).from(legislativeActions).where(inArray(legislativeActions.verification, ["pending", "unverified"]))
      .orderBy(desc(legislativeActions.createdAt)).limit(100),
    db.select({
      id: legislativeMilestones.id,
      ideaId: legislativeMilestones.ideaId,
      ideaTitle: ideas.title,
      title: legislativeMilestones.title,
      description: legislativeMilestones.description,
      stage: legislativeMilestones.stage,
      sourceUrl: legislativeMilestones.sourceUrl,
      verification: legislativeMilestones.verification,
      createdAt: legislativeMilestones.createdAt,
    }).from(legislativeMilestones).innerJoin(ideas, eq(ideas.id, legislativeMilestones.ideaId))
      .where(inArray(legislativeMilestones.verification, ["pending", "unverified"]))
      .orderBy(desc(legislativeMilestones.createdAt)).limit(100),
    db.select({
      id: evidenceDocuments.id,
      title: evidenceDocuments.title,
      sourceUrl: evidenceDocuments.sourceUrl,
      ideaId: evidenceDocuments.ideaId,
      actionId: evidenceDocuments.actionId,
      verification: evidenceDocuments.verification,
      createdAt: evidenceDocuments.createdAt,
    }).from(evidenceDocuments).where(inArray(evidenceDocuments.verification, ["pending", "unverified"]))
      .orderBy(desc(evidenceDocuments.createdAt)).limit(100),
    db.select({
      id: ideaActionLinks.id,
      ideaId: ideaActionLinks.ideaId,
      ideaTitle: ideas.title,
      actionId: ideaActionLinks.actionId,
      actionTitle: legislativeActions.title,
      relationship: ideaActionLinks.relationship,
      evidenceSummary: ideaActionLinks.evidenceSummary,
      verification: ideaActionLinks.verification,
      createdAt: ideaActionLinks.createdAt,
    }).from(ideaActionLinks)
      .innerJoin(ideas, eq(ideas.id, ideaActionLinks.ideaId))
      .innerJoin(legislativeActions, eq(legislativeActions.id, ideaActionLinks.actionId))
      .where(inArray(ideaActionLinks.verification, ["pending", "unverified"]))
      .orderBy(desc(ideaActionLinks.createdAt)).limit(100),
    db.select({
      id: legislators.id,
      title: legislators.fullName,
      position: legislators.position,
      constituency: legislators.constituency,
      county: legislators.county,
      officialProfileUrl: legislators.officialProfileUrl,
      verification: legislators.verification,
      isPublished: legislators.isPublished,
      createdAt: legislators.createdAt,
    }).from(legislators).where(inArray(legislators.verification, ["pending", "unverified"]))
      .orderBy(desc(legislators.createdAt)).limit(100),
    db.select({
      id: committees.id,
      title: committees.name,
      chamber: committees.chamber,
      officialUrl: committees.officialUrl,
      verification: committees.verification,
    }).from(committees).where(inArray(committees.verification, ["pending", "unverified"]))
      .orderBy(committees.name).limit(100),
    db.select({
      id: legalSources.id,
      title: legalSources.title,
      citation: legalSources.citation,
      sourceUrl: legalSources.sourceUrl,
      sourceType: legalSources.sourceType,
      verification: legalSources.verification,
      createdAt: legalSources.createdAt,
    }).from(legalSources).where(inArray(legalSources.verification, ["pending", "unverified"]))
      .orderBy(desc(legalSources.createdAt)).limit(100),
  ]);
  response.json({ actions, milestones, evidence, links, legislators: legislatorQueue, committees: committeeQueue, legalSources: legalSourceQueue });
});

adminRouter.post("/announcements", requireRoles(...adminRoles), async (request, response) => {
  const input = z.object({
    title: z.string().trim().min(4).max(180),
    body: z.string().trim().min(10).max(3000),
    publish: z.boolean().default(false),
  }).parse(request.body);
  const [announcement] = await getDb().insert(announcements).values({
    title: input.title,
    body: input.body,
    authorId: request.user!.id,
    publishedAt: input.publish ? new Date() : null,
  }).returning();
  await writeAudit(request.user!.id, "announcement.created", "announcement", announcement.id);
  response.status(201).json({ announcement });
});

adminRouter.get("/contact", requireRoles(...adminRoles), async (_request, response) => {
  const messages = await getDb().select().from(contactMessages).orderBy(desc(contactMessages.createdAt)).limit(200);
  response.json({ messages });
});

adminRouter.patch("/contact/:id", requireRoles(...adminRoles), async (request, response) => {
  const input = z.object({ status: z.enum(["in_review", "resolved"]) }).parse(request.body);
  const [message] = await getDb().update(contactMessages).set({ status: input.status })
    .where(eq(contactMessages.id, getPathParam(request, "id"))).returning({ id: contactMessages.id, status: contactMessages.status });
  if (!message) throw new ApiError(404, "message_not_found", "Contact message not found.");
  await writeAudit(request.user!.id, "contact_message.updated", "contact_message", message.id, input);
  response.json({ message });
});
