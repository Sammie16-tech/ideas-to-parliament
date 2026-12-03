import assert from "node:assert/strict";
import test from "node:test";
import { parseOfficialParliamentRosterPage } from "../server/parliament-directory.js";

test("National Assembly directory parsing keeps elected, area-based profiles and official links", () => {
  const html = `<table class="cols-7">
    <tr><th>Name</th><th>Photo</th><th>County</th><th>Constituency</th><th>Party</th><th>Status</th><th></th></tr>
    <tr><td>HON. TEST &amp; MEMBER</td><td><img src="/sites/default/files/test-member.jpg" alt="Test member" /></td><td>NAIROBI</td><td>WESTLANDS</td><td>PARTY A</td><td>Elected</td><td><a href="/the-national-assembly/hon-test-member">More...</a></td></tr>
    <tr><td>HON. WOMAN REPRESENTATIVE</td><td></td><td>NAIROBI</td><td>Nairobi</td><td>PARTY B</td><td>Elected</td><td><a href="/the-national-assembly/hon-woman-representative">More...</a></td></tr>
    <tr><td>Nominee</td><td></td><td>Nominated</td><td></td><td>PARTY B</td><td>Nominated</td><td><a href="/the-national-assembly/nominee">More...</a></td></tr>
    <tr><td>Unverified link</td><td></td><td>NAIROBI</td><td>WESTLANDS</td><td>PARTY C</td><td>Elected</td><td><a href="https://attacker.example/profile">More...</a></td></tr>
  </table>`;

  const result = parseOfficialParliamentRosterPage(html, "National Assembly");
  assert.equal(result.dataRowCount, 4);
  assert.equal(result.leaders.length, 2);
  assert.deepEqual(result.leaders[0], {
    fullName: "HON. TEST & MEMBER",
    position: "Member of Parliament",
    chamber: "National Assembly",
    county: "NAIROBI",
    constituency: "WESTLANDS",
    party: "PARTY A",
    photoUrl: "https://www.parliament.go.ke/sites/default/files/test-member.jpg",
    officialProfileUrl: "https://www.parliament.go.ke/the-national-assembly/hon-test-member",
  });
  assert.deepEqual(result.leaders[1], {
    fullName: "HON. WOMAN REPRESENTATIVE",
    position: "Woman Representative",
    chamber: "National Assembly",
    county: "NAIROBI",
    constituency: null,
    party: "PARTY B",
    photoUrl: null,
    officialProfileUrl: "https://www.parliament.go.ke/the-national-assembly/hon-woman-representative",
  });
});

test("Senate directory parsing does not require a constituency", () => {
  const html = `<table class="cols-6">
    <tr><th>Senator</th><th>Photo</th><th>County</th><th>Party</th><th>Status</th><th></th></tr>
    <tr><td>Sen. Example</td><td><img src="https://images.example.com/senator.jpg" alt="Senator" /></td><td>Nairobi</td><td>Party X</td><td>Elected</td><td><a href="/index.php/the-senate/sen-example">More Info</a></td></tr>
  </table>`;

  const result = parseOfficialParliamentRosterPage(html, "Senate");
  assert.equal(result.dataRowCount, 1);
  assert.equal(result.leaders[0].position, "Senator");
  assert.equal(result.leaders[0].county, "Nairobi");
  assert.equal(result.leaders[0].constituency, null);
  assert.equal(result.leaders[0].photoUrl, null);
});
