import { test } from "node:test";
import assert from "node:assert/strict";
import { createRepo } from "../js/data/repo.js";
import { openStorage } from "../js/data/storage.js";
import { validateSong } from "../js/core/song.js";

const makeSong = (id, patch = {}) => ({
  id, category: "english", artist: "Artist", name: id, key: "C", tuning: "Standard", bpm: 100,
  time: "4/4", strum: "↓ ↓ ↑ ↑ (D D U U)", layout: "open",
  rows: [{ section: "Verse", original: "C - G", pentatonic: "C | Pos 1" }],
  source: "user", createdAt: 1, updatedAt: 1, ...patch
});

test("repository supports edits, trash, tombstones, favorites, recent, setlists, and corrupt records", async () => {
  const storage = await openStorage({ indexedDB: undefined, localStorage: undefined });
  await storage.put("songs", "broken", { id: "broken", song: { id: "different" } });
  const builtin = makeSong("builtin", { source: "builtin", createdAt: 0, updatedAt: 0 });
  const repo = createRepo(storage);
  const init = await repo.init([builtin]);
  assert.ok(init.warnings.some((warning) => warning.includes("corrupt")));

  await repo.save({ ...builtin, key: "D" });
  assert.equal(repo.status("builtin").edited, true);
  assert.equal(repo.get("builtin").key, "D");
  await repo.revert("builtin");
  assert.equal(repo.status("builtin").edited, false);
  assert.equal(repo.get("builtin").key, "C");

  await repo.trash("builtin");
  assert.equal(repo.get("builtin"), null);
  await repo.restore("builtin");
  assert.ok(repo.get("builtin"));
  await repo.purge("builtin");
  assert.equal(repo.status("builtin").hidden, true);
  assert.equal(repo.get("builtin"), null);
  assert.equal(await repo.restoreHidden(), 1);
  assert.ok(repo.get("builtin"));

  for (let i = 0; i < 7; i++) await repo.save(makeSong(`user-${i}`));
  assert.equal(await repo.toggleFav("user-0"), true);
  assert.equal(repo.isFav("user-0"), true);
  for (let i = 0; i < 7; i++) await repo.touch(`user-${i}`);
  assert.equal(repo.recent().length, 6);
  assert.equal(repo.recent()[0].id, "user-6");

  const setlist = await repo.saveSetlist({ id: "gig", name: "Friday", songIds: ["user-0", "missing"] });
  assert.deepEqual(setlist.songIds, ["user-0"]);
  assert.equal(repo.getSetlist("gig").name, "Friday");
  await repo.deleteSetlist("gig");
  assert.equal(repo.getSetlist("gig"), null);

  await repo.purge("user-0");
  assert.equal(repo.get("user-0"), null);
  assert.equal(repo.list().some((song) => song.id === "user-0"), false);
});

test("repository migration runs once and exposes warnings", async () => {
  const storage = await openStorage({ indexedDB: undefined, localStorage: undefined });
  const repo = createRepo(storage);
  let reads = 0;
  const migration = await repo.init([], {
    v1GetItem(key) {
      reads++;
      if (key === "songbook.custom.v1") return "[]";
      return null;
    }
  });
  assert.deepEqual(migration.warnings, []);
  assert.equal(reads, 7);
  const another = createRepo(storage);
  await another.init([], { v1GetItem() { throw new Error("should not migrate twice"); } });
});

test("same-content builtin saves and library round trips do not create records", async () => {
  const storage = await openStorage({ indexedDB: undefined, localStorage: undefined });
  const builtin = makeSong("unchanged", { source: "builtin", createdAt: 0, updatedAt: 0 });
  const repo = createRepo(storage);
  await repo.init([builtin]);
  const unchanged = validateSong({ ...builtin, rows: [{ ...builtin.rows[0] }] }).song;
  await repo.save(unchanged);
  assert.equal(repo.status("unchanged").edited, false);
  assert.equal(await storage.get("songs", "unchanged"), null);
  const exported = await repo.exportAll();
  assert.deepEqual(exported.songs, []);
  await repo.importAll(exported, "replace");
  assert.deepEqual(await storage.getAll("songs"), []);
});

test("older built-in overrides inherit inline lyrics from the catalogue", async () => {
  const storage = await openStorage({ indexedDB: undefined, localStorage: undefined });
  const builtin = makeSong("lyrics-song", { source: "builtin", lyrics: "Verse line", createdAt: 0, updatedAt: 0 });
  await storage.put("songs", builtin.id, {
    id: builtin.id,
    song: { ...builtin, lyrics: undefined, hasLyrics: true },
    trashedAt: null
  });
  const repo = createRepo(storage);
  await repo.init([builtin]);

  assert.equal(repo.get(builtin.id).lyrics, builtin.lyrics);
  assert.equal(repo.status(builtin.id).edited, false);
});

test("Gemini key persists only when remembered and remains available for the session", async () => {
  const storage = await openStorage({ indexedDB: undefined, localStorage: undefined });
  const repo = createRepo(storage);
  await repo.init([]);
  await repo.setPrefs({ ai: { key: "temporary-secret", model: "flash" } });
  assert.equal(repo.getPrefs().ai.key, "temporary-secret");
  assert.equal((await storage.get("kv", "prefs")).ai.key, undefined);

  await repo.setPrefs({ ai: { keyRemembered: true } });
  assert.equal((await storage.get("kv", "prefs")).ai.key, "temporary-secret");
  await repo.setPrefs({ ai: { keyRemembered: false } });
  assert.equal((await storage.get("kv", "prefs")).ai.key, undefined);
  assert.equal(repo.getPrefs().ai.key, "temporary-secret");
});

test("provider consent can be revoked with a false preference value", async () => {
  const storage = await openStorage({ indexedDB: undefined, localStorage: undefined });
  const repo = createRepo(storage);
  await repo.init([]);
  await repo.setPrefs({ ai: { consent: { pollinations: true } } });
  await repo.setPrefs({ ai: { consent: { pollinations: false } } });
  assert.equal(repo.getPrefs().ai.consent.pollinations, false);
  assert.equal((await storage.get("kv", "prefs")).ai.consent.pollinations, false);
});
