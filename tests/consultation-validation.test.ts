import assert from "node:assert/strict";
import test from "node:test";
import { consultationInputSchema } from "../server/routes/consultations.js";

const validNotice = {
  title: "Public participation meeting",
  summary: "A public forum about proposed changes to county services.",
  description: "Residents are invited to review the proposal and submit their views during the meeting.",
  organizer: "County Assembly",
  county: "Nairobi",
  location: "County Assembly chambers",
  onlineUrl: "https://assembly.example.org/participate",
  sourceUrl: "https://assembly.example.org/notices/public-participation",
  startsAt: "2026-08-20T09:00:00.000Z",
  deadlineAt: "",
};

test("consultation notices accept secure official and participation links", () => {
  const parsed = consultationInputSchema.parse(validNotice);
  assert.equal(parsed.sourceUrl, validNotice.sourceUrl);
  assert.equal(parsed.onlineUrl, validNotice.onlineUrl);
  assert.equal(parsed.deadlineAt, "");
});

test("consultation notices reject insecure source and participation links", () => {
  assert.throws(() => consultationInputSchema.parse({
    ...validNotice,
    sourceUrl: "http://assembly.example.org/notices",
  }), /HTTPS source URL/);
  assert.throws(() => consultationInputSchema.parse({
    ...validNotice,
    onlineUrl: "http://assembly.example.org/participate",
  }), /HTTPS participation URL/);
});
