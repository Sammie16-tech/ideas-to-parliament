import "dotenv/config";
import bcrypt from "bcryptjs";
import { count, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { auditLogs, users } from "./schema.js";

const connectionString = process.env.DATABASE_URL;
const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
const confirmation = process.env.BOOTSTRAP_ADMIN_CONFIRM;

if (!connectionString || !email || confirmation !== "CREATE_SUPER_ADMIN") {
  throw new Error("Set DATABASE_URL, BOOTSTRAP_ADMIN_EMAIL, and BOOTSTRAP_ADMIN_CONFIRM=CREATE_SUPER_ADMIN.");
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  throw new Error("BOOTSTRAP_ADMIN_EMAIL must be a valid email address.");
}

const pool = new Pool({ connectionString, max: 1 });
try {
  const db = drizzle(pool);
  const [{ value: staffUsers }] = await db.select({ value: count() }).from(users).where(
    inArray(users.role, ["super_admin", "platform_admin", "moderator", "researcher", "verification_officer"]),
  );
  if (Number(staffUsers) > 0) {
    throw new Error("Bootstrap refused: a privileged account already exists.");
  }
  const [existing] = await db.select({
    id: users.id,
    role: users.role,
    status: users.status,
    emailVerifiedAt: users.emailVerifiedAt,
  }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) {
    if (existing.role !== "citizen" || existing.status !== "active" || !existing.emailVerifiedAt) {
      throw new Error("Bootstrap refused: an existing account must be an active, email-verified citizen.");
    }
    const [promoted] = await db.update(users).set({ role: "super_admin", updatedAt: new Date() })
      .where(eq(users.id, existing.id)).returning({ id: users.id });
    await db.insert(auditLogs).values({
      actorId: null,
      action: "bootstrap.super_admin_promoted",
      entityType: "user",
      entityId: promoted.id,
      metadata: { email },
    });
    console.log(`Promoted the verified citizen account for ${email} to the initial super administrator.`);
  } else {
    if (!password) {
      throw new Error("Set BOOTSTRAP_ADMIN_PASSWORD to create a new account, or register and verify the email first.");
    }
    if (password.length < 20) {
      throw new Error("BOOTSTRAP_ADMIN_PASSWORD must be at least 20 characters.");
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const [created] = await db.insert(users).values({
      email,
      passwordHash,
      fullName: process.env.BOOTSTRAP_ADMIN_NAME?.trim() || "Platform Administrator",
      county: "Not specified",
      role: "super_admin",
      status: "active",
      emailVerifiedAt: new Date(),
    }).returning({ id: users.id });
    await db.insert(auditLogs).values({
      actorId: null,
      action: "bootstrap.super_admin_created",
      entityType: "user",
      entityId: created.id,
      metadata: { email },
    });
    console.log(`Created the initial super administrator account for ${email}.`);
  }
  console.log("Remove the bootstrap credentials from the environment.");
} finally {
  await pool.end();
}
