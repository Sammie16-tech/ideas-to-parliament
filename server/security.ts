import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, RequestHandler } from "express";
import { eq } from "drizzle-orm";
import { getDb } from "./db/index.js";
import { users, type UserRole } from "./db/schema.js";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function getPathParam(request: Request, name: string) {
  const value = request.params[name];
  if (typeof value !== "string" || value.length === 0) {
    throw new ApiError(400, "route_parameter_invalid", "A required route parameter is invalid.");
  }
  return value;
}

export async function ensureCsrfToken(request: Request) {
  if (!request.session) {
    throw new ApiError(503, "session_unavailable", "Database-backed sessions are unavailable until DATABASE_URL is configured.");
  }
  if (!request.session.csrfToken) {
    request.session.csrfToken = randomBytes(32).toString("hex");
  }
  await new Promise<void>((resolve, reject) => {
    request.session.save((error) => error ? reject(error) : resolve());
  });
  return request.session.csrfToken;
}

export const csrfProtection: RequestHandler = (request, _response, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    next();
    return;
  }
  if (!request.session) {
    next(new ApiError(503, "session_unavailable", "Database-backed sessions are unavailable until DATABASE_URL is configured."));
    return;
  }
  const expected = request.session.csrfToken;
  const supplied = request.get("x-csrf-token");
  if (!expected || !supplied) {
    next(new ApiError(403, "csrf_invalid", "A valid CSRF token is required."));
    return;
  }
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  if (expectedBuffer.length !== suppliedBuffer.length || !timingSafeEqual(expectedBuffer, suppliedBuffer)) {
    next(new ApiError(403, "csrf_invalid", "A valid CSRF token is required."));
    return;
  }
  next();
};

export const requireAuth: RequestHandler = async (request, _response, next) => {
  const userId = request.session?.userId;
  if (!userId) {
    next(new ApiError(401, "authentication_required", "Sign in to continue."));
    return;
  }
  const [user] = await getDb()
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      publicName: users.publicName,
      role: users.role,
      county: users.county,
      constituency: users.constituency,
      status: users.status,
      emailVerifiedAt: users.emailVerifiedAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user || user.status !== "active") {
    request.session?.destroy(() => undefined);
    next(new ApiError(401, "account_unavailable", "This account is unavailable. Sign in again or contact support."));
    return;
  }
  request.user = user;
  next();
};

export function requireVerified(request: Request) {
  if (!request.user?.emailVerifiedAt) {
    throw new ApiError(403, "email_verification_required", "Verify your email address before contributing.");
  }
}

export function requireRoles(...roles: UserRole[]): RequestHandler {
  return (request, _response, next) => {
    if (!request.user || !roles.includes(request.user.role)) {
      next(new ApiError(403, "permission_denied", "You do not have permission to perform this action."));
      return;
    }
    next();
  };
}

export function createOpaqueToken() {
  return randomBytes(32).toString("base64url");
}

export function canManagePlatform(role: UserRole) {
  return role === "super_admin" || role === "platform_admin";
}

export function canModerate(role: UserRole) {
  return canManagePlatform(role) || role === "moderator";
}

export function canResearch(role: UserRole) {
  return canManagePlatform(role) || role === "researcher";
}

export function canVerify(role: UserRole) {
  return canManagePlatform(role) || role === "verification_officer";
}
