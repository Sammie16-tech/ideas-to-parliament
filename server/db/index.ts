import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema.js";
import { ApiError } from "../security.js";

const connectionString = process.env.DATABASE_URL?.trim();

export const pool = connectionString
  ? new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    })
  : null;

export const db = pool ? drizzle(pool, { schema }) : null;

export function getDb() {
  if (!db) {
    throw new ApiError(503, "database_unavailable", "Database is not configured. Set DATABASE_URL before using platform data.");
  }
  return db;
}
