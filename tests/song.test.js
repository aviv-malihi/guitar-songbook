import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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

test("optional YouTube links are trimmed, restricted, and omitted when empty", () => {
  const accepted = validateSong(validSong({
    videoUrl: "  https://youtube.com/watch?v=x  ",
    backingUrl: "https://youtu.be/x"
  }));
  assert.deepEqual(accepted.errors, []);
  assert.equal(accepted.song.videoUrl, "https://youtube.com/watch?v=x");
  assert.equal(accepted.song.backingUrl, "https://youtu.be/x");

  const empty = validateSong(validSong({ videoUrl: "  ", backingUrl: "" }));
  assert.equal(Object.hasOwn(empty.song, "videoUrl"), false);
  assert.equal(Object.hasOwn(empty.song, "backingUrl"), false);

  for (const videoUrl of ["http://youtube.com", "https://evil.com", "javascript:alert(1)", `https://youtube.com/${"x".repeat(301)}`]) {
    const result = validateSong(validSong({ videoUrl }));
    assert.deepEqual(result.errors.filter((error) => error.field === "videoUrl"), [
      { field: "videoUrl", msg: "Use a YouTube link (https://…)" }
    ]);
  }
  assert.deepEqual(validateSong(validSong({ backingUrl: "https://evil.com" })).errors.filter((error) => error.field === "backingUrl"), [
    { field: "backingUrl", msg: "Use a YouTube link (https://…)" }
  ]);
});

test("lyrics preserve lines, normalize line endings, and participate in sameContent", () => {
  const result = validateSong(validSong({
    lyrics: "First line  \r\nSecond line\t\r\n\r\n\r\nThird line  \r\n"
  }));
  assert.deepEqual(result.errors, []);
  assert.equal(result.song.lyrics, "First line\nSecond line\n\nThird line");

  const empty = validateSong(validSong({ lyrics: " \r\n\t " }));
  assert.equal(Object.hasOwn(empty.song, "lyrics"), false);
  assert.deepEqual(validateSong(validSong({ lyrics: "x".repeat(10001) })).errors.filter((error) => error.field === "lyrics"), [
    { field: "lyrics", msg: "Lyrics must be 10,000 characters or fewer." }
  ]);

  const original = validateSong(validSong()).song;
  for (const field of ["videoUrl", "backingUrl", "lyrics"]) {
    const updated = validateSong(validSong({ [field]: field === "lyrics" ? "Line one\nLine two" : "https://youtu.be/x" })).song;
    assert.equal(sameContent(original, updated), false, `${field} should affect sameContent`);
  }
});

test("catalog links and lyrics files are valid and match catalog song IDs", () => {
  const catalog = JSON.parse(readFileSync(new URL("../data/songs.json", import.meta.url), "utf8"));
  const songMap = new Map(catalog.songs.map((s) => [s.id, s]));
  const lyricsDir = new URL("../data/lyrics/", import.meta.url);
  const files = readdirSync(lyricsDir);
  assert.ok(files.length > 0, "at least one lyrics file exists");
  const lyricsIds = new Set();
  for (const file of files) {
    assert.ok(file.endsWith(".txt"), `lyrics file ${file} has .txt extension`);
    const id = file.slice(0, -4);
    assert.ok(songMap.has(id), `lyrics file ${file} matches a catalog song id`);
    assert.equal(songMap.get(id).hasLyrics, true, `song ${id} has hasLyrics flag`);
    const content = readFileSync(new URL(file, lyricsDir), "utf8");
    assert.ok(content.trim().length > 0, `lyrics file ${file} is not empty`);
    lyricsIds.add(id);
  }
  for (const song of catalog.songs) {
    if (song.hasLyrics) {
      assert.ok(lyricsIds.has(song.id), `song ${song.id} with hasLyrics flag has a .txt file`);
    }
    if (song.videoUrl || song.backingUrl) {
      const res = validateSong(song);
      assert.deepEqual(res.errors, [], `song ${song.id} has valid links`);
    }
  }
});
