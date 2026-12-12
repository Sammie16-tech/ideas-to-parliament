import assert from "node:assert/strict";
import test from "node:test";
import { ideaDraftInputSchema } from "../server/routes/ideas.js";

test("idea drafts can be saved before all submission fields are complete", () => {
  const content = ideaDraftInputSchema.parse({ title: "Improve local bus routes", county: "Nairobi" });
  assert.equal(content.title, "Improve local bus routes");
  assert.equal(content.county, "Nairobi");
});

test("idea drafts reject empty and oversized content", () => {
  assert.throws(() => ideaDraftInputSchema.parse({ title: "   " }), /Add some information/);
  assert.throws(() => ideaDraftInputSchema.parse({ title: "A".repeat(161) }));
});
