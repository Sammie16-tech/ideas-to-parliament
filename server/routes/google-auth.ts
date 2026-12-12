import { randomBytes, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { and, eq, isNull, or } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getDb } from "../db/index.js";
import { users } from "../db/schema.js";
import { getClientRateLimitKey } from "../rate-limit.js";
import { ApiError } from "../security.js";

const googleAuthLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 12,
  keyGenerator: getClientRateLimitKey,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

const googleTokenResponse = z.object({ access_token: z.string().min(1) });
const googleProfileResponse = z.object({
  sub: z.string().min(1).max(255),
  email: z.string().trim().email().max(320),
  email_verified: z.boolean(),
  name: z.string().max(160).optional(),
});

const oauthUserFields = {
  id: users.id,
  email: users.email,
  googleSubject: users.googleSubject,
  fullName: users.fullName,
  publicName: users.publicName,
  county: users.county,
  constituency: users.constituency,
  role: users.role,
  emailVerifiedAt: users.emailVerifiedAt,
  status: users.status,
};
type OAuthUser = Pick<typeof users.$inferSelect, keyof typeof oauthUserFields>;

function googleAuthConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const configuredOrigin = process.env.APP_ORIGIN?.trim()
    || (process.env.NODE_ENV === "production" ? "" : "http://127.0.0.1:5174");
  if (!clientId || !clientSecret || !configuredOrigin) return null;

  try {
    const appUrl = new URL(configuredOrigin);
    const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim()
      || new URL("/api/auth/google/callback", appUrl).toString();
    const callbackUrl = new URL(redirectUri);
    if (process.env.NODE_ENV === "production" && (appUrl.protocol !== "https:" || callbackUrl.protocol !== "https:")) return null;
    return { clientId, clientSecret, appOrigin: appUrl.origin, redirectUri: callbackUrl.toString() };
  } catch {
    return null;
  }
}

function safeNextPath(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  try {
    const base = new URL("https://ideas-to-parliament.invalid");
    const target = new URL(value, base);
    return target.origin === base.origin ? `${target.pathname}${target.search}${target.hash}` : null;
  } catch {
    return null;
  }
}

function sameState(expected: string | undefined, received: unknown) {
  if (!expected || typeof received !== "string") return false;
  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(received);
  return expectedBuffer.length === receivedBuffer.length && timingSafeEqual(expectedBuffer, receivedBuffer);
}

async function saveSession(session: Express.Request["session"]) {
  await new Promise<void>((resolve, reject) => {
    session.save((error) => error ? reject(error) : resolve());
  });
}

async function fetchGoogle(url: string, init: RequestInit) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  } catch (error) {
    if (error instanceof TypeError || error instanceof DOMException) return null;
    throw error;
  }
}

async function activateGoogleUser(user: OAuthUser) {
  if (user.status === "suspended") {
    throw new ApiError(403, "google_account_unavailable", "This account is unavailable.");
  }
  if (user.status === "active" && user.emailVerifiedAt) return user;
  const [updated] = await getDb().update(users).set({
    status: "active",
    emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
    updatedAt: new Date(),
  }).where(eq(users.id, user.id)).returning(oauthUserFields);
  if (!updated) throw new ApiError(403, "google_account_unavailable", "This account is unavailable.");
  return updated;
}

async function resolveGoogleUser(profile: z.infer<typeof googleProfileResponse>) {
  const db = getDb();
  const email = profile.email.toLowerCase();
  const [linkedUser] = await db.select(oauthUserFields).from(users)
    .where(eq(users.googleSubject, profile.sub)).limit(1);
  if (linkedUser) return activateGoogleUser(linkedUser);

  const [emailUser] = await db.select(oauthUserFields).from(users).where(eq(users.email, email)).limit(1);
  if (emailUser) {
    if (emailUser.status === "suspended" || (emailUser.googleSubject && emailUser.googleSubject !== profile.sub)) {
      throw new ApiError(403, "google_account_unavailable", "This account is unavailable.");
    }
    if (emailUser.googleSubject === profile.sub) return activateGoogleUser(emailUser);
    const [linked] = await db.update(users).set({
      googleSubject: profile.sub,
      emailVerifiedAt: emailUser.emailVerifiedAt ?? new Date(),
      status: "active",
      updatedAt: new Date(),
    }).where(and(
      eq(users.id, emailUser.id),
      or(isNull(users.googleSubject), eq(users.googleSubject, profile.sub)),
    )).returning(oauthUserFields);
    if (!linked) throw new ApiError(409, "google_account_conflict", "This Google account could not be linked. Sign in with your existing method and try again.");
    return linked;
  }

  const passwordHash = await bcrypt.hash(randomBytes(48).toString("base64url"), 12);
  const [created] = await db.insert(users).values({
    email,
    googleSubject: profile.sub,
    passwordHash,
    fullName: profile.name?.trim() || email.split("@")[0].slice(0, 160) || "Google user",
    publicName: null,
    county: "Not provided",
    status: "active",
    emailVerifiedAt: new Date(),
  }).returning(oauthUserFields);
  return created;
}

export function isGoogleAuthConfigured() {
  return googleAuthConfig() !== null;
}

export const googleAuthRouter = Router();

googleAuthRouter.get("/start", googleAuthLimiter, async (request, response) => {
  const config = googleAuthConfig();
  if (!config) {
    response.status(503).type("text").send("Google sign-in is not configured.");
    return;
  }
  if (!request.session) {
    response.status(503).type("text").send("Database-backed sessions are unavailable.");
    return;
  }

  const state = randomBytes(32).toString("base64url");
  request.session.googleAuthState = state;
  request.session.googleAuthNext = safeNextPath(request.query.next) ?? "";
  await saveSession(request.session);

  const destination = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  destination.searchParams.set("client_id", config.clientId);
  destination.searchParams.set("redirect_uri", config.redirectUri);
  destination.searchParams.set("response_type", "code");
  destination.searchParams.set("scope", "openid email profile");
  destination.searchParams.set("state", state);
  destination.searchParams.set("prompt", "select_account");
  response.redirect(destination.toString());
});

googleAuthRouter.get("/callback", googleAuthLimiter, async (request, response) => {
  const config = googleAuthConfig();
  if (!config) {
    response.status(503).type("text").send("Google sign-in is not configured.");
    return;
  }
  if (!request.session) {
    response.status(503).type("text").send("Database-backed sessions are unavailable.");
    return;
  }

  const signInUrl = (error: string) => {
    const destination = new URL("/signin", config.appOrigin);
    destination.searchParams.set("google_error", error);
    response.redirect(destination.toString());
  };
  const expectedState = request.session.googleAuthState;
  const nextPath = request.session.googleAuthNext;
  delete request.session.googleAuthState;
  delete request.session.googleAuthNext;

  if (request.query.error || !sameState(expectedState, request.query.state)) {
    await saveSession(request.session);
    signInUrl("cancelled");
    return;
  }
  const code = request.query.code;
  if (typeof code !== "string" || code.length > 2048) {
    await saveSession(request.session);
    signInUrl("failed");
    return;
  }

  const tokenResponse = await fetchGoogle("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenResponse?.ok) {
    await saveSession(request.session);
    signInUrl("failed");
    return;
  }
  const token = googleTokenResponse.safeParse(await tokenResponse.json().catch(() => null));
  if (!token.success) {
    await saveSession(request.session);
    signInUrl("failed");
    return;
  }

  const profileResponse = await fetchGoogle("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${token.data.access_token}` },
  });
  if (!profileResponse?.ok) {
    await saveSession(request.session);
    signInUrl("failed");
    return;
  }
  const profile = googleProfileResponse.safeParse(await profileResponse.json().catch(() => null));
  if (!profile.success || !profile.data.email_verified) {
    await saveSession(request.session);
    signInUrl("failed");
    return;
  }

  let user;
  try {
    user = await resolveGoogleUser(profile.data);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 409)) {
      await saveSession(request.session);
      signInUrl("failed");
      return;
    }
    throw error;
  }

  const destinationPath = user.role === "citizen" ? safeNextPath(nextPath) ?? "/dashboard" : "/admin";
  await new Promise<void>((resolve, reject) => {
    request.session.regenerate((error) => error ? reject(error) : resolve());
  });
  request.session.userId = user.id;
  request.session.csrfToken = randomBytes(32).toString("hex");
  await saveSession(request.session);
  response.redirect(new URL(destinationPath, config.appOrigin).toString());
});
