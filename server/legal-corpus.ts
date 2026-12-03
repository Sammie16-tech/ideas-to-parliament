import { ApiError } from "./security.js";

const officialHosts = new Set([
  "kenyalaw.org",
  "new.kenyalaw.org",
  "www.kenyalaw.org",
  "klrc.go.ke",
  "www.klrc.go.ke",
  "parliament.go.ke",
  "www.parliament.go.ke",
]);

export function normalizeOfficialSourceUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ApiError(400, "official_source_url_invalid", "Enter a valid official source URL.");
  }
  if (
    url.protocol !== "https:"
    || !officialHosts.has(url.hostname.toLowerCase())
    || url.username
    || url.password
    || (url.port && url.port !== "443")
  ) {
    throw new ApiError(
      400,
      "official_source_domain_required",
      "Legal sources must use HTTPS and be hosted by Kenya Law, Parliament of Kenya, or the Kenya Law Reform Commission (KLRC).",
    );
  }
  url.hash = "";
  return url.toString();
}

export function splitLegalSource(text: string) {
  const normalized = text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const chunks: Array<{ ordinal: number; referenceLabel: string; content: string }> = [];
  let cursor = 0;
  while (cursor < normalized.length) {
    let end = Math.min(cursor + 1600, normalized.length);
    if (end < normalized.length) {
      const paragraphBoundary = normalized.lastIndexOf("\n\n", end);
      const wordBoundary = normalized.lastIndexOf(" ", end);
      if (paragraphBoundary > cursor + 700) end = paragraphBoundary;
      else if (wordBoundary > cursor + 700) end = wordBoundary;
    }
    const content = normalized.slice(cursor, end).trim();
    if (content) {
      const reference = content.match(/\b(?:Article|Section|Chapter|Part|Schedule)\s+[\dIVXLC]+(?:\([0-9a-z]+\))?/i)?.[0];
      chunks.push({
        ordinal: chunks.length,
        referenceLabel: reference ?? `Excerpt ${chunks.length + 1}`,
        content,
      });
    }
    cursor = end;
    while (cursor < normalized.length && /\s/.test(normalized[cursor])) cursor += 1;
  }
  return chunks;
}

function decodeHtmlEntities(value: string) {
  const namedEntities: Record<string, string> = {
    amp: "&",
    apos: "'",
    gt: ">",
    lt: "<",
    nbsp: " ",
    quot: "\"",
  };
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] !== "#") return namedEntities[code.toLowerCase()] ?? entity;
    const number = code[1].toLowerCase() === "x"
      ? Number.parseInt(code.slice(2), 16)
      : Number.parseInt(code.slice(1), 10);
    return Number.isInteger(number) && number > 0 && number <= 0x10ffff
      ? String.fromCodePoint(number)
      : entity;
  });
}

function htmlToPlainText(value: string) {
  return decodeHtmlEntities(value
    .replace(/<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\s*br\b[^>]*>|<\/\s*(p|div|li|h[1-6]|tr|section|article)\s*>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim());
}

export async function fetchOfficialSourceText(value: string) {
  let url = new URL(normalizeOfficialSourceUrl(value));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  let response: Response | undefined;
  try {
    for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
      response = await fetch(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: { Accept: "text/html, text/plain;q=0.9" },
      });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers.get("location");
      if (!location || redirectCount === 3) {
        throw new ApiError(502, "official_source_redirect_invalid", "The official source returned an invalid redirect.");
      }
      url = new URL(normalizeOfficialSourceUrl(new URL(location, url).toString()));
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiError(504, "official_source_timeout", "Fetching the official source timed out.");
    }
    if (error instanceof TypeError) {
      throw new ApiError(502, "official_source_unavailable", "The official source could not be reached.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
  if (response?.status !== 200) {
    throw new ApiError(502, "official_source_fetch_failed", `The official source returned HTTP ${response?.status ?? "unknown"}.`);
  }
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("text/html") && !contentType.includes("text/plain")) {
    throw new ApiError(415, "official_source_format_unsupported", "Automatic import currently supports HTML or plain-text pages. Copy text from PDFs into the manual source form.");
  }
  const declaredLength = Number(response.headers.get("content-length") ?? "0");
  if (declaredLength > 1_500_000) {
    throw new ApiError(413, "official_source_too_large", "The official source page exceeds the 1.5 MB import limit.");
  }
  if (!response.body) throw new ApiError(502, "official_source_empty", "The official source returned no readable content.");
  const reader = response.body.getReader();
  const buffers: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > 1_500_000) {
      await reader.cancel();
      throw new ApiError(413, "official_source_too_large", "The official source page exceeds the 1.5 MB import limit.");
    }
    buffers.push(value);
  }
  const rawText = Buffer.concat(buffers.map((buffer) => Buffer.from(buffer))).toString("utf8");
  const text = contentType.includes("text/html") ? htmlToPlainText(rawText) : rawText.trim();
  if (text.length < 100) throw new ApiError(422, "official_source_empty", "The official source page did not contain enough readable text.");
  return { text, finalUrl: normalizeOfficialSourceUrl(url.toString()) };
}
