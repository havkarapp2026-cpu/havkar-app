import assert from "node:assert/strict";
import fs from "node:fs";
import {
  extractRememberedFact,
  memoriesConflict,
  memoryTopicKey,
  assistantInstruction
} from "../supabase/functions/havkar-ai-assistant/policy.mjs";

const page = fs.readFileSync("havkar-ai.html", "utf8");
const edge = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.ts", "utf8");
const bundled = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.bundled.ts", "utf8");

assert.equal(
  extractRememberedFact("Please remember that restaurant budget is €20,000."),
  "restaurant budget is €20,000"
);
assert.equal(
  extractRememberedFact("Please remember that restaurant budget is €25,000."),
  "restaurant budget is €25,000"
);
assert.equal(
  extractRememberedFact("Save to my memory: restaurant budget is €25,000."),
  "restaurant budget is €25,000"
);
assert.equal(
  extractRememberedFact("به خاطر بسپار که بودجه رستوران ۲۵۰۰۰ یورو است."),
  "بودجه رستوران ۲۵۰۰۰ یورو است"
);

assert.equal(
  memoryTopicKey("restaurant budget is €20,000"),
  memoryTopicKey("restaurant budget is €25,000")
);
assert.equal(
  memoriesConflict("restaurant budget is €20,000", "restaurant budget is €25,000"),
  true
);
assert.equal(
  memoriesConflict("بودجه رستوران ۲۰۰۰۰ یورو است", "بودجه رستوران ۲۵۰۰۰ یورو است"),
  true
);
assert.equal(
  memoriesConflict("I prefer Persian replies", "I prefer Italian food"),
  false
);
assert.equal(
  memoriesConflict("restaurant budget is €25,000", "my favorite color is green"),
  false
);

assert.match(assistantInstruction("English", "general"), /system notice/i);
assert.match(assistantInstruction("English", "general"), /could not confirm the memory change/i);

assert.ok(edge.includes("memoriesConflict"));
assert.ok(edge.includes('action: "replaced"'));
assert.ok(edge.includes("Updated your HAVKAR AI memory."));
assert.ok(edge.includes('.order("updated_at", { ascending: false })'));
assert.ok(!edge.includes('.eq("content", fact)'));

assert.ok(bundled.includes("Updated your HAVKAR AI memory."));
assert.ok(bundled.includes("Saved to your HAVKAR AI memory."));
assert.ok(bundled.includes("could not confirm the memory change"));

assert.ok(page.includes("function stickTranscript"));
assert.ok(page.includes("transcriptStickToBottom"));
assert.ok(page.includes("ensureLatestChatVisible"));
assert.ok(page.includes("keepChatViewportStable"));
assert.ok(page.includes("loadMemories()"));
assert.ok(page.includes('event.type === "notice"'));
assert.ok(page.includes("HAVKAR_RESOLVE_SUPABASE_CONFIG"));
assert.ok(page.includes("showMemoryNotice") || page.includes("setMemoryStatus(event.message)"));
assert.ok(page.includes("keepMemoryNotice"));
assert.ok(!page.includes("status.scrollIntoView"));
assert.ok(page.includes('transcript.addEventListener("scroll"'));
assert.ok(edge.includes("confirmedMemoryNotice") || edge.includes("System notice for this turn"));
assert.ok(edge.includes("originAllowed"));

console.log("HAVKAR_AI_MEMORY_SCROLL_FIX_TEST_OK");
