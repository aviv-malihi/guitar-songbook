import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newId, normalizeSong, sameContent, splitTitle, titleOf, validateSong, youtubeEmbedUrl } from "../js/core/song.js";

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
  assert.equal(normalizeSong({
    rows: [{ section: "Verse", original: " C - G \r\n Am - F " }]
  }).rows[0].original, "C - G\nAm - F");
  assert.equal(Object.hasOwn(normalizeSong({ hasLyrics: true }), "hasLyrics"), false);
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

test("validateSong preserves newlines as progression breaks", () => {
  const { song, errors, warnings } = validateSong(validSong({
    rows: [{
      section: "Chorus",
      original: "F#m - E - Bm x2\nBm - E - F#m x2",
      pentatonic: ""
    }]
  }));
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.equal(song.rows[0].original, "F#m - E - Bm x2\nBm - E - F#m x2");
});

test("validateSong warns when old slash or pipe separators are used", () => {
  const { errors, warnings } = validateSong(validSong({
    rows: [
      { section: "Chorus", original: "F#m - E | Bm - E", pentatonic: "" },
      { section: "Bridge", original: "A - D / E - G", pentatonic: "" }
    ]
  }));
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 2);
  assert.ok(warnings.some((warning) => /check “\|”/.test(warning)));
  assert.ok(warnings.some((warning) => /check “\/”/.test(warning)));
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
    ["rows.0.section", { rows: [{ section: "s".repeat(81), original: "C" }] }],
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
  assert.deepEqual(validateSong(validSong({
    rows: [{ section: "Bridge / Interlude 2 (Melech, oy Tate Zisser...)", original: "C" }]
  })).errors, []);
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

test("YouTube links map only supported video URLs to privacy-enhanced embed URLs", () => {
  assert.equal(youtubeEmbedUrl("https://www.youtube.com/watch?v=abcdefghijk"), "https://www.youtube-nocookie.com/embed/abcdefghijk");
  assert.equal(youtubeEmbedUrl("https://youtu.be/abcdefghijk?t=30"), "https://www.youtube-nocookie.com/embed/abcdefghijk");
  assert.equal(youtubeEmbedUrl("https://youtube.com/shorts/abcdefghijk"), "https://www.youtube-nocookie.com/embed/abcdefghijk");
  assert.equal(youtubeEmbedUrl("https://youtube.com/watch?v=short"), "");
  assert.equal(youtubeEmbedUrl("https://evil.example/watch?v=abcdefghijk"), "");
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
  const values = {
    videoUrl: "https://youtu.be/x",
    backingUrl: "https://youtu.be/x",
    lyrics: "Line one\nLine two",
    tabs: "Intro\n    e|--2--|"
  };
  for (const field of Object.keys(values)) {
    const updated = validateSong(validSong({ [field]: values[field] })).song;
    assert.equal(sameContent(original, updated), false, `${field} should affect sameContent`);
  }
});

test("guitar tabs preserve spacing and line breaks and enforce their size limit", () => {
  const tabs = "Intro\r\n    e|--------2-------------|\r\n  B|------2---2-----------|  \r\n";
  const result = validateSong(validSong({ tabs }));
  assert.deepEqual(result.errors, []);
  assert.equal(result.song.tabs, tabs.replace(/\r\n/g, "\n"));
  assert.equal(normalizeSong({ ...validSong(), tabs }).tabs, tabs.replace(/\r\n/g, "\n"));

  const empty = validateSong(validSong({ tabs: " \r\n\t " }));
  assert.equal(Object.hasOwn(empty.song, "tabs"), false);
  assert.deepEqual(validateSong(validSong({ tabs: "x".repeat(20001) })).errors.filter((error) => error.field === "tabs"), [
    { field: "tabs", msg: "Guitar tabs must be 20,000 characters or fewer." }
  ]);
});

test("catalog lyrics are inline and catalog links are valid", () => {
  const catalog = JSON.parse(readFileSync(new URL("../data/songs.json", import.meta.url), "utf8"));
  const lyricsSongs = catalog.songs.filter((song) => song.lyrics);
  assert.ok(lyricsSongs.length > 0, "at least one built-in song has lyrics");
  for (const song of catalog.songs) {
    assert.equal(Object.hasOwn(song, "hasLyrics"), false, `song ${song.id} uses inline lyrics`);
    if (song.lyrics) {
      const result = validateSong(song);
      assert.deepEqual(result.errors, [], `song ${song.id} has valid lyrics`);
      assert.equal(result.song.lyrics, song.lyrics, `song ${song.id} retains its lyric lines`);
    }
    if (song.videoUrl || song.backingUrl) {
      const res = validateSong(song);
      assert.deepEqual(res.errors, [], `song ${song.id} has valid links`);
    }
  }
});
