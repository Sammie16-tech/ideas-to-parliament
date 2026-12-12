import { Router } from "express";
import { and, count, desc, eq, gte, ilike, isNotNull, isNull, lt, notInArray, or, sql, type SQLWrapper } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db/index.js";
import {
  announcements,
  comments,
  contactMessages,
  ideaActionLinks,
  ideaCategory,
  ideas,
  ideaSupporters,
  legalSources,
  legislativeActions,
  legislativeMilestones,
  legislators,
} from "../db/schema.js";
import { ApiError, getPathParam } from "../security.js";

export const publicRouter = Router();

publicRouter.get("/representatives", async (request, response) => {
  const filters = z.object({
    county: z.string().trim().min(2).max(80),
    constituency: z.string().trim().max(100).optional(),
    ward: z.string().trim().max(100).optional(),
  }).parse(request.query);
  const rows = await getDb().select({
    id: legislators.id,
    fullName: legislators.fullName,
    position: legislators.position,
    chamber: legislators.chamber,
    county: legislators.county,
    constituency: legislators.constituency,
    ward: legislators.ward,
    officeLocation: legislators.officeLocation,
    party: legislators.party,
    photoUrl: legislators.photoUrl,
    officialProfileUrl: legislators.officialProfileUrl,
    contactUrl: legislators.contactUrl,
  }).from(legislators).where(and(
    eq(legislators.isPublished, true),
    eq(legislators.verification, "verified"),
    ilike(legislators.county, filters.county),
    or(
      eq(legislators.chamber, "Senate"),
      and(
        eq(legislators.chamber, "National Assembly"),
        filters.constituency
          ? or(ilike(legislators.constituency, filters.constituency), isNull(legislators.constituency))
          : isNull(legislators.constituency),
      ),
      filters.ward
        ? and(eq(legislators.chamber, "County Assembly"), ilike(legislators.ward, filters.ward))
        : undefined,
    ),
  )).orderBy(legislators.chamber, legislators.fullName).limit(10);
  response.json({ representatives: rows });
});

publicRouter.get("/legislators", async (request, response) => {
  const filters = z.object({
    q: z.string().trim().max(120).optional(),
    county: z.string().trim().max(80).optional(),
    constituency: z.string().trim().max(100).optional(),
    ward: z.string().trim().max(100).optional(),
    chamber: z.string().trim().max(80).optional(),
  }).parse(request.query);
  const rows = await getDb().select({
    id: legislators.id,
    fullName: legislators.fullName,
    position: legislators.position,
    chamber: legislators.chamber,
    county: legislators.county,
    constituency: legislators.constituency,
    ward: legislators.ward,
    officeLocation: legislators.officeLocation,
    party: legislators.party,
    photoUrl: legislators.photoUrl,
    officialProfileUrl: legislators.officialProfileUrl,
    contactUrl: legislators.contactUrl,
  }).from(legislators).where(and(
    eq(legislators.isPublished, true),
    eq(legislators.verification, "verified"),
    filters.county ? ilike(legislators.county, filters.county) : undefined,
    filters.constituency ? ilike(legislators.constituency, filters.constituency) : undefined,
    filters.ward ? ilike(legislators.ward, filters.ward) : undefined,
    filters.chamber ? eq(legislators.chamber, filters.chamber) : undefined,
    filters.q ? or(
      ilike(legislators.fullName, `%${filters.q}%`),
      ilike(legislators.constituency, `%${filters.q}%`),
      ilike(legislators.county, `%${filters.q}%`),
      ilike(legislators.ward, `%${filters.q}%`),
      ilike(legislators.party, `%${filters.q}%`),
    ) : undefined,
  )).orderBy(legislators.fullName).limit(100);
  response.json({ legislators: rows });
});

publicRouter.get("/legislators/:id", async (request, response) => {
  const [legislator] = await getDb().select().from(legislators).where(and(
    eq(legislators.id, getPathParam(request, "id")),
    eq(legislators.isPublished, true),
    eq(legislators.verification, "verified"),
  )).limit(1);
  if (!legislator) throw new ApiError(404, "legislator_not_found", "Verified public profile not found.");
  const actions = await getDb().select({
    id: legislativeActions.id,
    actionType: legislativeActions.actionType,
    title: legislativeActions.title,
    referenceNumber: legislativeActions.referenceNumber,
    status: legislativeActions.status,
    introducedAt: legislativeActions.introducedAt,
    officialDocumentUrl: legislativeActions.officialDocumentUrl,
    verification: legislativeActions.verification,
  }).from(legislativeActions).where(and(
    eq(legislativeActions.sponsorId, legislator.id),
    eq(legislativeActions.verification, "verified"),
  )).orderBy(desc(legislativeActions.introducedAt)).limit(100);
  const ideasLinked = await getDb().select({
    id: ideas.id,
    slug: ideas.slug,
    trackingCode: ideas.trackingCode,
    title: ideas.title,
    relationship: ideaActionLinks.relationship,
    evidenceSummary: ideaActionLinks.evidenceSummary,
  }).from(ideaActionLinks)
    .innerJoin(ideas, eq(ideas.id, ideaActionLinks.ideaId))
    .innerJoin(legislativeActions, eq(legislativeActions.id, ideaActionLinks.actionId))
    .where(and(
      eq(legislativeActions.sponsorId, legislator.id),
      eq(legislativeActions.verification, "verified"),
      eq(ideaActionLinks.verification, "verified"),
      isNotNull(ideas.publishedAt),
    )).limit(100);
  response.json({ legislator, actions, ideas: ideasLinked });
});

publicRouter.get("/actions", async (request, response) => {
  const filters = z.object({
    type: z.enum(["parliamentary_question", "petition", "committee_recommendation", "motion", "bill", "act", "public_participation", "other"]).optional(),
    q: z.string().trim().max(120).optional(),
  }).parse(request.query);
  const rows = await getDb().select({
    id: legislativeActions.id,
    actionType: legislativeActions.actionType,
    title: legislativeActions.title,
    referenceNumber: legislativeActions.referenceNumber,
    chamber: legislativeActions.chamber,
    status: legislativeActions.status,
    introducedAt: legislativeActions.introducedAt,
    officialDocumentUrl: legislativeActions.officialDocumentUrl,
    hansardUrl: legislativeActions.hansardUrl,
    kenyaLawUrl: legislativeActions.kenyaLawUrl,
    sponsorName: legislators.fullName,
  }).from(legislativeActions)
    .leftJoin(legislators, eq(legislators.id, legislativeActions.sponsorId))
    .where(and(
      eq(legislativeActions.verification, "verified"),
      filters.type ? eq(legislativeActions.actionType, filters.type) : undefined,
      filters.q ? or(
        ilike(legislativeActions.title, `%${filters.q}%`),
        ilike(legislativeActions.referenceNumber, `%${filters.q}%`),
      ) : undefined,
    )).orderBy(desc(legislativeActions.introducedAt)).limit(100);
  response.json({ actions: rows });
});

publicRouter.get("/reports/summary", async (request, response) => {
  const { period } = z.object({
    period: z.enum(["all_time", "current_quarter", "last_quarter"]).default("all_time"),
  }).parse(request.query);
  const db = getDb();
  const visible = and(
    isNotNull(ideas.publishedAt),
    notInArray(ideas.status, ["submitted", "under_review", "rejected", "withdrawn"]),
  );
  const now = new Date();
  const quarter = Math.floor(now.getUTCMonth() / 3);
  const thisQuarterStart = new Date(Date.UTC(now.getUTCFullYear(), quarter * 3, 1));
  const start = period === "current_quarter"
    ? thisQuarterStart
    : period === "last_quarter"
      ? new Date(Date.UTC(thisQuarterStart.getUTCFullYear(), thisQuarterStart.getUTCMonth() - 3, 1))
      : null;
  const end = period === "current_quarter"
    ? new Date(Date.UTC(thisQuarterStart.getUTCFullYear(), thisQuarterStart.getUTCMonth() + 3, 1))
    : period === "last_quarter"
      ? thisQuarterStart
      : null;
  const inPeriod = (column: SQLWrapper) => start && end
    ? and(gte(column, start), lt(column, end))
    : undefined;
  const periodVisible = and(visible, inPeriod(ideas.publishedAt!));
  const reportPeriod = period === "all_time"
    ? "All recorded data"
    : `${period === "current_quarter" ? "Current" : "Previous"} quarter · Q${Math.floor((start!.getUTCMonth()) / 3) + 1} ${start!.getUTCFullYear()}`;
  const [
    [totalIdeas],
    [support],
    [linkedActions],
    [enacted],
    [ideasSubmitted],
    [verifiedMilestones],
    [unresolvedIdeas],
    supporterIdeaIds,
    commentIdeaIds,
    linkedIdeaIds,
    milestoneIdeaIds,
    categoryRows,
    statusRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(ideas).where(periodVisible),
    db.select({ value: count() }).from(ideaSupporters)
      .innerJoin(ideas, eq(ideas.id, ideaSupporters.ideaId))
      .where(and(visible, inPeriod(ideaSupporters.createdAt))),
    db.select({ value: count() }).from(ideaActionLinks)
      .innerJoin(ideas, eq(ideas.id, ideaActionLinks.ideaId))
      .innerJoin(legislativeActions, eq(legislativeActions.id, ideaActionLinks.actionId))
      .where(and(
        visible,
        eq(ideaActionLinks.verification, "verified"),
        eq(legislativeActions.verification, "verified"),
        inPeriod(ideaActionLinks.verifiedAt!),
      )),
    db.select({ value: count() }).from(ideas).where(and(visible, eq(ideas.status, "enacted"), inPeriod(ideas.updatedAt))),
    db.select({ value: count() }).from(ideas).where(inPeriod(ideas.createdAt)),
    db.select({ value: count() }).from(legislativeMilestones)
      .innerJoin(ideas, eq(ideas.id, legislativeMilestones.ideaId))
      .where(and(visible, eq(legislativeMilestones.verification, "verified"), inPeriod(legislativeMilestones.verifiedAt!))),
    db.select({ value: count() }).from(ideas).where(and(
      visible,
      notInArray(ideas.status, ["enacted", "rejected", "withdrawn", "no_further_action"]),
    )),
    db.selectDistinct({ ideaId: ideaSupporters.ideaId }).from(ideaSupporters)
      .innerJoin(ideas, eq(ideas.id, ideaSupporters.ideaId))
      .where(and(visible, inPeriod(ideaSupporters.createdAt))),
    db.selectDistinct({ ideaId: comments.ideaId }).from(comments)
      .innerJoin(ideas, eq(ideas.id, comments.ideaId))
      .where(and(visible, eq(comments.status, "visible"), inPeriod(comments.createdAt))),
    db.selectDistinct({ ideaId: ideaActionLinks.ideaId }).from(ideaActionLinks)
      .innerJoin(ideas, eq(ideas.id, ideaActionLinks.ideaId))
      .innerJoin(legislativeActions, eq(legislativeActions.id, ideaActionLinks.actionId))
      .where(and(
        visible,
        eq(ideaActionLinks.verification, "verified"),
        eq(legislativeActions.verification, "verified"),
        inPeriod(ideaActionLinks.verifiedAt!),
      )),
    db.selectDistinct({ ideaId: legislativeMilestones.ideaId }).from(legislativeMilestones)
      .innerJoin(ideas, eq(ideas.id, legislativeMilestones.ideaId))
      .where(and(
        visible,
        eq(legislativeMilestones.verification, "verified"),
        inPeriod(legislativeMilestones.verifiedAt!),
      )),
    db.select({ category: ideas.category, total: count() }).from(ideas).where(periodVisible).groupBy(ideas.category),
    db.select({ status: ideas.status, total: count() }).from(ideas).where(periodVisible).groupBy(ideas.status),
  ]);
  const ideasWithAttention = new Set([
    ...supporterIdeaIds.map(({ ideaId }) => ideaId),
    ...commentIdeaIds.map(({ ideaId }) => ideaId),
    ...linkedIdeaIds.map(({ ideaId }) => ideaId),
    ...milestoneIdeaIds.map(({ ideaId }) => ideaId),
  ]);
  response.json({
    generatedAt: new Date().toISOString(),
    period,
    periodStart: start?.toISOString().slice(0, 10) ?? null,
    periodEnd: end?.toISOString().slice(0, 10) ?? null,
    ideasSubmitted: Number(ideasSubmitted.value),
    ideas: Number(totalIdeas.value),
    supporters: Number(support.value),
    ideasWithAttention: ideasWithAttention.size,
    verifiedLegislativeConnections: Number(linkedActions.value),
    verifiedMilestones: Number(verifiedMilestones.value),
    enactedIdeas: Number(enacted.value),
    unresolvedIdeas: Number(unresolvedIdeas.value),
    byCategory: categoryRows.map((row) => ({ category: row.category, count: Number(row.total) })),
    byStatus: statusRows.map((row) => ({ status: row.status, count: Number(row.total) })),
    reportingPeriod: reportPeriod,
  });
});

publicRouter.get("/reports/county-participation", async (_request, response) => {
  const rows = await getDb().select({
    county: ideas.county,
    count: count(),
  }).from(ideas).where(and(
    isNotNull(ideas.publishedAt),
    notInArray(ideas.status, ["submitted", "under_review", "rejected", "withdrawn"]),
  )).groupBy(ideas.county).having(sql`count(*) >= 5`).orderBy(desc(count())).limit(47);
  response.json({ counties: rows.map((row) => ({ county: row.county, count: Number(row.count) })) });
});

publicRouter.get("/announcements", async (_request, response) => {
  const rows = await getDb().select({
    id: announcements.id,
    title: announcements.title,
    body: announcements.body,
    publishedAt: announcements.publishedAt,
  }).from(announcements).where(isNotNull(announcements.publishedAt))
    .orderBy(desc(announcements.publishedAt)).limit(20);
  response.json({ announcements: rows });
});

publicRouter.get("/law-sources", async (_request, response) => {
  const rows = await getDb().select({
    id: legalSources.id,
    title: legalSources.title,
    citation: legalSources.citation,
    sourceUrl: legalSources.sourceUrl,
    sourceType: legalSources.sourceType,
    publicationDate: legalSources.publicationDate,
    verifiedAt: legalSources.verifiedAt,
  }).from(legalSources).where(eq(legalSources.verification, "verified"))
    .orderBy(desc(legalSources.verifiedAt)).limit(200);
  response.json({ sources: rows });
});

publicRouter.post("/contact", async (request, response) => {
  const input = z.object({
    name: z.string().trim().min(2).max(160),
    email: z.string().trim().email().max(320),
    enquiryType: z.enum(["general", "media", "partnership", "technical"]),
    message: z.string().trim().min(10).max(5000),
  }).parse(request.body);
  await getDb().insert(contactMessages).values(input);
  response.status(201).json({ message: "Your message has been received." });
});

publicRouter.get("/categories", (_request, response) => {
  response.json({ categories: ideaCategory.enumValues });
});
