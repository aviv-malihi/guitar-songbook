import { normalizeSong, splitTitle, validateSong } from "./song.js";

const KEYS = {
  songs: "songbook.custom.v1",
  removed: "songbook.removed.v1",
  transpose: "songbook.transpose.v1",
  theme: "songbook.theme.v1",
  easy: "songbook.easy.v1",
  sound: "songbook.sound.v1",
  gemini: "songbook.gemini.v1"
};

export function fromV1(getItem) {
  const warnings = [];
  const read = (key, fallback, label) => {
    const value = getItem?.(key);
    if (value == null || value === "") return fallback;
    try {
      return JSON.parse(value);
    } catch {
      warnings.push(`Skipped corrupt v1 ${label}.`);
      return fallback;
    }
  };
  const rawSongs = read(KEYS.songs, [], "custom songs");
  const songs = [];
  if (Array.isArray(rawSongs)) {
    for (const raw of rawSongs) {
      if (!raw || typeof raw !== "object") {
        warnings.push("Skipped an invalid v1 custom song.");
        continue;
      }
      const split = splitTitle(raw.title || "");
      const result = validateSong({
        ...raw,
        artist: raw.artist || split.artist,
        name: raw.name || split.name,
        source: "ai",
        verified: false,
        createdAt: Date.now()
      });
      if (result.errors.length) {
        warnings.push(`Skipped v1 song “${raw.title || raw.name || "unknown"}”: ${result.errors[0].msg}`);
        continue;
      }
      songs.push(normalizeSong(result.song));
    }
  } else {
    warnings.push("Skipped corrupt v1 custom songs.");
  }
  const removed = read(KEYS.removed, [], "removed-song list");
  const transposeRaw = read(KEYS.transpose, {}, "transpose settings");
  const transpose = {};
  if (transposeRaw && typeof transposeRaw === "object" && !Array.isArray(transposeRaw)) {
    for (const [id, value] of Object.entries(transposeRaw)) {
      const n = Number(value);
      if (Number.isFinite(n)) transpose[id] = Math.max(-11, Math.min(11, Math.trunc(n)));
    }
  } else {
    warnings.push("Skipped invalid v1 transpose settings.");
  }
  const gemini = read(KEYS.gemini, {}, "Gemini settings");
  const prefs = {};
  const theme = getItem?.(KEYS.theme);
  if (theme !== null && theme !== undefined) prefs.theme = theme;
  prefs.displayMode = getItem?.(KEYS.easy) === "1" ? "easy" : "original";
  const sound = getItem?.(KEYS.sound);
  if (sound !== null && sound !== undefined) prefs.sound = sound === "1" || sound === "true";
  if (gemini && typeof gemini === "object" && !Array.isArray(gemini)) {
    prefs.ai = {};
    if (typeof gemini.model === "string") prefs.ai.model = gemini.model;
    if (gemini.remember === true && typeof gemini.key === "string") {
      prefs.ai.key = gemini.key;
      prefs.ai.keyRemembered = true;
    }
  }
  return {
    songs,
    trashIds: Array.isArray(removed) ? removed.filter((id) => typeof id === "string") : [],
    transpose,
    prefs,
    warnings
  };
}
