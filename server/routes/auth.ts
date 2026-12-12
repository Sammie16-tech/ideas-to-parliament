import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb, pool } from "../db/index.js";
import { auditLogs, emailVerificationTokens, passwordResetTokens, staffInvitations, users } from "../db/schema.js";
import { sendPasswordResetEmail, sendVerificationEmail } from "../email.js";
import { getClientRateLimitKey } from "../rate-limit.js";
import { ApiError, createOpaqueToken, ensureCsrfToken, requireAuth } from "../security.js";
import { getTurnstileConfig, verifyTurnstile } from "../turnstile.js";
import { googleAuthRouter, isGoogleAuthConfigured } from "./google-auth.js";

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 12,
  keyGenerator: getClientRateLimitKey,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

const registerInput = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(12).max(128),
  captchaToken: z.string().max(2048).optional(),
  fullName: z.string().trim().min(2).max(160),
  publicName: z.string().trim().max(100).optional(),
  county: z.string().trim().min(2).max(80),
  constituency: z.string().trim().max(100).optional(),
});

const emailInput = z.object({
  email: z.string().trim().email().max(320),
  captchaToken: z.string().max(2048).optional(),
});
const tokenInput = z.object({ token: z.string().min(30).max(200) });
const passwordResetInput = tokenInput.extend({
  password: z.string().min(12).max(128),
  captchaToken: z.string().max(2048).optional(),
});
const staffInvitationInput = z.object({
  token: tokenInput.shape.token,
  password: z.string().min(12).max(128),
  captchaToken: z.string().max(2048).optional(),
});

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

authRouter.get("/config", (_request, response) => {
  const turnstile = getTurnstileConfig();
  response.json({
    googleEnabled: isGoogleAuthConfigured(),
    captchaRequired: turnstile.required,
    captchaSiteKey: turnstile.siteKey,
  });
});
authRouter.use("/google", googleAuthRouter);

authRouter.get("/csrf", async (request, response) => {
  const token = await ensureCsrfToken(request);
  response.json({ csrfToken: token });
});

authRouter.get("/me", async (request, response) => {
  const userId = request.session?.userId;
  if (!userId) {
    response.json({ user: null });
    return;
  }
  const [user] = await getDb()
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      publicName: users.publicName,
      county: users.county,
      constituency: users.constituency,
      role: users.role,
      emailVerifiedAt: users.emailVerifiedAt,
    })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.status, "active")))
    .limit(1);
  response.json({ user: user ?? null });
});

authRouter.post("/register", authLimiter, async (request, response) => {
  const input = registerInput.parse(request.body);
  await verifyTurnstile(input.captchaToken, request.ip);
  const db = getDb();
  const email = input.email.toLowerCase();
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) {
    response.status(202).json({ message: "If the address can be registered, verification instructions will be sent." });
    return;
  }
  const [invitation] = await db.select({ id: staffInvitations.id }).from(staffInvitations)
    .where(and(
      eq(staffInvitations.email, email),
      isNull(staffInvitations.acceptedAt),
      gt(staffInvitations.expiresAt, new Date()),
    )).limit(1);
  if (invitation) {
    throw new ApiError(409, "staff_invitation_required", "This email has a staff invitation. Use the invitation link to create the account.");
  }

  const { default: bcrypt } = await import("bcryptjs");
  const passwordHash = await bcrypt.hash(input.password, 12);
  const [user] = await db.insert(users).values({
    email,
    passwordHash,
    fullName: input.fullName,
    publicName: input.publicName || null,
    county: input.county,
    constituency: input.constituency || null,
    status: "pending_verification",
  }).returning({ id: users.id });

  const token = createOpaqueToken();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24);
  await db.insert(emailVerificationTokens).values({
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt,
  });
  const origin = process.env.APP_ORIGIN ?? "http://127.0.0.1:5174";
  const verificationUrl = `${origin.replace(/\/$/, "")}/?verify=${encodeURIComponent(token)}`;
  const developmentUrl = await sendVerificationEmail(email, verificationUrl);
  response.status(201).json({
    message: "Account created. Verify your email address before signing in.",
    ...(developmentUrl ? { developmentVerificationUrl: developmentUrl } : {}),
  });
});

authRouter.post("/verify-email", authLimiter, async (request, response) => {
  const { token } = tokenInput.parse(request.body);
  const db = getDb();
  const [verification] = await db.select()
    .from(emailVerificationTokens)
    .where(and(
      eq(emailVerificationTokens.tokenHash, hashToken(token)),
      isNull(emailVerificationTokens.usedAt),
      gt(emailVerificationTokens.expiresAt, new Date()),
    ))
    .limit(1);
  if (!verification) {
    throw new ApiError(400, "verification_link_invalid", "This verification link is invalid or has expired.");
  }
  await db.transaction(async (tx) => {
    await tx.update(users).set({ status: "active", emailVerifiedAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, verification.userId));
    await tx.update(emailVerificationTokens).set({ usedAt: new Date() })
      .where(eq(emailVerificationTokens.id, verification.id));
  });
  response.json({ message: "Email verified. You can now sign in." });
});

authRouter.post("/staff-invitations/accept", authLimiter, async (request, response) => {
  const input = staffInvitationInput.parse(request.body);
  await verifyTurnstile(input.captchaToken, request.ip);
  if (!request.session) {
    throw new ApiError(503, "session_unavailable", "Database-backed sessions are unavailable.");
  }
  const db = getDb();
  const now = new Date();
  const [invitation] = await db.select().from(staffInvitations).where(and(
    eq(staffInvitations.tokenHash, hashToken(input.token)),
    isNull(staffInvitations.acceptedAt),
    gt(staffInvitations.expiresAt, now),
  )).limit(1);
  if (!invitation) {
    throw new ApiError(400, "invitation_invalid", "This staff invitation is invalid, expired or already used.");
  }

  const { default: bcrypt } = await import("bcryptjs");
  const passwordHash = await bcrypt.hash(input.password, 12);
  const user = await db.transaction(async (tx) => {
    const [claimedInvitation] = await tx.update(staffInvitations).set({ acceptedAt: now })
      .where(and(
        eq(staffInvitations.id, invitation.id),
        isNull(staffInvitations.acceptedAt),
        gt(staffInvitations.expiresAt, now),
      )).returning({ id: staffInvitations.id });
    if (!claimedInvitation) {
      throw new ApiError(400, "invitation_invalid", "This staff invitation is invalid, expired or already used.");
    }

    const [createdUser] = await tx.insert(users).values({
      email: invitation.email,
      passwordHash,
      fullName: invitation.fullName,
      county: "Not specified",
      role: invitation.role,
      status: "active",
      emailVerifiedAt: now,
    }).returning({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      publicName: users.publicName,
      county: users.county,
      constituency: users.constituency,
      role: users.role,
      emailVerifiedAt: users.emailVerifiedAt,
    });
    await tx.insert(auditLogs).values({
      actorId: createdUser.id,
      action: "staff_invitation.accepted",
      entityType: "user",
      entityId: createdUser.id,
      metadata: { invitedBy: invitation.invitedBy, role: invitation.role },
    });
    return createdUser;
  });

  await new Promise<void>((resolve, reject) => {
    request.session.regenerate((error) => error ? reject(error) : resolve());
  });
  request.session.userId = user.id;
  request.session.csrfToken = randomBytes(32).toString("hex");
  await new Promise<void>((resolve, reject) => {
    request.session.save((error) => error ? reject(error) : resolve());
  });
  response.status(201).json({ user, csrfToken: request.session.csrfToken });
});

authRouter.post("/resend-verification", authLimiter, async (request, response) => {
  const { email: rawEmail, captchaToken } = emailInput.parse(request.body);
  await verifyTurnstile(captchaToken, request.ip);
  const email = rawEmail.toLowerCase();
  const [user] = await getDb().select({ id: users.id, status: users.status })
    .from(users).where(eq(users.email, email)).limit(1);
  if (user && user.status === "pending_verification") {
    const token = createOpaqueToken();
    await getDb().insert(emailVerificationTokens).values({
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24),
    });
    const origin = process.env.APP_ORIGIN ?? "http://127.0.0.1:5174";
    await sendVerificationEmail(email, `${origin.replace(/\/$/, "")}/?verify=${encodeURIComponent(token)}`);
  }
  response.json({ message: "If an unverified account exists for that address, a link will be sent." });
});

authRouter.post("/password/forgot", authLimiter, async (request, response) => {
  const { email: rawEmail, captchaToken } = emailInput.parse(request.body);
  await verifyTurnstile(captchaToken, request.ip);
  const email = rawEmail.toLowerCase();
  const [user] = await getDb().select({ id: users.id, status: users.status })
    .from(users).where(eq(users.email, email)).limit(1);
  let developmentResetUrl: string | null = null;
  if (user?.status === "active") {
    const token = createOpaqueToken();
    const now = new Date();
    await getDb().delete(passwordResetTokens).where(eq(passwordResetTokens.userId, user.id));
    await getDb().insert(passwordResetTokens).values({
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + 30 * 60_000),
    });
    const origin = process.env.APP_ORIGIN ?? "http://127.0.0.1:5174";
    developmentResetUrl = await sendPasswordResetEmail(
      email,
      `${origin.replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}`,
    );
  }
  response.json({
    message: "If an active account exists for that address, password reset instructions will be sent.",
    ...(developmentResetUrl ? { developmentResetUrl } : {}),
  });
});

authRouter.post("/password/reset", authLimiter, async (request, response) => {
  const input = passwordResetInput.parse(request.body);
  await verifyTurnstile(input.captchaToken, request.ip);
  const now = new Date();
  const db = getDb();
  const [reset] = await db.select({
    id: passwordResetTokens.id,
    userId: passwordResetTokens.userId,
  }).from(passwordResetTokens).where(and(
    eq(passwordResetTokens.tokenHash, hashToken(input.token)),
    isNull(passwordResetTokens.usedAt),
    gt(passwordResetTokens.expiresAt, now),
  )).limit(1);
  if (!reset) {
    throw new ApiError(400, "password_reset_invalid", "This password reset link is invalid or has expired.");
  }

  const { default: bcrypt } = await import("bcryptjs");
  const passwordHash = await bcrypt.hash(input.password, 12);
  await db.transaction(async (tx) => {
    const [claimed] = await tx.update(passwordResetTokens).set({ usedAt: now })
      .where(and(
        eq(passwordResetTokens.id, reset.id),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, now),
      )).returning({ userId: passwordResetTokens.userId });
    if (!claimed) {
      throw new ApiError(400, "password_reset_invalid", "This password reset link is invalid or has expired.");
    }
    await tx.update(users).set({ passwordHash, updatedAt: now }).where(eq(users.id, claimed.userId));
    await tx.delete(passwordResetTokens).where(and(
      eq(passwordResetTokens.userId, claimed.userId),
      isNull(passwordResetTokens.usedAt),
    ));
    await tx.insert(auditLogs).values({
      actorId: claimed.userId,
      action: "account.password_reset",
      entityType: "user",
      entityId: claimed.userId,
      metadata: { source: "email" },
    });
  });
  if (pool) {
    await pool.query("DELETE FROM user_sessions WHERE sess ->> 'userId' = $1", [reset.userId]);
  }
  response.json({ message: "Your password has been reset. Sign in with your new password." });
});

authRouter.post("/login", authLimiter, async (request, response) => {
  const input = z.object({
    email: z.string().trim().email().max(320),
    password: z.string().min(1).max(128),
    captchaToken: z.string().max(2048).optional(),
  }).parse(request.body);
  await verifyTurnstile(input.captchaToken, request.ip);
  const [user] = await getDb().select().from(users).where(eq(users.email, input.email.toLowerCase())).limit(1);
  if (!user || user.status !== "active") {
    throw new ApiError(401, "credentials_invalid", "Email or password is incorrect, or the account has not been activated.");
  }
  const { default: bcrypt } = await import("bcryptjs");
  if (!await bcrypt.compare(input.password, user.passwordHash)) {
    throw new ApiError(401, "credentials_invalid", "Email or password is incorrect.");
  }
  if (!request.session) {
    throw new ApiError(503, "session_unavailable", "Database-backed sessions are unavailable.");
  }
  await new Promise<void>((resolve, reject) => {
    request.session.regenerate((error) => error ? reject(error) : resolve());
  });
  request.session.userId = user.id;
  request.session.csrfToken = randomBytes(32).toString("hex");
  await new Promise<void>((resolve, reject) => {
    request.session.save((error) => error ? reject(error) : resolve());
  });
  response.json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      publicName: user.publicName,
      county: user.county,
      constituency: user.constituency,
      role: user.role,
      emailVerifiedAt: user.emailVerifiedAt,
    },
    csrfToken: request.session.csrfToken,
  });
});

authRouter.post("/logout", requireAuth, async (request, response) => {
  await new Promise<void>((resolve, reject) => {
    request.session.destroy((error) => error ? reject(error) : resolve());
  });
  response.clearCookie("itp.sid", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  response.status(204).end();
});
