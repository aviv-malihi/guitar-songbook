import { test } from "node:test";
import assert from "node:assert/strict";
import { buildExport, parseImport, planMerge } from "../js/core/backup.js";

const song = (id, updatedAt, name = id) => ({
  id, category: "english", artist: "Artist", name, key: "C", tuning: "Standard", bpm: 100,
  time: "4/4", strum: "↓ ↓ ↑ ↑ (D D U U)", layout: "open",
  rows: [{ section: "Verse", original: "C - G", pentatonic: "C | Pos 1" }],
  source: "user", createdAt: 1, updatedAt
});

test("export/import replace round-trip and omit Gemini key", () => {
  const exported = buildExport({
    songs: [song("one", 7)], favorites: ["one"], trash: [], hidden: [],
    setlists: [{ id: "s", name: "Set", songIds: ["one"], createdAt: 1, updatedAt: 2 }],
    transpose: { one: 2 }, prefs: { theme: "dark", unexpected: "drop", ai: { key: "secret", model: "flash" } }, exportedAt: 5
  });
  assert.equal(exported.prefs.ai.key, undefined);
  assert.equal(exported.prefs.unexpected, undefined);
  const imported = parseImport(JSON.stringify(exported));
  const { result } = planMerge({ songs: [], prefs: {} }, imported, "replace");
  assert.deepEqual(result.songs, exported.songs);
  assert.deepEqual(result.favorites, exported.favorites);
  assert.deepEqual(result.transpose, exported.transpose);
  assert.deepEqual(result.setlists, exported.setlists);
});

test("backup round-trip preserves YouTube links, lyrics, and lyrics-open preference", () => {
  const mediaSong = {
    ...song("media", 7),
    videoUrl: "https://www.youtube.com/watch?v=video",
    backingUrl: "https://youtu.be/backing",
    lyrics: "First line\nSecond line",
    tabs: "Intro\n    e|--------2-------------|\n  B|------2---2-----------|"
  };
  const exported = buildExport({ songs: [mediaSong], prefs: { lyricsOpen: true }, exportedAt: 5 });
  const imported = parseImport(JSON.stringify(exported));
  const { result } = planMerge({ songs: [], prefs: {} }, imported, "replace");

  assert.equal(result.songs[0].videoUrl, mediaSong.videoUrl);
  assert.equal(result.songs[0].backingUrl, mediaSong.backingUrl);
  assert.equal(result.songs[0].lyrics, mediaSong.lyrics);
  assert.equal(result.songs[0].tabs, mediaSong.tabs);
  assert.equal(result.prefs.lyricsOpen, true);
});

test("merge follows update timestamps and unions lists while local transpose/prefs win", () => {
  const local = {
    songs: [song("same", 4, "Local"), song("keep", 1)],
    setlists: [{ id: "list", name: "Local", songIds: ["same"], updatedAt: 9 }],
    favorites: ["same"], trash: ["gone"], hidden: ["hidden"], transpose: { same: 2 }, prefs: { theme: "dark" }
  };
  const incoming = {
    songs: [song("same", 4, "Tie"), song("keep", 3, "Newer"), song("new", 1)],
    setlists: [{ id: "list", name: "Older", songIds: ["keep"], updatedAt: 8 }],
    favorites: ["new"], trash: ["trash2"], hidden: ["hidden2"], transpose: { same: 8, keep: 3 }, prefs: { theme: "light" }, invalid: [{ id: "bad" }]
  };
  const { result, report } = planMerge(local, incoming);
  assert.equal(result.songs.find((item) => item.id === "same").name, "Local");
  assert.equal(result.songs.find((item) => item.id === "keep").name, "Newer");
  assert.deepEqual(result.favorites, ["same", "new"]);
  assert.deepEqual(result.trash, ["gone", "trash2"]);
  assert.deepEqual(result.hidden, ["hidden", "hidden2"]);
  assert.deepEqual(result.transpose, { same: 2, keep: 3 });
  assert.deepEqual(result.prefs, local.prefs);
  assert.equal(result.setlists[0].name, "Local");
  assert.deepEqual(report, { added: 1, updated: 1, skipped: 1, invalid: 1 });
});

test("import rejects oversized and wrong-format files and lists invalid songs", () => {
  assert.throws(() => parseImport('{"format":"songbook-export","songs":[]}', 5 * 1024 * 1024 + 1), /5 MB/);
  assert.throws(() => parseImport({ format: "other", songs: [] }), /not a Songbook/);
  const imported = parseImport({ format: "songbook-export", songs: [{ id: "bad" }] });
  assert.equal(imported.songs.length, 0);
  assert.equal(imported.invalid.length, 1);
});

test("replace imports new preferences without replacing the local API key", () => {
  const local = {
    songs: [], setlists: [], favorites: [], trash: [], hidden: [], transpose: [],
    prefs: { ai: { key: "device-secret", model: "old" } }
  };
  const incoming = { songs: [], setlists: [], favorites: [], trash: [], hidden: [], transpose: {}, prefs: { theme: "light", ai: { model: "new" } } };
  const { result } = planMerge(local, incoming, "replace");
  assert.deepEqual(result.prefs, { theme: "light", ai: { model: "new", key: "device-secret" } });
});
