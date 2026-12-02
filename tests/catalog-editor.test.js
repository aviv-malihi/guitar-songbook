import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  bumpAppVersion,
  CatalogEditorError,
  parseCatalog,
  prepareSongCreate,
  prepareSongUpdate,
  serializeCatalog
} from "../tools/catalog-editor/catalog.mjs";
import { normalizeClientLogEntry } from "../tools/catalog-editor/server.mjs";

const catalog = JSON.parse(await readFile(new URL("../data/songs.json", import.meta.url), "utf8"));

function newSong(id = "") {
  return {
    id,
    category: "english",
    artist: "Sample Artist",
    name: "New Tune",
    key: "C",
    tuning: "Standard",
    bpm: 100,
    time: "4/4",
    strum: "↓ ↓ ↑ ↑ (D D U U)",
    layout: "open",
    rows: [{ section: "Verse", original: "C - G", pentatonic: "—" }],
    source: "builtin",
    createdAt: 0,
    updatedAt: 0
  };
}

test("catalogue editor updates only the selected song and preserves its fields", () => {
  const original = catalog.songs[0];
  const otherSong = catalog.songs[1];
  const candidate = {
    ...original,
    name: `${original.name} (edited)`,
    lyrics: "Line one\nLine two",
    tabs: "Riff\n    e|--2--|",
    rows: original.rows.map((row) => ({ ...row }))
  };
  const updated = prepareSongUpdate(serializeCatalog(catalog), original.id, candidate);

  assert.equal(updated.song.name, candidate.name);
  assert.equal(updated.song.lyrics, candidate.lyrics);
  assert.equal(updated.song.tabs, candidate.tabs);
  assert.equal(updated.catalog.songs[0].id, original.id);
  assert.deepEqual(updated.catalog.songs[1], otherSong);
  assert.equal(updated.catalog.songs.length, catalog.songs.length);
});

test("catalogue editor creates songs and generates unique IDs when blank", () => {
  const originalCount = catalog.songs.length;
  const first = prepareSongCreate(serializeCatalog(catalog), newSong());
  assert.equal(first.song.id, "sample-artist-new-tune");
  assert.equal(first.catalog.songs.length, originalCount + 1);
  assert.deepEqual(first.catalog.songs[first.catalog.songs.length - 1], first.song);
  assert.equal(catalog.songs.length, originalCount);

  const second = prepareSongCreate(serializeCatalog(first.catalog), newSong());
  assert.equal(second.song.id, "sample-artist-new-tune-2");
});

test("catalogue editor rejects duplicate IDs and invalid new songs", () => {
  assert.throws(
    () => prepareSongCreate(serializeCatalog(catalog), newSong(catalog.songs[0].id)),
    (error) => error.status === 422 && error.details.errors.some((item) => item.field === "id")
  );
  assert.throws(
    () => prepareSongCreate(serializeCatalog(catalog), { ...newSong(), name: "" }),
    (error) => error.status === 422 && error.details.errors.some((item) => item.field === "name")
  );
});

test("catalogue editor rejects missing songs, duplicate IDs, and invalid song fields", () => {
  const original = catalog.songs[0];
  assert.throws(() => prepareSongUpdate(serializeCatalog(catalog), "missing-song", original), CatalogEditorError);

  assert.throws(
    () => prepareSongUpdate(serializeCatalog(catalog), original.id, { ...original, id: catalog.songs[1].id }),
    (error) => error.status === 422 && error.details.errors.some((item) => item.field === "id")
  );
  assert.throws(
    () => prepareSongUpdate(serializeCatalog(catalog), original.id, { ...original, key: "not-a-key" }),
    (error) => error.status === 422 && error.details.errors.some((item) => item.field === "key")
  );
});

test("catalogue editor increments matching app and service-worker patch versions", () => {
  const bumped = bumpAppVersion(
    'export const APP_VERSION = "2.2.11";\n',
    'const VERSION = "2.2.11";\nconst CACHE = `songbook-${VERSION}`;\n'
  );

  assert.equal(bumped.version, "2.2.12");
  assert.match(bumped.configText, /APP_VERSION = "2\.2\.12"/);
  assert.match(bumped.serviceWorkerText, /VERSION = "2\.2\.12"/);
  assert.throws(
    () => bumpAppVersion('export const APP_VERSION = "1.0.0";', 'const VERSION = "1.0.1";'),
    (error) => error.status === 409
  );
});

test("catalogue editor rejects duplicate IDs in source data", () => {
  const duplicate = { ...catalog, songs: [...catalog.songs, catalog.songs[0]] };
  assert.throws(() => parseCatalog(JSON.stringify(duplicate)), CatalogEditorError);
});

test("catalogue editor accepts bounded diagnostic entries and redacts credentials", () => {
  const entry = normalizeClientLogEntry({
    timestamp: "2026-12-02T10:00:00.000Z",
    level: "warn",
    msg: "Save warning",
    function: "saveSong",
    file: "tools/catalog-editor/public/app.js",
    line: 42,
    context: { songId: "song-one", token: "secret-value" }
  });

  assert.equal(entry.context.token, "[REDACTED]");
  assert.equal(entry.line, 42);
  assert.throws(
    () => normalizeClientLogEntry({ ...entry, level: "fatal" }),
    (error) => error.status === 400
  );
});
