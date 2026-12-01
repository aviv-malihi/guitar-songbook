import { normalizeSong, validateSong } from "./song.js";

const MAX_BYTES = 5 * 1024 * 1024;
const PROVIDER_IDS = new Set(["gemini", "pollinations", "puter"]);
const withoutAiKey = (value) => {
  if (Array.isArray(value)) return value.map(withoutAiKey);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [
    key,
    key === "ai" && child && typeof child === "object" && !Array.isArray(child)
      ? withoutAiKey(Object.fromEntries(Object.entries(child).filter(([name]) => name !== "key")))
      : withoutAiKey(child)
  ]));
};
const safePrefs = (prefs) => {
  if (!prefs || typeof prefs !== "object" || Array.isArray(prefs)) return {};
  const result = {};
  if (["system", "light", "dark"].includes(prefs.theme)) result.theme = prefs.theme;
  if (["original", "easy", "both"].includes(prefs.displayMode)) result.displayMode = prefs.displayMode;
  if (Array.isArray(prefs.recent)) result.recent = uniq(prefs.recent).slice(0, 6);
  if (typeof prefs.sound === "boolean") result.sound = prefs.sound;
  if (typeof prefs.lyricsOpen === "boolean") result.lyricsOpen = prefs.lyricsOpen;
  if (Number.isFinite(Number(prefs.stageFont))) result.stageFont = Math.max(12, Math.min(72, Number(prefs.stageFont)));
  if (Number.isFinite(Number(prefs.autoscrollSpeed))) result.autoscrollSpeed = Math.max(1, Math.min(10, Number(prefs.autoscrollSpeed)));
  if (prefs.transposeBySong && typeof prefs.transposeBySong === "object" && !Array.isArray(prefs.transposeBySong)) {
    result.transposeBySong = Object.fromEntries(Object.entries(prefs.transposeBySong)
      .filter(([, value]) => Number.isFinite(Number(value)))
      .map(([id, value]) => [id, Math.max(-11, Math.min(11, Math.trunc(Number(value))))]));
  }
  if (prefs.ai && typeof prefs.ai === "object" && !Array.isArray(prefs.ai)) {
    result.ai = {};
    if (Array.isArray(prefs.ai.providers)) {
      result.ai.providers = prefs.ai.providers.slice(0, 3).flatMap((provider) => {
        const id = typeof provider === "string" ? provider : provider?.id;
        if (!PROVIDER_IDS.has(id)) return [];
        return [typeof provider === "string" ? id : {
          id,
          ...(typeof provider.enabled === "boolean" ? { enabled: provider.enabled } : {}),
          ...(Number.isInteger(provider.order) ? { order: provider.order } : {})
        }];
      });
    }
    if (prefs.ai.consent && typeof prefs.ai.consent === "object" && !Array.isArray(prefs.ai.consent)) {
      result.ai.consent = Object.fromEntries(Object.entries(prefs.ai.consent)
        .filter(([id, enabled]) => PROVIDER_IDS.has(id) && enabled === true));
    }
    if (typeof prefs.ai.model === "string") result.ai.model = prefs.ai.model.slice(0, 80);
    if (typeof prefs.ai.keyRemembered === "boolean") result.ai.keyRemembered = prefs.ai.keyRemembered;
  }
  return withoutAiKey(result);
};
const uniq = (values) => [...new Set((Array.isArray(values) ? values : []).filter((v) => typeof v === "string"))];
const mapById = (values) => new Map((values || []).filter((x) => x && x.id).map((x) => [x.id, x]));

export function buildExport(state = {}) {
  const prefs = structuredClone(state.prefs || {});
  if (prefs.ai && typeof prefs.ai === "object") delete prefs.ai.key;
  return {
    format: "songbook-export",
    version: 1,
    exportedAt: Number(state.exportedAt) || Date.now(),
    songs: (state.songs || []).map((song) => normalizeSong(song)),
    trash: uniq(state.trash),
    hidden: uniq(state.hidden),
    favorites: uniq(state.favorites),
    setlists: structuredClone(state.setlists || []),
    transpose: { ...(state.transpose || {}) },
    prefs: safePrefs(prefs)
  };
}

export function parseImport(input, byteLength) {
  let payload;
  let size = byteLength;
  if (typeof input === "string") {
    size ??= new TextEncoder().encode(input).byteLength;
    if (size > MAX_BYTES) throw new Error("Import file exceeds the 5 MB limit.");
    try {
      payload = JSON.parse(input);
    } catch {
      throw new Error("Import file is not valid JSON.");
    }
  } else {
    payload = input;
    size ??= new TextEncoder().encode(JSON.stringify(input ?? null)).byteLength;
    if (size > MAX_BYTES) throw new Error("Import file exceeds the 5 MB limit.");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || payload.format !== "songbook-export") {
    throw new Error("This is not a Songbook export file.");
  }
  if (!Array.isArray(payload.songs)) throw new Error("The export does not contain a songs list.");
  const songs = [];
  const invalid = [];
  const seen = new Set();
  for (const item of payload.songs) {
    const result = validateSong(item);
    const id = item?.id || result.song.id;
    if (result.errors.length || seen.has(id)) {
      invalid.push({ id, title: item?.name || item?.title || "", errors: result.errors.map((error) => error.msg) });
      continue;
    }
    seen.add(id);
    songs.push(result.song);
  }
  const ids = new Set(songs.map((song) => song.id));
  const setlists = [];
  for (const item of Array.isArray(payload.setlists) ? payload.setlists : []) {
    if (!item || typeof item !== "object" || typeof item.id !== "string" || item.id.length > 128 ||
      typeof item.name !== "string" || !Array.isArray(item.songIds)) continue;
    setlists.push({
      id: item.id,
      name: item.name.slice(0, 100),
      songIds: uniq(item.songIds).filter((id) => id.length <= 128),
      createdAt: Number(item.createdAt) || 0,
      updatedAt: Number(item.updatedAt) || 0
    });
  }
  const transpose = {};
  if (payload.transpose && typeof payload.transpose === "object" && !Array.isArray(payload.transpose)) {
    for (const [id, value] of Object.entries(payload.transpose)) {
      const n = Number(value);
      if (id.length <= 128 && Number.isInteger(n)) transpose[id] = Math.max(-11, Math.min(11, n));
    }
  }
  return {
    format: "songbook-export",
    version: 1,
    exportedAt: Number(payload.exportedAt) || 0,
    songs,
    trash: uniq(payload.trash),
    hidden: uniq(payload.hidden),
    favorites: uniq(payload.favorites),
    setlists,
    transpose,
    prefs: safePrefs(payload.prefs),
    invalid
  };
}

export function planMerge(local = {}, incoming = {}, mode = "merge") {
  if (!["merge", "replace"].includes(mode)) throw new Error("Import mode must be merge or replace.");
  const localSongs = mapById(local.songs);
  const incomingSongs = mapById(incoming.songs);
  const chosen = new Map();
  const report = { added: 0, updated: 0, skipped: 0, invalid: incoming.invalid?.length || 0 };
  if (mode === "replace") {
    for (const [id, song] of incomingSongs) {
      chosen.set(id, song);
      if (localSongs.has(id)) report.updated++;
      else report.added++;
    }
  } else {
    for (const [id, song] of localSongs) chosen.set(id, song);
    for (const [id, song] of incomingSongs) {
      const current = localSongs.get(id);
      if (!current) {
        chosen.set(id, song);
        report.added++;
      } else if (Number(song.updatedAt || 0) > Number(current.updatedAt || 0)) {
        chosen.set(id, song);
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }
  const localLists = mapById(local.setlists);
  const incomingLists = mapById(incoming.setlists);
  const setlists = new Map(mode === "replace" ? [] : localLists);
  for (const [id, list] of incomingLists) {
    const old = setlists.get(id);
    if (!old || mode === "replace" || Number(list.updatedAt || 0) > Number(old.updatedAt || 0)) setlists.set(id, list);
  }
  const knownIds = new Set([...chosen.keys(), ...(local.knownIds || [])]);
  const filterKnown = (values) => local.knownIds
    ? values.filter((id) => knownIds.has(id))
    : values;
  const localTranspose = local.transpose || {};
  const incomingTranspose = incoming.transpose || {};
  const transpose = Object.fromEntries([...knownIds].flatMap((id) => {
    if (mode === "merge" && Object.hasOwn(localTranspose, id)) return [[id, localTranspose[id]]];
    return Object.hasOwn(incomingTranspose, id) ? [[id, incomingTranspose[id]]] : [];
  }));
  const prefs = mode === "replace" ? safePrefs(incoming.prefs) : structuredClone(local.prefs || {});
  if (mode === "replace" && typeof local.prefs?.ai?.key === "string" && local.prefs.ai.key) {
    prefs.ai = { ...(prefs.ai || {}), key: local.prefs.ai.key };
  }
  const result = {
    format: "songbook-export",
    version: 1,
    exportedAt: incoming.exportedAt || Date.now(),
    songs: [...chosen.values()],
    trash: filterKnown(mode === "replace" ? uniq(incoming.trash) : uniq([...(local.trash || []), ...(incoming.trash || [])])),
    hidden: filterKnown(mode === "replace" ? uniq(incoming.hidden) : uniq([...(local.hidden || []), ...(incoming.hidden || [])])),
    favorites: filterKnown(mode === "replace" ? uniq(incoming.favorites) : uniq([...(local.favorites || []), ...(incoming.favorites || [])])),
    setlists: [...setlists.values()].map((list) => ({
      ...list,
      songIds: filterKnown(uniq(list.songIds))
    })),
    transpose,
    prefs,
    invalid: incoming.invalid || []
  };
  return { result, report };
}
