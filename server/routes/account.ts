import { Router } from "express";
import { randomUUID } from "node:crypto";
import { eq, desc, and, count, isNull } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getDb } from "../db/index.js";
import {
  comments,
  emailVerificationTokens,
  ideaBookmarks,
  ideaDrafts,
  ideaSupporters,
  ideas,
  notificationPreferences,
  notifications,
  users,
  contentReports,
} from "../db/schema.js";
import { ApiError, getPathParam, requireAuth, requireVerified } from "../security.js";

export const accountRouter = Router();
accountRouter.use(requireAuth);

accountRouter.get("/dashboard", async (request, response) => {
  const userId = request.user!.id;
  const db = getDb();
  const [
    ownIdeas,
    [supported],
    [unread],
    activity,
  ] = await Promise.all([
    db.select({
      id: ideas.id,
      slug: ideas.slug,
      trackingCode: ideas.trackingCode,
      title: ideas.title,
      status: ideas.status,
      createdAt: ideas.createdAt,
      publishedAt: ideas.publishedAt,
    }).from(ideas).where(eq(ideas.authorId, userId)).orderBy(desc(ideas.createdAt)).limit(50),
    db.select({ value: count() }).from(ideaSupporters).where(eq(ideaSupporters.userId, userId)),
    db.select({ value: count() }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
    db.select({
      id: notifications.id,
      type: notifications.type,
      title: notifications.title,
      body: notifications.body,
      href: notifications.href,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
    }).from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(10),
  ]);
  response.json({
    user: request.user,
    ideas: ownIdeas,
    supportedIdeas: Number(supported.value),
    unreadNotifications: Number(unread.value),
    recentNotifications: activity,
  });
});

accountRouter.get("/export", async (request, response) => {
  const userId = request.user!.id;
  const [submittedIdeas, userComments, supportedIdeas, savedIdeas, drafts] = await Promise.all([
    getDb().select().from(ideas).where(eq(ideas.authorId, userId)).orderBy(desc(ideas.createdAt)),
    getDb().select().from(comments).where(eq(comments.authorId, userId)).orderBy(desc(comments.createdAt)),
    getDb().select({ ideaId: ideaSupporters.ideaId, createdAt: ideaSupporters.createdAt })
      .from(ideaSupporters).where(eq(ideaSupporters.userId, userId)),
    getDb().select({ ideaId: ideaBookmarks.ideaId, createdAt: ideaBookmarks.createdAt })
      .from(ideaBookmarks).where(eq(ideaBookmarks.userId, userId)),
    getDb().select().from(ideaDrafts).where(eq(ideaDrafts.authorId, userId)).orderBy(desc(ideaDrafts.updatedAt)),
  ]);
  response.json({
    exportedAt: new Date().toISOString(),
    profile: request.user,
    submittedIdeas,
    comments: userComments,
    supportedIdeas,
    savedIdeas,
    drafts,
  });
});

accountRouter.patch("/profile", async (request, response) => {
  const input = z.object({
    fullName: z.string().trim().min(2).max(160).optional(),
    publicName: z.string().trim().max(100).nullable().optional(),
    county: z.string().trim().min(2).max(80).optional(),
    constituency: z.string().trim().max(100).nullable().optional(),
  }).refine((value) => Object.keys(value).length > 0, "Provide at least one profile field.")
    .parse(request.body);
  const [user] = await getDb().update(users)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(users.id, request.user!.id))
    .returning({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      publicName: users.publicName,
      county: users.county,
      constituency: users.constituency,
      role: users.role,
    });
  response.json({ user });
});

accountRouter.get("/notification-preferences", async (request, response) => {
  const [preferences] = await getDb().select().from(notificationPreferences)
    .where(eq(notificationPreferences.userId, request.user!.id)).limit(1);
  response.json({ preferences: preferences ?? { emailUpdates: false, inAppUpdates: true } });
});

accountRouter.put("/notification-preferences", async (request, response) => {
  const input = z.object({
    emailUpdates: z.boolean(),
    inAppUpdates: z.boolean(),
  }).parse(request.body);
  const [preferences] = await getDb().insert(notificationPreferences).values({
    userId: request.user!.id,
    ...input,
    updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: notificationPreferences.userId,
    set: { ...input, updatedAt: new Date() },
  }).returning();
  response.json({ preferences });
});

accountRouter.get("/notifications", async (request, response) => {
  const rows = await getDb().select().from(notifications)
    .where(eq(notifications.userId, request.user!.id))
    .orderBy(desc(notifications.createdAt))
    .limit(100);
  response.json({ notifications: rows });
});

accountRouter.patch("/notifications/:id/read", async (request, response) => {
  const [notification] = await getDb().update(notifications).set({ readAt: new Date() })
    .where(and(eq(notifications.id, getPathParam(request, "id")), eq(notifications.userId, request.user!.id)))
    .returning({ id: notifications.id, readAt: notifications.readAt });
  if (!notification) throw new ApiError(404, "notification_not_found", "Notification not found.");
  response.json({ notification });
});

accountRouter.delete("/account", async (request, response) => {
  requireVerified(request);
  if (request.user!.role !== "citizen") {
    throw new ApiError(403, "staff_account_protected", "Staff accounts must be transferred or deactivated by a super administrator.");
  }
  const { password } = z.object({ password: z.string().min(1).max(128) }).parse(request.body);
  const [user] = await getDb().select({ passwordHash: users.passwordHash }).from(users)
    .where(eq(users.id, request.user!.id)).limit(1);
  if (!user || !await bcrypt.compare(password, user.passwordHash)) {
    throw new ApiError(401, "credentials_invalid", "Password is incorrect.");
  }
  const deletedEmail = `deleted-${request.user!.id}@deleted.invalid`;
  await getDb().transaction(async (tx) => {
    await tx.delete(ideaSupporters).where(eq(ideaSupporters.userId, request.user!.id));
    await tx.delete(contentReports).where(eq(contentReports.reporterId, request.user!.id));
    await tx.delete(notifications).where(eq(notifications.userId, request.user!.id));
    await tx.delete(notificationPreferences).where(eq(notificationPreferences.userId, request.user!.id));
    await tx.delete(emailVerificationTokens).where(eq(emailVerificationTokens.userId, request.user!.id));
    await tx.update(users).set({
      email: deletedEmail,
      passwordHash: await bcrypt.hash(`account-deleted-${randomUUID()}`, 12),
      fullName: "Deleted user",
      publicName: null,
      county: "Not provided",
      constituency: null,
      status: "suspended",
      emailVerifiedAt: null,
      updatedAt: new Date(),
    }).where(eq(users.id, request.user!.id));
  });
  await new Promise<void>((resolve, reject) => {
    request.session.destroy((error) => error ? reject(error) : resolve());
  });
  response.clearCookie("itp.sid", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  response.status(204).end();
});
