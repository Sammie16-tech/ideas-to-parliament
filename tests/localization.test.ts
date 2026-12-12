import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeLocale,
  persistLocale,
  readLocale,
  setActiveLocale,
  translate,
} from "../src/localization.js";

test("locale selection persists and defaults safely to English", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };

  assert.equal(readLocale(storage), "en");
  persistLocale("sw", storage);
  assert.equal(readLocale(storage), "sw");
  assert.equal(normalizeLocale("sw-KE"), "sw");
  assert.equal(normalizeLocale("fr"), "en");
});

test("translations are selected by locale while submitted copy remains untouched", () => {
  const submittedTitle = "Improve local bus routes";
  assert.equal(translate("Explore ideas", "en"), "Explore ideas");
  assert.equal(translate("Explore ideas", "sw"), "Chunguza mawazo");
  assert.equal(translate("Your information and your choices.", "sw"), "Taarifa zako na chaguo zako.");
  assert.equal(translate("The secure account dashboard", "sw"), "The secure account dashboard");
  assert.equal(translate(submittedTitle, "sw"), submittedTitle);

  setActiveLocale("sw");
  assert.equal(translate("Submit your idea"), "Wasilisha wazo lako");
  setActiveLocale("en");
  assert.equal(translate("Submit your idea"), "Submit your idea");
});

test("public route copy uses reviewed Kiswahili phrases", () => {
  assert.equal(
    translate("Search reviewed proposals and follow their public status. Directory figures and records are populated only from the platform database.", "sw"),
    "Tafuta mapendekezo yaliyokaguliwa na ufuatilie hali yake ya umma. Takwimu na rekodi za saraka hutokana na hifadhidata ya jukwaa pekee.",
  );
  assert.equal(
    translate("Find upcoming consultations from official notices. Events are published only after a staff member verifies their source.", "sw"),
    "Tafuta mashauriano yajayo kupitia matangazo rasmi. Matukio huchapishwa tu baada ya mfanyakazi kuthibitisha chanzo chake.",
  );
  assert.equal(
    translate("Follow an idea through every step.", "sw"),
    "Fuatilia wazo katika kila hatua.",
  );
  assert.equal(translate("INDEPENDENCE & LIMITS", "sw"), "UHURU NA MIPAKA");
  assert.equal(translate("Ideas to Parliament · Kenya", "sw"), "Mawazo kwa Bunge · Kenya");
});
