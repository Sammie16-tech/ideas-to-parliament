import assert from "node:assert/strict";
import test from "node:test";
import { ApiError } from "../server/security.js";
import { verifyTurnstile } from "../server/turnstile.js";

const variableNames = ["NODE_ENV", "TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY", "APP_ORIGIN"] as const;

function preserveEnvironment() {
  const original = Object.fromEntries(variableNames.map((name) => [name, process.env[name]]));
  return () => {
    for (const name of variableNames) {
      const value = original[name];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

test("Turnstile is optional in development when no keys are configured", async (context) => {
  const restore = preserveEnvironment();
  context.after(restore);
  process.env.NODE_ENV = "development";
  delete process.env.TURNSTILE_SITE_KEY;
  delete process.env.TURNSTILE_SECRET_KEY;
  await assert.doesNotReject(verifyTurnstile(undefined));
});

test("Turnstile fails closed in production when keys are missing", async (context) => {
  const restore = preserveEnvironment();
  context.after(restore);
  process.env.NODE_ENV = "production";
  delete process.env.TURNSTILE_SITE_KEY;
  delete process.env.TURNSTILE_SECRET_KEY;
  await assert.rejects(verifyTurnstile(undefined), (error: unknown) =>
    error instanceof ApiError && error.status === 503 && error.code === "captcha_unavailable",
  );
});

test("Turnstile rejects missing and invalid challenge tokens", async (context) => {
  const restore = preserveEnvironment();
  const originalFetch = globalThis.fetch;
  context.after(() => {
    restore();
    globalThis.fetch = originalFetch;
  });
  process.env.NODE_ENV = "production";
  process.env.TURNSTILE_SITE_KEY = "public-site-key";
  process.env.TURNSTILE_SECRET_KEY = "private-secret";
  process.env.APP_ORIGIN = "https://ideas.example";
  await assert.rejects(verifyTurnstile(undefined), (error: unknown) =>
    error instanceof ApiError && error.status === 400 && error.code === "captcha_required",
  );
  globalThis.fetch = async () => new Response(JSON.stringify({ success: false }), { status: 200 });
  await assert.rejects(verifyTurnstile("invalid-token"), (error: unknown) =>
    error instanceof ApiError && error.status === 400 && error.code === "captcha_invalid",
  );
});

test("Turnstile accepts verified tokens only for the configured production hostname", async (context) => {
  const restore = preserveEnvironment();
  const originalFetch = globalThis.fetch;
  context.after(() => {
    restore();
    globalThis.fetch = originalFetch;
  });
  process.env.NODE_ENV = "production";
  process.env.TURNSTILE_SITE_KEY = "public-site-key";
  process.env.TURNSTILE_SECRET_KEY = "private-secret";
  process.env.APP_ORIGIN = "https://ideas.example";
  globalThis.fetch = async () => new Response(JSON.stringify({ success: true, hostname: "ideas.example" }), { status: 200 });
  await assert.doesNotReject(verifyTurnstile("valid-token"));
  globalThis.fetch = async () => new Response(JSON.stringify({ success: true, hostname: "other.example" }), { status: 200 });
  await assert.rejects(verifyTurnstile("valid-token"), (error: unknown) =>
    error instanceof ApiError && error.status === 400 && error.code === "captcha_hostname_invalid",
  );
});
