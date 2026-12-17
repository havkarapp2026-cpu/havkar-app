import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const page = fs.readFileSync("havkar-ai.html", "utf8");
const phrases = fs.readFileSync("havkar-ai-phrases.js", "utf8");
const migration = fs.readFileSync("supabase/migrations/20261217120000_ai_free_image_block.sql", "utf8");
const edge = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.ts", "utf8");

assert.match(page, /src="\/assets\/home\/header-ai-footer\.png\?v=ai-footer-clear-2"/);
assert.match(page, /width="775" height="804"/);
assert.doesNotMatch(page, /class="foot-logo"[^>]*header\.png/);
const footLogoRule = page.match(/\.foot-logo \{[^}]+\}/);
assert.ok(footLogoRule, "footer logo rule");
assert.match(footLogoRule[0], /object-fit: contain/);
assert.match(footLogoRule[0], /background: transparent/);
assert.doesNotMatch(footLogoRule[0], /object-fit:\s*(cover|fill)/);
assert.doesNotMatch(page, /class="foot-mark"/);
assert.doesNotMatch(page, /<h4 translate="no">FREE<\/h4>/);
assert.match(page, /data-i18n-label="Free plan"/);
assert.match(page, /data-i18n-label="Help for this section"/);
assert.doesNotMatch(page, /Google Speech-to-Text/);
assert.doesNotMatch(page, /\/api\/global-payments/);
assert.doesNotMatch(page, /staging has no speech credential/);
assert.match(page, /€7\.99 a month/);
assert.match(page, /€14\.99 a month/);
assert.match(page, /€29\.99 a month/);
assert.match(page, /0 downloadable images/);
assert.match(edge, /Image generation requires an active paid HAVKAR AI plan/);
assert.match(edge, /logoEntitlementDecision/);
assert.match(migration, /v_limit integer := 0/);
assert.match(migration, /v_day_limit integer := 0/);
assert.match(migration, /IF v_limit < 1 OR v_day_limit < 1 THEN/);

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(phrases, ctx);
const dictionary = ctx.window.HAVKAR_UI_DICTIONARY;
const freeKey = "Free: €0 a month. 8 requests a day, 40 a month, and 0 downloadable images. Logo and image generation require a paid plan.";
for (const code of ["ar", "de", "es", "nl", "sv", "pl", "id", "zh", "ja", "ko", "hi", "ru", "tr", "ur", "fa", "it"]) {
  const text = dictionary[code][freeKey];
  assert.equal(typeof text, "string", code);
  assert.doesNotMatch(text, /2 images|2 Bilder|2 imágenes|2 immagini|صورتان|2枚|2개|2 चित्र|2 изображения|2 görsel|2 تصاویر|2 afbeeldingen|2 bilder|2 obrazy|2 gambar/);
  assert.match(text, /0/);
  assert.equal(typeof dictionary[code]["View Plus"], "string");
  assert.equal(typeof dictionary[code]["Paid plans cannot be purchased yet."], "string");
  assert.doesNotMatch(dictionary[code]["View Plus"], /نقد|Review|مراجعة|ansehen Plus/);
}
assert.match(dictionary.fa["View Plus"], /مشاهده/);
assert.match(dictionary.fa["Paid plans cannot be purchased yet."], /طرح پولی/);
assert.equal(dictionary.fa["Free plan"], "طرح رایگان");
assert.equal(dictionary.fa["Plus plan"], "طرح پلاس");
assert.equal(dictionary.fa["Pro plan"], "طرح پرو");
assert.equal(dictionary.fa["Business plan"], "طرح تجاری");
assert.match(dictionary.fa["Plus: €7.99 a month. 20 requests a day, 240 a month, and 20 images a month."], /^پلاس:/);
assert.match(dictionary.sv["Free plan"], /Gratis/);
assert.match(dictionary.it["Business plan"], /Business/);
assert.equal(dictionary.fa["Help for this section"], "راهنمای این بخش");

console.log("HAVKAR_AI_PUBLIC_AUDIT_TEST_OK");
