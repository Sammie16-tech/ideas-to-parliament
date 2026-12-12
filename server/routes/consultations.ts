import { Router } from "express";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db/index.js";
import {
  auditLogs,
  consultationSubscriptions,
  consultations,
  notifications,
  notificationPreferences,
} from "../db/schema.js";
import { ApiError, getPathParam, requireAuth, requireRoles, requireVerified } from "../security.js";

export const consultationsRouter = Router();
export const adminConsultationsRouter = Router();

function getConsultationId(request: Parameters<typeof getPathParam>[0]) {
  return z.string().uuid().parse(getPathParam(request, "id"));
}

const publicConsultationFilter = and(
  eq(consultations.status, "published"),
  eq(consultations.verification, "verified"),
);

const isHttpsUrl = (value: string) => new URL(value).protocol === "https:";
export const consultationInputSchema = z.object({
  title: z.string().trim().min(5).max(180),
  summary: z.string().trim().min(10).max(500),
  description: z.string().trim().min(20).max(10_000),
  organizer: z.string().trim().min(2).max(180),
  county: z.string().trim().max(80).optional(),
  location: z.string().trim().max(240).optional(),
  onlineUrl: z.union([z.string().trim().url().max(2000).refine(isHttpsUrl, "Use an HTTPS participation URL."), z.literal("")]).optional(),
  sourceUrl: z.string().trim().url().max(2000).refine(isHttpsUrl, "Use an HTTPS source URL."),
  startsAt: z.coerce.date(),
  deadlineAt: z.union([z.coerce.date(), z.literal("")]).optional(),
});

consultationsRouter.get("/", async (request, response) => {
  const filters = z.object({ county: z.string().trim().max(80).optional() }).parse(request.query);
  const now = new Date();
  const rows = await getDb().select({
    id: consultations.id,
    title: consultations.title,
    summary: consultations.summary,
    organizer: consultations.organizer,
    county: consultations.county,
    location: consultations.location,
    onlineUrl: consultations.onlineUrl,
    sourceUrl: consultations.sourceUrl,
    startsAt: consultations.startsAt,
    deadlineAt: consultations.deadlineAt,
  }).from(consultations).where(and(
    publicConsultationFilter,
    filters.county ? eq(consultations.county, filters.county) : undefined,
    or(
      gte(consultations.startsAt, now),
      and(isNotNull(consultations.deadlineAt), gte(consultations.deadlineAt, now)),
    ),
  )).orderBy(asc(consultations.startsAt)).limit(100);
  response.json({ consultations: rows });
});

consultationsRouter.get("/:id", async (request, response) => {
  const id = getConsultationId(request);
  const [consultation] = await getDb().select({
    id: consultations.id,
    title: consultations.title,
    summary: consultations.summary,
    description: consultations.description,
    organizer: consultations.organizer,
    county: consultations.county,
    location: consultations.location,
    onlineUrl: consultations.onlineUrl,
    sourceUrl: consultations.sourceUrl,
    startsAt: consultations.startsAt,
    deadlineAt: consultations.deadlineAt,
    status: consultations.status,
    verification: consultations.verification,
    verifiedAt: consultations.verifiedAt,
  }).from(consultations).where(and(
    eq(consultations.id, id),
    eq(consultations.verification, "verified"),
    inArray(consultations.status, ["published", "cancelled", "completed"]),
  )).limit(1);
  if (!consultation) throw new ApiError(404, "consultation_not_found", "This verified consultation is not available.");

  const userId = request.session?.userId;
  const [subscription] = userId
    ? await getDb().select({ userId: consultationSubscriptions.userId }).from(consultationSubscriptions)
      .where(and(
        eq(consultationSubscriptions.consultationId, id),
        eq(consultationSubscriptions.userId, userId),
      )).limit(1)
    : [];
  response.json({ consultation, subscribed: Boolean(subscription) });
});

consultationsRouter.post("/:id/subscribe", requireAuth, async (request, response) => {
  requireVerified(request);
  const id = getConsultationId(request);
  const [event] = await getDb().select({ id: consultations.id }).from(consultations).where(and(
    eq(consultations.id, id),
    publicConsultationFilter,
  )).limit(1);
  if (!event) throw new ApiError(404, "consultation_not_found", "This verified consultation is not available.");

  const [subscription] = await getDb().insert(consultationSubscriptions).values({
    consultationId: id,
    userId: request.user!.id,
  }).onConflictDoNothing().returning({ userId: consultationSubscriptions.userId });
  if (!subscription) throw new ApiError(409, "consultation_already_followed", "You are already following this consultation.");
  response.status(201).json({ subscribed: true });
});

consultationsRouter.delete("/:id/subscribe", requireAuth, async (request, response) => {
  const id = getConsultationId(request);
  await getDb().delete(consultationSubscriptions).where(and(
    eq(consultationSubscriptions.consultationId, id),
    eq(consultationSubscriptions.userId, request.user!.id),
  ));
  response.status(204).end();
});

adminConsultationsRouter.use(requireAuth);

adminConsultationsRouter.get("/", requireRoles("super_admin", "platform_admin", "researcher", "verification_officer"), async (_request, response) => {
  const rows = await getDb().select({
    id: consultations.id,
    title: consultations.title,
    summary: consultations.summary,
    description: consultations.description,
    organizer: consultations.organizer,
    county: consultations.county,
    location: consultations.location,
    onlineUrl: consultations.onlineUrl,
    sourceUrl: consultations.sourceUrl,
    startsAt: consultations.startsAt,
    deadlineAt: consultations.deadlineAt,
    status: consultations.status,
    verification: consultations.verification,
    verifiedAt: consultations.verifiedAt,
    subscriberCount: count(consultationSubscriptions.userId).mapWith(Number),
    createdAt: consultations.createdAt,
  }).from(consultations).leftJoin(
    consultationSubscriptions,
    eq(consultationSubscriptions.consultationId, consultations.id),
  ).groupBy(consultations.id).orderBy(desc(consultations.createdAt)).limit(200);
  response.json({ consultations: rows });
});

adminConsultationsRouter.post("/", requireRoles("super_admin", "platform_admin", "researcher"), async (request, response) => {
  const input = consultationInputSchema.parse(request.body);
  const consultation = await getDb().transaction(async (tx) => {
    const [created] = await tx.insert(consultations).values({
      title: input.title,
      summary: input.summary,
      description: input.description,
      organizer: input.organizer,
      county: input.county || null,
      location: input.location || null,
      onlineUrl: input.onlineUrl || null,
      sourceUrl: input.sourceUrl,
      startsAt: input.startsAt,
      deadlineAt: input.deadlineAt instanceof Date ? input.deadlineAt : null,
      createdBy: request.user!.id,
    }).returning();
    await tx.insert(auditLogs).values({
      actorId: request.user!.id,
      action: "consultation.created",
      entityType: "consultation",
      entityId: created.id,
      metadata: { sourceUrl: created.sourceUrl },
    });
    return created;
  });
  response.status(201).json({ consultation });
});

adminConsultationsRouter.patch("/:id", requireRoles("super_admin", "platform_admin", "researcher"), async (request, response) => {
  const input = consultationInputSchema.parse(request.body);
  const id = getConsultationId(request);
  const consultation = await getDb().transaction(async (tx) => {
    const [updated] = await tx.update(consultations).set({
      title: input.title,
      summary: input.summary,
      description: input.description,
      organizer: input.organizer,
      county: input.county || null,
      location: input.location || null,
      onlineUrl: input.onlineUrl || null,
      sourceUrl: input.sourceUrl,
      startsAt: input.startsAt,
      deadlineAt: input.deadlineAt instanceof Date ? input.deadlineAt : null,
      status: "draft",
      verification: "pending",
      verifiedBy: null,
      verifiedAt: null,
      updatedAt: new Date(),
    }).where(eq(consultations.id, id)).returning();
    if (!updated) throw new ApiError(404, "consultation_not_found", "Consultation not found.");
    await tx.insert(auditLogs).values({
      actorId: request.user!.id,
      action: "consultation.updated",
      entityType: "consultation",
      entityId: updated.id,
      metadata: { verificationReset: true },
    });
    return updated;
  });
  response.json({ consultation });
});

adminConsultationsRouter.post("/:id/verify", requireRoles("super_admin", "platform_admin", "verification_officer"), async (request, response) => {
  const { notes } = z.object({ notes: z.string().trim().max(2000).optional() }).parse(request.body);
  const id = getConsultationId(request);
  const consultation = await getDb().transaction(async (tx) => {
    const [verified] = await tx.update(consultations).set({
      verification: "verified",
      verifiedBy: request.user!.id,
      verifiedAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(consultations.id, id)).returning({ id: consultations.id, sourceUrl: consultations.sourceUrl });
    if (!verified) throw new ApiError(404, "consultation_not_found", "Consultation not found.");
    await tx.insert(auditLogs).values({
      actorId: request.user!.id,
      action: "consultation.verified",
      entityType: "consultation",
      entityId: verified.id,
      metadata: { sourceUrl: verified.sourceUrl, notes: notes ?? null },
    });
    return verified;
  });
  response.json({ consultation });
});

adminConsultationsRouter.patch("/:id/status", requireRoles("super_admin", "platform_admin"), async (request, response) => {
  const { status } = z.object({ status: z.enum(["published", "cancelled", "completed", "draft"]) }).parse(request.body);
  const id = getConsultationId(request);
  const consultation = await getDb().transaction(async (tx) => {
    const [existing] = await tx.select({
      id: consultations.id,
      status: consultations.status,
      verification: consultations.verification,
    }).from(consultations).where(eq(consultations.id, id)).for("update").limit(1);
    if (!existing) throw new ApiError(404, "consultation_not_found", "Consultation not found.");
    if (status === "published" && existing.verification !== "verified") {
      throw new ApiError(409, "consultation_unverified", "Verify the official source before publishing this consultation.");
    }
    const [updated] = await tx.update(consultations).set({ status, updatedAt: new Date() })
      .where(eq(consultations.id, id)).returning({ id: consultations.id, title: consultations.title, status: consultations.status });
    if (["published", "cancelled", "completed"].includes(status) && existing.status !== status) {
      const subscribers = await tx.select({ userId: consultationSubscriptions.userId })
        .from(consultationSubscriptions)
        .leftJoin(notificationPreferences, eq(notificationPreferences.userId, consultationSubscriptions.userId))
        .where(and(
          eq(consultationSubscriptions.consultationId, id),
          or(isNull(notificationPreferences.userId), eq(notificationPreferences.inAppUpdates, true)),
        ));
      if (subscribers.length) {
        const notificationDetails = status === "published"
          ? {
            type: "consultation_published",
            title: "Consultation published",
            body: `${updated.title} is now published with a verified source.`,
          }
          : status === "cancelled"
            ? {
              type: "consultation_cancelled",
              title: "Consultation cancelled",
              body: `${updated.title} has been cancelled. Check the official notice for details.`,
            }
            : {
              type: "consultation_completed",
              title: "Consultation completed",
              body: `${updated.title} has been marked completed.`,
            };
        await tx.insert(notifications).values(subscribers.map(({ userId }) => ({
          userId,
          ...notificationDetails,
          href: `/consultations/${updated.id}`,
        })));
      }
    }
    await tx.insert(auditLogs).values({
      actorId: request.user!.id,
      action: "consultation.status_updated",
      entityType: "consultation",
      entityId: updated.id,
      metadata: { status },
    });
    return updated;
  });
  response.json({ consultation });
});
