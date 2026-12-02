import { slugify, validateSong } from "../../js/core/song.js";

const SONG_FIELDS = new Set([
  "id", "category", "artist", "name", "key", "tuning", "bpm", "time", "strum",
  "layout", "easyKey", "altHeader", "stdHeader", "rows", "source", "aiProvider",
  "verified", "createdAt", "updatedAt", "capo", "notes", "videoUrl", "backingUrl", "lyrics", "tabs"
]);
const ROW_FIELDS = new Set(["section", "original", "easy", "standard", "pentatonic"]);

export class CatalogEditorError extends Error {
  constructor(message, status = 400, details = undefined) {
    super(message);
    this.name = "CatalogEditorError";
    this.status = status;
    this.details = details;
  }
}

export function parseCatalog(text) {
  let catalog;
  try {
    catalog = JSON.parse(text);
  } catch {
    throw new CatalogEditorError("The song catalogue is not valid JSON.", 500);
  }
  if (catalog?.format !== "songbook-catalog" || !Array.isArray(catalog.songs)) {
    throw new CatalogEditorError("The file is not a Songbook catalogue.", 500);
  }
  const ids = new Set();
  for (const song of catalog.songs) {
    if (!song?.id || ids.has(song.id)) {
      throw new CatalogEditorError("The catalogue contains a missing or duplicate song ID.", 500);
    }
    ids.add(song.id);
  }
  return catalog;
}

export function serializeCatalog(catalog) {
  return `${JSON.stringify(catalog, null, 1)}\n`;
}

function prepareSong(candidate, existingIds) {
  const result = validateSong(candidate, { existingIds });
  if (result.errors.length) {
    throw new CatalogEditorError("Fix the song validation errors before saving.", 422, {
      errors: result.errors,
      warnings: result.warnings
    });
  }
  if (existingIds.includes(result.song.id)) {
    throw new CatalogEditorError("That song ID is already in use.", 422, {
      errors: [{ field: "id", msg: "Choose a unique song ID." }],
      warnings: result.warnings
    });
  }

  const extraSongFields = Object.fromEntries(
    Object.entries(candidate).filter(([field]) => !SONG_FIELDS.has(field))
  );
  const rows = result.song.rows.map((row, index) => {
    const candidateRow = candidate.rows[index] || {};
    const extraRowFields = Object.fromEntries(
      Object.entries(candidateRow).filter(([field]) => !ROW_FIELDS.has(field))
    );
    const normalized = { ...extraRowFields, ...row };
    for (const field of ["easy", "standard"]) {
      if (candidateRow[field] !== undefined && String(candidateRow[field]).trim()) {
        normalized[field] = String(candidateRow[field]).trim();
      }
    }
    return normalized;
  });
  const song = { ...extraSongFields, ...result.song, rows };
  return { song, warnings: result.warnings };
}

export function prepareSongUpdate(catalogText, originalId, candidate) {
  const catalog = parseCatalog(catalogText);
  const index = catalog.songs.findIndex((song) => song.id === originalId);
  if (index < 0) throw new CatalogEditorError("That song no longer exists in the catalogue.", 409);
  if (!String(candidate?.id || "").trim()) {
    throw new CatalogEditorError("Song ID is required.", 422, {
      errors: [{ field: "id", msg: "Song ID is required." }],
      warnings: []
    });
  }

  const existingIds = catalog.songs.filter((song) => song.id !== originalId).map((song) => song.id);
  const prepared = prepareSong(candidate, existingIds);
  catalog.songs[index] = prepared.song;
  return { catalog, ...prepared };
}

export function prepareSongCreate(catalogText, candidate) {
  const catalog = parseCatalog(catalogText);
  const existingIds = catalog.songs.map((song) => song.id);
  const input = candidate && typeof candidate === "object" && !Array.isArray(candidate) ? candidate : {};
  const requestedId = String(input.id || "").trim();
  const baseId = slugify(`${input.artist || ""} ${input.name || ""}`) || "new-song";
  let id = requestedId || baseId;
  const existing = new Set(existingIds);
  let suffix = 2;
  while (!requestedId && existing.has(id)) id = `${baseId}-${suffix++}`;
  const prepared = prepareSong({ ...input, id }, existingIds);
  catalog.songs.push(prepared.song);
  return { catalog, ...prepared };
}

export function bumpAppVersion(configText, serviceWorkerText) {
  const configPattern = /(\bAPP_VERSION\s*=\s*")(\d+)\.(\d+)\.(\d+)(")/;
  const workerPattern = /(^const VERSION\s*=\s*")(\d+)\.(\d+)\.(\d+)(")/m;
  const configMatch = configText.match(configPattern);
  const workerMatch = serviceWorkerText.match(workerPattern);
  if (!configMatch || !workerMatch) {
    throw new CatalogEditorError("Could not find both app version declarations.", 500);
  }
  const configVersion = configMatch.slice(2, 5).join(".");
  const workerVersion = workerMatch.slice(2, 5).join(".");
  if (configVersion !== workerVersion) {
    throw new CatalogEditorError("The app and service-worker versions are already out of sync.", 409);
  }
  const nextVersion = `${configMatch[2]}.${configMatch[3]}.${Number(configMatch[4]) + 1}`;
  return {
    version: nextVersion,
    configText: configText.replace(configPattern, (_match, prefix, _major, _minor, _patch, suffix) => `${prefix}${nextVersion}${suffix}`),
    serviceWorkerText: serviceWorkerText.replace(workerPattern, (_match, prefix, _major, _minor, _patch, suffix) => `${prefix}${nextVersion}${suffix}`)
  };
}
