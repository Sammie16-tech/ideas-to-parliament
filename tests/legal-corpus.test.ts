import assert from "node:assert/strict";
import test from "node:test";
import { fetchOfficialSourceText, normalizeOfficialSourceUrl, splitLegalSource } from "../server/legal-corpus.js";

test("official source URLs are restricted to HTTPS Kenya Law and Parliament hosts", () => {
  assert.equal(
    normalizeOfficialSourceUrl("https://new.kenyalaw.org/akn/ke/act/2010/constitution#article-1"),
    "https://new.kenyalaw.org/akn/ke/act/2010/constitution",
  );
  assert.equal(
    normalizeOfficialSourceUrl("https://kenyalaw.org/akn/ke/act/2010/constitution/eng@2010-09-03"),
    "https://kenyalaw.org/akn/ke/act/2010/constitution/eng@2010-09-03",
  );
  assert.equal(
    normalizeOfficialSourceUrl("https://www.klrc.go.ke/index.php/constitution-of-kenya#preamble"),
    "https://www.klrc.go.ke/index.php/constitution-of-kenya",
  );
  assert.throws(() => normalizeOfficialSourceUrl("http://new.kenyalaw.org/constitution"));
  assert.throws(() => normalizeOfficialSourceUrl("https://new.kenyalaw.org.attacker.example/constitution"));
  assert.throws(() => normalizeOfficialSourceUrl("https://klrc.go.ke.attacker.example/constitution"));
});

test("official source URL errors name all accepted official publishers", () => {
  assert.throws(
    () => normalizeOfficialSourceUrl("https://example.org/constitution"),
    /HTTPS.*Kenya Law.*Parliament of Kenya.*Kenya Law Reform Commission/,
  );
  assert.throws(
    () => normalizeOfficialSourceUrl("http://klrc.go.ke/constitution"),
    /HTTPS.*Kenya Law Reform Commission/,
  );
});

test("official source import rejects non-success challenge responses", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("<html>challenge</html>", {
    status: 202,
    headers: { "content-type": "text/html" },
  });
  try {
    await assert.rejects(
      fetchOfficialSourceText("https://new.kenyalaw.org/akn/ke/act/2010/constitution"),
      /HTTP 202/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("legal text is chunked into bounded excerpts with section references", () => {
  const text = `Article 1\n\n${"The people of Kenya exercise sovereign power. ".repeat(120)}`;
  const chunks = splitLegalSource(text);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.content.length <= 1600));
  assert.equal(chunks[0].referenceLabel, "Article 1");
  assert.equal(chunks[0].ordinal, 0);
});
