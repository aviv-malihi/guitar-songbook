import { test } from "node:test";
import assert from "node:assert/strict";
import { buildManualPrompt, buildUserPrompt, parseAiReply } from "../js/core/ai-parse.js";

const ctx = { artist: "Artist", name: "Song", category: "english" };
const aiJson = JSON.stringify({
  key: "C",
  tuning: "Standard",
  bpm: 100,
  time: "4/4",
  strum: "↓ ↓ ↑ ↑ (D D U U)",
  layout: "open",
  rows: [{ section: "Verse", original: "C - G", pentatonic: "C | Pos 1" }]
});

test("parse AI JSON from fences and surrounding prose", () => {
  for (const reply of [`\`\`\`json\n${aiJson}\n\`\`\``, `Here is the song:\n${aiJson}\nDone.`]) {
    const result = parseAiReply(reply, ctx);
    assert.deepEqual(result.errors, []);
    assert.equal(result.song.name, "Song");
    assert.equal(result.song.source, "ai");
    assert.equal(result.song.verified, false);
  }
});

test("prompts include context and invalid replies throw user-facing errors", () => {
  assert.match(buildUserPrompt({ ...ctx, notes: "Acoustic" }), /Extra notes from the user: Acoustic/);
  assert.match(buildManualPrompt(ctx), /SONGBOOK/);
  assert.throws(() => parseAiReply("not json", ctx), /valid chord data/);
  assert.throws(() => parseAiReply('{"layout":"bad"}', ctx), /key is invalid/i);
});
