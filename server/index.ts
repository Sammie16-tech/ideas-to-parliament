import "dotenv/config";
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import helmet from "helmet";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { ZodError } from "zod";
import { pool } from "./db/index.js";
import { ApiError, csrfProtection } from "./security.js";
import { apiRouter } from "./routes.js";

export const app = express();
const port = Number(process.env.PORT ?? "4000");
const host = process.env.HOST ?? "127.0.0.1";
const isProduction = process.env.NODE_ENV === "production";
const trustedProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? "0");

if (!Number.isSafeInteger(trustedProxyHops) || trustedProxyHops < 0) {
  throw new Error("TRUST_PROXY_HOPS must be a non-negative integer.");
}

if (isProduction && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error("SESSION_SECRET must contain at least 32 characters in production.");
}
if (!pool) {
  console.warn("DATABASE_URL is unset. API data routes will return an explicit configuration error.");
}

app.disable("x-powered-by");
app.set("trust proxy", trustedProxyHops);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      imgSrc: ["'self'", "data:", "https:"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      fontSrc: ["'self'", "data:"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'", ...(isProduction ? [] : ["ws://127.0.0.1:5173"])],
      formAction: ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: false,
}));
app.use(express.json({ limit: "1mb", type: "application/json" }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));

if (pool) {
  const PgSession = connectPgSimple(session);
  app.use(session({
    name: "itp.sid",
    secret: process.env.SESSION_SECRET ?? randomBytes(32).toString("hex"),
    store: new PgSession({
      pool,
      tableName: "user_sessions",
      createTableIfMissing: true,
      pruneSessionInterval: 60 * 15,
    }),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  }));
}

app.get("/api/health", async (_request, response) => {
  if (!pool) {
    response.status(503).json({ status: "degraded", database: "not_configured" });
    return;
  }
  await pool.query("SELECT 1");
  response.json({ status: "ok", database: "connected" });
});

app.use("/api", rateLimit({
  windowMs: 60_000,
  limit: 180,
  keyGenerator: (request) => {
    const netlifyClientIp = request.get("x-nf-client-connection-ip");
    const clientIp = netlifyClientIp && isIP(netlifyClientIp) ? netlifyClientIp : request.ip;
    if (!clientIp || !isIP(clientIp)) {
      throw new Error("Unable to determine a valid client IP for API rate limiting.");
    }
    return ipKeyGenerator(clientIp);
  },
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "rate_limited", message: "Too many requests. Please try again shortly." },
}));
app.use("/api", csrfProtection, apiRouter);

if (isProduction && process.env.NETLIFY_FUNCTION !== "true") {
  const root = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = path.resolve(root, "../../dist");
  app.use(express.static(clientDist, { index: false, maxAge: "1h" }));
  app.use((request, response, next) => {
    if (request.method !== "GET" || request.path.startsWith("/api/") || !request.accepts("html")) {
      next();
      return;
    }
    response.sendFile(path.join(clientDist, "index.html"));
  });
}

app.use((_request, response) => {
  response.status(404).json({ error: "not_found", message: "The requested resource was not found." });
});

app.use((error: unknown, request: express.Request, response: express.Response, _next: express.NextFunction) => {
  if (error instanceof ZodError) {
    response.status(400).json({
      error: "validation_failed",
      message: "Some information is missing or invalid.",
      issues: error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })),
    });
    return;
  }
  if (error instanceof ApiError) {
    response.status(error.status).json({ error: error.code, message: error.message });
    return;
  }
  console.error("Unhandled API error", { path: request.path, error });
  response.status(500).json({ error: "internal_error", message: "The request could not be completed." });
});

if (process.env.NETLIFY_FUNCTION !== "true") {
  app.listen(port, host, () => {
    console.log(`Ideas to Parliament API listening on http://${host}:${port}`);
  });
}
