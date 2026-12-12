import { randomBytes } from "node:crypto";
import { Router } from "express";
import { and, count, desc, eq, ilike, isNotNull, notInArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db/index.js";
import {
  comments,
  contentReports,
  evidenceDocuments,
  ideaBookmarks,
  ideaActionLinks,
  ideaCategory,
  ideaDrafts,
  ideaStatus,
  ideas,
  ideaSupporters,
  legislativeActions,
  legislativeMilestones,
  legislators,
  users,
} from "../db/schema.js";
import { ApiError, getPathParam, requireAuth, requireVerified } from "../security.js";

export const ideasRouter = Router();

const publishedFilter = and(
  isNotNull(ideas.publishedAt),
  notInArray(ideas.status, ["submitted", "under_review", "rejected", "withdrawn"]),
);

function makeSlug(title: string, suffix: string) {
  const stem = title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 130) || "idea";
  return `${stem}-${suffix}`;
}

function createTrackingCode() {
  const year = new Date().getFullYear();
  return `ITP-${year}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

const ideaInput = z.object({
  title: z.string().trim().min(8).max(160),
  problem: z.string().trim().min(20).max(5000),
  solution: z.string().trim().min(20).max(5000),
  whyItMatters: z.string().trim().min(10).max(3000),
  expectedImpact: z.string().trim().min(10).max(3000),
  department: z.string().trim().max(160).optional(),
  institution: z.enum(["National Assembly", "Senate", "County Government", "Other"]).optional(),
  county: z.string().trim().min(2).max(80),
  category: z.enum(ideaCategory.enumValues),
});

export const ideaDraftInputSchema = z.object({
  title: z.string().trim().max(160).optional(),
  problem: z.string().trim().max(5000).optional(),
  solution: z.string().trim().max(5000).optional(),
  whyItMatters: z.string().trim().max(3000).optional(),
  expectedImpact: z.string().trim().max(3000).optional(),
  department: z.string().trim().max(160).optional(),
  institution: z.string().trim().max(80).optional(),
  county: z.string().trim().max(80).optional(),
  category: z.string().trim().max(80).optional(),
}).strict().refine((content) => Object.values(content).some((value) => Boolean(value?.trim())), "Add some information before saving a draft.");

const listQuery = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.enum(ideaCategory.enumValues).optional(),
  county: z.string().trim().max(80).optional(),
  status: z.enum(ideaStatus.enumValues).optional(),
  sort: z.enum(["newest", "support", "updated"]).default("newest"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

async function createIdeaSubmission(input: z.infer<typeof ideaInput>, authorId: string, draftId?: string) {
  const db = getDb();
  const tokens = input.title.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 4).slice(0, 3);
  const duplicateSuggestions = tokens.length
    ? await db.select({ id: ideas.id, slug: ideas.slug, title: ideas.title, trackingCode: ideas.trackingCode })
      .from(ideas).where(and(
        publishedFilter,
        or(...tokens.map((token) => ilike(ideas.title, `%${token}%`))),
      )).limit(5)
    : [];
  const idSuffix = randomBytes(3).toString("hex");
  const idea = await db.transaction(async (tx) => {
    if (draftId) {
      const [draft] = await tx.select({ id: ideaDrafts.id }).from(ideaDrafts)
        .where(and(eq(ideaDrafts.id, draftId), eq(ideaDrafts.authorId, authorId)))
        .for("update").limit(1);
      if (!draft) throw new ApiError(404, "draft_not_found", "This draft is not available.");
    }
    const [created] = await tx.insert(ideas).values({
      trackingCode: createTrackingCode(),
      slug: makeSlug(input.title, idSuffix),
      authorId,
      title: input.title,
      problem: input.problem,
      solution: input.solution,
      whyItMatters: input.whyItMatters,
      expectedImpact: input.expectedImpact,
      department: input.department || null,
      institution: input.institution || null,
      county: input.county,
      category: input.category,
      status: "submitted",
      verification: "unverified",
    }).returning();
    if (draftId) await tx.delete(ideaDrafts).where(eq(ideaDrafts.id, draftId));
    return created;
  });
  return {
    idea,
    message: "Your idea is queued for moderation and is not public yet.",
    duplicateSuggestions,
  };
}

ideasRouter.get("/", async (request, response) => {
  const filters = listQuery.parse(request.query);
  const where = [
    publishedFilter,
    filters.category ? eq(ideas.category, filters.category) : undefined,
    filters.county ? ilike(ideas.county, filters.county) : undefined,
    filters.status ? eq(ideas.status, filters.status) : undefined,
    filters.q ? or(
      ilike(ideas.title, `%${filters.q}%`),
      ilike(ideas.problem, `%${filters.q}%`),
      ilike(ideas.solution, `%${filters.q}%`),
      ilike(ideas.county, `%${filters.q}%`),
      ilike(ideas.trackingCode, `%${filters.q}%`),
    ) : undefined,
  ].filter(Boolean);
  const db = getDb();
  const supporters = count(ideaSupporters.userId).mapWith(Number);
  const rows = await db.select({
    id: ideas.id,
    trackingCode: ideas.trackingCode,
    slug: ideas.slug,
    title: ideas.title,
    problem: ideas.problem,
    solution: ideas.solution,
    county: ideas.county,
    category: ideas.category,
    status: ideas.status,
    createdAt: ideas.createdAt,
    publishedAt: ideas.publishedAt,
    supportCount: supporters,
  })
    .from(ideas)
    .leftJoin(ideaSupporters, eq(ideaSupporters.ideaId, ideas.id))
    .where(and(...where))
    .groupBy(ideas.id)
    .orderBy(
      filters.sort === "support" ? desc(supporters)
        : filters.sort === "updated" ? desc(ideas.updatedAt)
          : desc(ideas.publishedAt),
    )
    .limit(filters.limit)
    .offset((filters.page - 1) * filters.limit);
  response.json({ ideas: rows, page: filters.page, limit: filters.limit });
});

async function findIdea(key: string) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key);
  const [idea] = await getDb().select().from(ideas)
    .where(isUuid
      ? or(eq(ideas.id, key), eq(ideas.slug, key), eq(ideas.trackingCode, key))
      : or(eq(ideas.slug, key), eq(ideas.trackingCode, key)))
    .limit(1);
  return idea;
}

ideasRouter.get("/tracking/:code", async (request, response) => {
  const idea = await findIdea(getPathParam(request, "code"));
  if (!idea) throw new ApiError(404, "idea_not_found", "No idea matches that tracking number.");
  if (!idea.publishedAt) {
    const userId = request.session?.userId;
    const [viewer] = userId
      ? await getDb().select({ id: users.id, role: users.role, status: users.status }).from(users).where(eq(users.id, userId)).limit(1)
      : [];
    const staffRoles = ["super_admin", "platform_admin", "moderator", "researcher", "verification_officer"];
    const activeOwner = idea.authorId === userId && viewer?.status === "active";
    const activeStaff = viewer?.status === "active" && staffRoles.includes(viewer.role);
    if (!activeOwner && !activeStaff) {
      throw new ApiError(404, "idea_not_found", "No public idea matches that tracking number.");
    }
  }
  const [support] = await getDb().select({ total: count() }).from(ideaSupporters).where(eq(ideaSupporters.ideaId, idea.id));
  const actions = await getDb().select({
    action: legislativeActions,
    relationship: ideaActionLinks.relationship,
    evidenceSummary: ideaActionLinks.evidenceSummary,
  })
    .from(ideaActionLinks)
    .innerJoin(legislativeActions, eq(legislativeActions.id, ideaActionLinks.actionId))
    .where(and(
      eq(ideaActionLinks.ideaId, idea.id),
      eq(ideaActionLinks.verification, "verified"),
      eq(legislativeActions.verification, "verified"),
    ));
  const evidence = await getDb().select({
    id: evidenceDocuments.id,
    title: evidenceDocuments.title,
    sourceUrl: evidenceDocuments.sourceUrl,
    publicationDate: evidenceDocuments.publicationDate,
    verifiedAt: evidenceDocuments.verifiedAt,
  }).from(evidenceDocuments).where(and(
    eq(evidenceDocuments.ideaId, idea.id),
    eq(evidenceDocuments.verification, "verified"),
  ));
  const milestones = await getDb().select({
    id: legislativeMilestones.id,
    stage: legislativeMilestones.stage,
    title: legislativeMilestones.title,
    description: legislativeMilestones.description,
    occurredAt: legislativeMilestones.occurredAt,
    sourceUrl: legislativeMilestones.sourceUrl,
    verification: legislativeMilestones.verification,
    verifiedAt: legislativeMilestones.verifiedAt,
  }).from(legislativeMilestones).where(eq(legislativeMilestones.ideaId, idea.id))
    .orderBy(legislativeMilestones.occurredAt, legislativeMilestones.createdAt);
  response.json({
    idea,
    supportCount: Number(support.total),
    legislativeConnections: actions,
    evidence,
    milestones,
  });
});

ideasRouter.get("/drafts", requireAuth, async (request, response) => {
  const drafts = await getDb().select({
    id: ideaDrafts.id,
    content: ideaDrafts.content,
    createdAt: ideaDrafts.createdAt,
    updatedAt: ideaDrafts.updatedAt,
  }).from(ideaDrafts).where(eq(ideaDrafts.authorId, request.user!.id))
    .orderBy(desc(ideaDrafts.updatedAt)).limit(50);
  response.json({ drafts });
});

ideasRouter.post("/drafts", requireAuth, async (request, response) => {
  const parsed = ideaDraftInputSchema.parse(request.body);
  const content: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (value !== undefined) content[key] = value;
  }
  const [draft] = await getDb().insert(ideaDrafts).values({
    authorId: request.user!.id,
    content,
  }).returning({ id: ideaDrafts.id, content: ideaDrafts.content, updatedAt: ideaDrafts.updatedAt });
  response.status(201).json({ draft });
});

ideasRouter.patch("/drafts/:id", requireAuth, async (request, response) => {
  const id = z.string().uuid().parse(getPathParam(request, "id"));
  const parsed = ideaDraftInputSchema.parse(request.body);
  const content: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (value !== undefined) content[key] = value;
  }
  const [draft] = await getDb().update(ideaDrafts).set({ content, updatedAt: new Date() })
    .where(and(eq(ideaDrafts.id, id), eq(ideaDrafts.authorId, request.user!.id)))
    .returning({ id: ideaDrafts.id, content: ideaDrafts.content, updatedAt: ideaDrafts.updatedAt });
  if (!draft) throw new ApiError(404, "draft_not_found", "This draft is not available.");
  response.json({ draft });
});

ideasRouter.delete("/drafts/:id", requireAuth, async (request, response) => {
  const id = z.string().uuid().parse(getPathParam(request, "id"));
  const [deleted] = await getDb().delete(ideaDrafts).where(and(
    eq(ideaDrafts.id, id),
    eq(ideaDrafts.authorId, request.user!.id),
  )).returning({ id: ideaDrafts.id });
  if (!deleted) throw new ApiError(404, "draft_not_found", "This draft is not available.");
  response.status(204).end();
});

ideasRouter.post("/drafts/:id/submit", requireAuth, async (request, response) => {
  requireVerified(request);
  const id = z.string().uuid().parse(getPathParam(request, "id"));
  const input = ideaInput.parse(request.body);
  const result = await createIdeaSubmission(input, request.user!.id, id);
  response.status(201).json(result);
});

ideasRouter.get("/saved", requireAuth, async (request, response) => {
  const rows = await getDb().select({
    id: ideas.id,
    trackingCode: ideas.trackingCode,
    slug: ideas.slug,
    title: ideas.title,
    problem: ideas.problem,
    solution: ideas.solution,
    county: ideas.county,
    category: ideas.category,
    status: ideas.status,
    createdAt: ideas.createdAt,
    publishedAt: ideas.publishedAt,
    supportCount: count(ideaSupporters.userId).mapWith(Number),
    savedAt: ideaBookmarks.createdAt,
  }).from(ideaBookmarks)
    .innerJoin(ideas, eq(ideas.id, ideaBookmarks.ideaId))
    .leftJoin(ideaSupporters, eq(ideaSupporters.ideaId, ideas.id))
    .where(and(eq(ideaBookmarks.userId, request.user!.id), publishedFilter))
    .groupBy(ideas.id, ideaBookmarks.createdAt)
    .orderBy(desc(ideaBookmarks.createdAt))
    .limit(100);
  response.json({ ideas: rows });
});

ideasRouter.get("/:slug", async (request, response) => {
  const idea = await findIdea(getPathParam(request, "slug"));
  if (!idea || !idea.publishedAt) {
    throw new ApiError(404, "idea_not_found", "This idea is not available in the public directory.");
  }
  const [support] = await getDb().select({ total: count() }).from(ideaSupporters).where(eq(ideaSupporters.ideaId, idea.id));
  const linkedActions = await getDb().select({
    actionId: legislativeActions.id,
    actionType: legislativeActions.actionType,
    title: legislativeActions.title,
    referenceNumber: legislativeActions.referenceNumber,
    status: legislativeActions.status,
    introducedAt: legislativeActions.introducedAt,
    officialDocumentUrl: legislativeActions.officialDocumentUrl,
    hansardUrl: legislativeActions.hansardUrl,
    kenyaLawUrl: legislativeActions.kenyaLawUrl,
    sponsorName: legislators.fullName,
    relationship: ideaActionLinks.relationship,
    evidenceSummary: ideaActionLinks.evidenceSummary,
  }).from(ideaActionLinks)
    .innerJoin(legislativeActions, eq(legislativeActions.id, ideaActionLinks.actionId))
    .leftJoin(legislators, eq(legislators.id, legislativeActions.sponsorId))
    .where(and(
      eq(ideaActionLinks.ideaId, idea.id),
      eq(ideaActionLinks.verification, "verified"),
      eq(legislativeActions.verification, "verified"),
    ));
  const milestones = await getDb().select({
    id: legislativeMilestones.id,
    stage: legislativeMilestones.stage,
    title: legislativeMilestones.title,
    description: legislativeMilestones.description,
    occurredAt: legislativeMilestones.occurredAt,
    sourceUrl: legislativeMilestones.sourceUrl,
    verification: legislativeMilestones.verification,
    verifiedAt: legislativeMilestones.verifiedAt,
  }).from(legislativeMilestones).where(eq(legislativeMilestones.ideaId, idea.id))
    .orderBy(legislativeMilestones.occurredAt, legislativeMilestones.createdAt);
  const userId = request.session?.userId;
  const [bookmark] = userId
    ? await getDb().select({ userId: ideaBookmarks.userId }).from(ideaBookmarks)
      .where(and(eq(ideaBookmarks.ideaId, idea.id), eq(ideaBookmarks.userId, userId))).limit(1)
    : [];
  response.json({ idea, supportCount: Number(support.total), legislativeConnections: linkedActions, milestones, saved: Boolean(bookmark) });
});

ideasRouter.post("/:id/save", requireAuth, async (request, response) => {
  const idea = await findIdea(getPathParam(request, "id"));
  if (!idea || !idea.publishedAt) throw new ApiError(404, "idea_not_found", "Only published ideas can be saved.");
  await getDb().insert(ideaBookmarks).values({
    ideaId: idea.id,
    userId: request.user!.id,
  }).onConflictDoNothing();
  response.json({ saved: true });
});

ideasRouter.delete("/:id/save", requireAuth, async (request, response) => {
  const idea = await findIdea(getPathParam(request, "id"));
  if (!idea || !idea.publishedAt) throw new ApiError(404, "idea_not_found", "Idea not found.");
  await getDb().delete(ideaBookmarks).where(and(
    eq(ideaBookmarks.ideaId, idea.id),
    eq(ideaBookmarks.userId, request.user!.id),
  ));
  response.json({ saved: false });
});

ideasRouter.post("/", requireAuth, async (request, response) => {
  requireVerified(request);
  const input = ideaInput.parse(request.body);
  response.status(201).json(await createIdeaSubmission(input, request.user!.id));
});

ideasRouter.post("/:id/support", requireAuth, async (request, response) => {
  requireVerified(request);
  const idea = await findIdea(getPathParam(request, "id"));
  if (!idea || !idea.publishedAt) throw new ApiError(404, "idea_not_found", "This idea is not open for support.");
  const inserted = await getDb().insert(ideaSupporters).values({
    ideaId: idea.id,
    userId: request.user!.id,
  }).onConflictDoNothing().returning({ userId: ideaSupporters.userId });
  if (!inserted.length) throw new ApiError(409, "already_supported", "You have already supported this idea.");
  const [total] = await getDb().select({ total: count() }).from(ideaSupporters).where(eq(ideaSupporters.ideaId, idea.id));
  response.status(201).json({ supportCount: Number(total.total) });
});

ideasRouter.delete("/:id/support", requireAuth, async (request, response) => {
  requireVerified(request);
  const idea = await findIdea(getPathParam(request, "id"));
  if (!idea) throw new ApiError(404, "idea_not_found", "Idea not found.");
  await getDb().delete(ideaSupporters).where(and(
    eq(ideaSupporters.ideaId, idea.id),
    eq(ideaSupporters.userId, request.user!.id),
  ));
  const [total] = await getDb().select({ total: count() }).from(ideaSupporters).where(eq(ideaSupporters.ideaId, idea.id));
  response.json({ supportCount: Number(total.total) });
});

ideasRouter.get("/:id/comments", async (request, response) => {
  const idea = await findIdea(getPathParam(request, "id"));
  if (!idea || !idea.publishedAt) throw new ApiError(404, "idea_not_found", "Idea not found.");
  const rows = await getDb().select({
    id: comments.id,
    parentId: comments.parentId,
    body: comments.body,
    createdAt: comments.createdAt,
    authorName: sql<string>`coalesce(${users.publicName}, ${users.fullName})`,
  }).from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .where(and(eq(comments.ideaId, idea.id), eq(comments.status, "visible")))
    .orderBy(comments.createdAt);
  response.json({ comments: rows });
});

ideasRouter.post("/:id/comments", requireAuth, async (request, response) => {
  requireVerified(request);
  const input = z.object({
    body: z.string().trim().min(3).max(5000),
    parentId: z.string().uuid().optional(),
  }).parse(request.body);
  const idea = await findIdea(getPathParam(request, "id"));
  if (!idea || !idea.publishedAt) throw new ApiError(404, "idea_not_found", "Idea not found.");
  if (input.parentId) {
    const [parent] = await getDb().select({ id: comments.id }).from(comments)
      .where(and(eq(comments.id, input.parentId), eq(comments.ideaId, idea.id), eq(comments.status, "visible"))).limit(1);
    if (!parent) throw new ApiError(400, "reply_parent_invalid", "The comment being replied to is unavailable.");
  }
  const [comment] = await getDb().insert(comments).values({
    ideaId: idea.id,
    authorId: request.user!.id,
    body: input.body,
    parentId: input.parentId ?? null,
  }).returning({ id: comments.id, createdAt: comments.createdAt });
  response.status(201).json({ comment });
});

ideasRouter.post("/reports", requireAuth, async (request, response) => {
  requireVerified(request);
  const input = z.object({
    targetType: z.enum(["idea", "comment"]),
    targetId: z.string().uuid(),
    reason: z.enum(["spam", "abuse", "misinformation", "privacy", "other"]),
    details: z.string().trim().max(2000).optional(),
  }).parse(request.body);
  const exists = input.targetType === "idea"
    ? (await getDb().select({ id: ideas.id }).from(ideas).where(eq(ideas.id, input.targetId)).limit(1)).length > 0
    : (await getDb().select({ id: comments.id }).from(comments).where(eq(comments.id, input.targetId)).limit(1)).length > 0;
  if (!exists) throw new ApiError(404, "content_not_found", "Reported content was not found.");
  await getDb().insert(contentReports).values({
    reporterId: request.user!.id,
    targetType: input.targetType,
    targetId: input.targetId,
    reason: input.reason,
    details: input.details || null,
  });
  response.status(201).json({ message: "Thank you. Your report has been sent to the moderation queue." });
});
