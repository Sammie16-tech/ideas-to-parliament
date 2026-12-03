export type ParliamentChamber = "National Assembly" | "Senate";

export interface OfficialParliamentLeader {
  fullName: string;
  position: string;
  chamber: ParliamentChamber;
  county: string;
  constituency: string | null;
  party: string | null;
  photoUrl: string | null;
  officialProfileUrl: string;
}

interface ParsedRosterPage {
  leaders: OfficialParliamentLeader[];
  dataRowCount: number;
}

const parliamentOrigin = "https://www.parliament.go.ke";

function decodeHtml(value: string) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_match, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => String.fromCodePoint(parseInt(hex, 16)));
}

function cellText(value: string) {
  return decodeHtml(value.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function getProfileUrl(row: string) {
  const links = [...row.matchAll(/<a\b[^>]*href\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>([\s\S]*?)<\/a>/gi)];
  const profileLink = links.reverse().find((match) => /more/i.test(cellText(match[3] ?? "")));
  const href = profileLink?.[1] ?? profileLink?.[2];
  if (!href) return null;

  const url = new URL(decodeHtml(href), parliamentOrigin);
  if (url.protocol !== "https:" || !["www.parliament.go.ke", "parliament.go.ke"].includes(url.hostname)) return null;
  return url.toString();
}

function getPhotoUrl(cell: string) {
  const image = /<img\b[^>]*>/i.exec(cell)?.[0];
  const source = image && /\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(image);
  const imagePath = source?.[1] ?? source?.[2];
  if (!imagePath || /\/default_images\//i.test(imagePath)) return null;

  const url = new URL(decodeHtml(imagePath), parliamentOrigin);
  if (url.protocol !== "https:" || !["www.parliament.go.ke", "parliament.go.ke"].includes(url.hostname)) return null;
  return url.toString();
}

export function parseOfficialParliamentRosterPage(html: string, chamber: ParliamentChamber): ParsedRosterPage {
  const tableClass = chamber === "National Assembly" ? "cols-7" : "cols-6";
  const table = new RegExp(`<table\\b[^>]*class=["'][^"']*${tableClass}[^"']*["'][^>]*>([\\s\\S]*?)<\\/table>`, "i").exec(html);
  if (!table) throw new Error(`The official ${chamber} directory table was not found.`);

  const rows = [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  const leaders: OfficialParliamentLeader[] = [];
  let dataRowCount = 0;
  for (const rowMatch of rows) {
    const row = rowMatch[1];
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((match) => match[1]);
    if (cells.length === 0) continue;
    dataRowCount += 1;

    const fullName = cellText(cells[0]);
    const countyIndex = chamber === "National Assembly" ? 2 : 2;
    const constituencyIndex = chamber === "National Assembly" ? 3 : -1;
    const partyIndex = chamber === "National Assembly" ? 4 : 3;
    const statusIndex = chamber === "National Assembly" ? 5 : 4;
    const county = cellText(cells[countyIndex] ?? "");
    const constituency = constituencyIndex >= 0 ? cellText(cells[constituencyIndex] ?? "") : "";
    const isWomanRepresentative = chamber === "National Assembly"
      && (!constituency || constituency.toLowerCase() === county.toLowerCase());
    const status = cellText(cells[statusIndex] ?? "");
    const officialProfileUrl = getProfileUrl(row);

    if (!fullName || !county || county.toLowerCase() === "nominated" || status.toLowerCase() !== "elected" || !officialProfileUrl) {
      continue;
    }

    leaders.push({
      fullName,
      position: chamber === "Senate" ? "Senator" : isWomanRepresentative ? "Woman Representative" : "Member of Parliament",
      chamber,
      county,
      constituency: isWomanRepresentative ? null : constituency || null,
      party: cellText(cells[partyIndex] ?? "") || null,
      photoUrl: getPhotoUrl(cells[1] ?? ""),
      officialProfileUrl,
    });
  }
  return { leaders, dataRowCount };
}

export async function fetchOfficialParliamentRoster(chamber: ParliamentChamber) {
  const directoryPath = chamber === "National Assembly"
    ? "/the-national-assembly/mps"
    : "/the-senate/senators";
  const leadersByUrl = new Map<string, OfficialParliamentLeader>();
  const maximumPages = 80;
  let foundLastPage = false;

  for (let pageNumber = 0; pageNumber < maximumPages; pageNumber += 1) {
    const pageUrl = new URL(directoryPath, parliamentOrigin);
    if (pageNumber > 0) pageUrl.searchParams.set("page", String(pageNumber));

    const response = await fetch(pageUrl, {
      headers: { "user-agent": "IdeasToParliament official-directory sync" },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`Official directory request failed with HTTP ${response.status}: ${pageUrl}`);
    const html = await response.text();
    if (html.length > 2_000_000) throw new Error(`Official directory page is unexpectedly large: ${pageUrl}`);

    let parsed: ParsedRosterPage;
    try {
      parsed = parseOfficialParliamentRosterPage(html, chamber);
    } catch (error) {
      if (pageNumber > 0 && error instanceof Error && error.message === `The official ${chamber} directory table was not found.`) {
        foundLastPage = true;
        break;
      }
      throw error;
    }
    for (const leader of parsed.leaders) leadersByUrl.set(leader.officialProfileUrl, leader);
    if (parsed.dataRowCount === 0) {
      foundLastPage = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }

  if (!foundLastPage) throw new Error(`Could not find the last page of the official ${chamber} directory.`);
  return [...leadersByUrl.values()];
}
