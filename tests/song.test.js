import { test } from "node:test";
import assert from "node:assert/strict";
import { newId, normalizeSong, sameContent, splitTitle, titleOf, validateSong } from "../js/core/song.js";

const validSong = (patch = {}) => ({
  id: "song-one",
  category: "english",
  artist: "Artist",
  name: "Title",
  key: "C",
  tuning: "Standard",
  bpm: 100,
  time: "4/4",
  strum: "↓ ↓ ↑ ↑ (D D U U)",
  layout: "open",
  rows: [{ section: "Verse", original: "C - G", pentatonic: "" }],
  source: "user",
  ...patch
});

test("song title, normalization, and IDs", () => {
  assert.deepEqual(splitTitle("A - B - C"), { artist: "A", name: "B - C" });
  assert.equal(titleOf({ artist: "A", name: "B" }), "A - B");
  assert.deepEqual(normalizeSong({ title: "A - B", rows: [{ section: " Verse ", original: "C " }] }), {
    source: "user", artist: "A", name: "B", rows: [{ section: "Verse", original: "C", pentatonic: "—" }]
  });
  const first = newId("My Song", ["u-my-song-0000"]);
  const second = newId("My Song", [first]);
  assert.match(first, /^u-my-song-[a-z0-9]{4}$/);
  assert.notEqual(first, second);
});

test("sameContent ignores persistence metadata and source but compares normalized Song fields", () => {
  const original = validateSong(validSong({ source: "builtin", createdAt: 0, updatedAt: 0, verified: false })).song;
  const normalized = validateSong({
    ...original,
    updatedAt: 20,
    createdAt: 10,
    source: "ai",
    verified: true,
    aiProvider: "provider"
  }).song;
  assert.equal(sameContent(original, normalized), true);
  assert.equal(sameContent(original, { ...normalized, key: "D" }), false);
  assert.equal(validateSong(validSong({ source: "manual" })).song.source, "user");
});

test("validateSong accepts normalized rows and warns on unusual chord tokens", () => {
  const { song, errors, warnings } = validateSong(validSong({
    rows: [{ section: "Verse", original: "C - Huh?", pentatonic: "" }]
  }));
  assert.deepEqual(errors, []);
  assert.equal(song.rows[0].pentatonic, "—");
  assert.equal(warnings.length, 1);
});

test("validateSong reports each field validation rule", () => {
  const cases = [
    ["category", { category: "unknown" }],
    ["artist", { artist: "a".repeat(81) }],
    ["name", { name: "" }],
    ["name", { name: "a".repeat(101) }],
    ["key", { key: "H" }],
    ["bpm", { bpm: 29 }],
    ["bpm", { bpm: 261 }],
    ["time", { time: "four" }],
    ["layout", { layout: "bad" }],
    ["easyKey", { layout: "easy", easyKey: "" }],
    ["altHeader", { layout: "alt", altHeader: "", stdHeader: "Standard Key: C" }],
    ["stdHeader", { layout: "alt", altHeader: "Original", stdHeader: "Standard tuning" }],
    ["tuning", { tuning: "t".repeat(61) }],
    ["rows", { rows: [] }],
    ["rows.0.section", { rows: [{ section: "", original: "C" }] }],
    ["rows.0.section", { rows: [{ section: "s".repeat(41), original: "C" }] }],
    ["rows.0.original", { rows: [{ section: "Verse", original: "" }] }],
    ["rows.0.original", { rows: [{ section: "Verse", original: "C".repeat(201) }] }],
    ["rows.0.pentatonic", { rows: [{ section: "Verse", original: "C", pentatonic: "p".repeat(121) }] }],
    ["rows.0.easy", { layout: "easy", easyKey: "Am", rows: [{ section: "Verse", original: "C" }] }],
    ["rows.0.standard", { layout: "alt", altHeader: "Alt", stdHeader: "Standard (Key: C)", rows: [{ section: "Verse", original: "C" }] }],
    ["capo", { capo: 12 }],
    ["notes", { notes: "n".repeat(501) }]
  ];
  for (const [field, patch] of cases) {
    const result = validateSong(validSong(patch));
    assert.ok(result.errors.some((error) => error.field === field), `expected error for ${field}`);
  }
  assert.equal(validateSong(validSong({ notes: "n".repeat(501) })).errors.filter((error) => error.field === "notes").length, 1);
  assert.ok(validateSong(validSong({ strum: "??" })).warnings.some((warning) => warning.includes("strumming")));
  assert.ok(validateSong(validSong({ rows: Array.from({ length: 25 }, () => ({ section: "V", original: "C" })) }))
    .errors.some((error) => error.field === "rows"));
  assert.deepEqual(validateSong(validSong({ id: "existing" }), { existingIds: ["existing"] }).errors, []);
});
