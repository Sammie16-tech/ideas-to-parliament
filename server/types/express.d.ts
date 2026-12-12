import type { UserRole } from "../db/schema.js";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        fullName: string;
        publicName: string | null;
        role: UserRole;
        county: string;
        constituency: string | null;
        emailVerifiedAt: Date | null;
      };
    }
  }
}

declare module "express-session" {
  interface SessionData {
    userId?: string;
    csrfToken?: string;
    googleAuthState?: string;
    googleAuthNext?: string;
  }
}

export {};
