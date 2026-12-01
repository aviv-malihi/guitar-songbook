import { test } from "node:test";
import assert from "node:assert/strict";
import { fromV1 } from "../js/core/migrate-v1.js";

test("v1 migration maps custom songs, removed IDs, settings, and clamps transpose", () => {
  const values = new Map([
    ["songbook.custom.v1", JSON.stringify([{
      id: "old-song", title: "Artist - Old Song", category: "english", key: "C", tuning: "Standard",
      bpm: 100, time: "4/4", strum: "↓ ↓ ↑ ↑ (D D U U)", layout: "open",
      rows: [{ section: "Verse", original: "C - G", pentatonic: "C | Pos 1" }]
    }])],
    ["songbook.removed.v1", JSON.stringify(["removed-id"])],
    ["songbook.transpose.v1", JSON.stringify({ first: -4, second: 40 })],
    ["songbook.theme.v1", "dark"],
    ["songbook.easy.v1", "1"],
    ["songbook.sound.v1", "0"],
    ["songbook.gemini.v1", JSON.stringify({ model: "gemini-x", key: "private", remember: true })]
  ]);
  const result = fromV1((key) => values.get(key) ?? null);
  assert.equal(result.songs[0].artist, "Artist");
  assert.equal(result.songs[0].name, "Old Song");
  assert.equal(result.songs[0].source, "ai");
  assert.equal(result.songs[0].verified, false);
  assert.deepEqual(result.trashIds, ["removed-id"]);
  assert.deepEqual(result.transpose, { first: -4, second: 11 });
  assert.deepEqual(result.prefs, { theme: "dark", displayMode: "easy", sound: false, ai: { model: "gemini-x", key: "private", keyRemembered: true } });
  assert.deepEqual(result.warnings, []);
});

test("corrupt v1 JSON is skipped with warnings", () => {
  const result = fromV1((key) => key === "songbook.custom.v1" || key === "songbook.transpose.v1" ? "{" : null);
  assert.equal(result.songs.length, 0);
  assert.ok(result.warnings.some((warning) => warning.includes("custom songs")));
  assert.ok(result.warnings.some((warning) => warning.includes("transpose settings")));
});
