import assert from "node:assert/strict";
import test from "node:test";
import { getClientRateLimitKey } from "../server/rate-limit.js";

test("uses the Netlify client IP when Express does not provide one", () => {
  const request = {
    ip: undefined,
    get: (name: string) => name === "x-nf-client-connection-ip" ? "203.0.113.8" : undefined,
  };
  assert.equal(getClientRateLimitKey(request), "203.0.113.8");
});

test("falls back to the Express client IP outside Netlify", () => {
  const request = {
    ip: "198.51.100.4",
    get: () => undefined,
  };
  assert.equal(getClientRateLimitKey(request), "198.51.100.4");
});

test("rejects requests without a valid client IP", () => {
  const request = {
    get: () => undefined,
  };
  assert.throws(() => getClientRateLimitKey(request), /valid client IP/);
});
