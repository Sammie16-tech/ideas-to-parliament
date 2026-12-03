import "dotenv/config";
import { and, ilike, inArray, notInArray, sql } from "drizzle-orm";
import { fetchOfficialParliamentRoster } from "../parliament-directory.js";
import { getDb, pool } from "./index.js";
import { legislators } from "./schema.js";

async function syncParliamentRoster() {
  const [assemblyMembers, senators] = await Promise.all([
    fetchOfficialParliamentRoster("National Assembly"),
    fetchOfficialParliamentRoster("Senate"),
  ]);
  if (assemblyMembers.length < 250 || senators.length < 40) {
    throw new Error(`Official directory returned too few elected records (${assemblyMembers.length} MPs, ${senators.length} Senators); no database rows were changed.`);
  }

  const records = [...assemblyMembers, ...senators];
  const profileUrls = records.map((leader) => leader.officialProfileUrl);
  const db = getDb();
  await db.transaction(async (transaction) => {
    await transaction.update(legislators).set({
      isPublished: false,
      verification: "unverified",
      updatedAt: new Date(),
    }).where(and(
      inArray(legislators.chamber, ["National Assembly", "Senate"]),
      ilike(legislators.officialProfileUrl, "https://www.parliament.go.ke/%"),
      notInArray(legislators.officialProfileUrl, profileUrls),
    ));

    for (const leader of records) {
      await transaction.insert(legislators).values({
        ...leader,
        isPublished: true,
        verification: "verified",
      }).onConflictDoUpdate({
        target: legislators.officialProfileUrl,
        set: {
          fullName: sql`excluded.full_name`,
          position: sql`excluded.position`,
          chamber: sql`excluded.chamber`,
          county: sql`excluded.county`,
          constituency: sql`excluded.constituency`,
          party: sql`excluded.party`,
          photoUrl: sql`excluded.photo_url`,
          isPublished: sql`excluded.is_published`,
          verification: sql`excluded.verification`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
    }
  });

  console.log(`Synced ${assemblyMembers.length} National Assembly members and ${senators.length} Senators from Parliament's official directories.`);
}

try {
  await syncParliamentRoster();
} catch (error) {
  console.error("Could not sync official Parliament directories.", error);
  process.exitCode = 1;
} finally {
  await pool?.end();
}
