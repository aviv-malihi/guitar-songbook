import { buildExport, parseImport, planMerge } from "../core/backup.js";
import { fromV1 } from "../core/migrate-v1.js";
import { newId, normalizeSong, sameContent } from "../core/song.js";

const clone = (value) => structuredClone(value);
const clampTranspose = (n) => Math.max(-11, Math.min(11, Math.trunc(Number(n) || 0)));
const deepMerge = (base, patch) => {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return clone(patch);
  const result = { ...(base && typeof base === "object" && !Array.isArray(base) ? base : {}) };
  for (const [key, value] of Object.entries(patch)) {
    result[key] = value && typeof value === "object" && !Array.isArray(value)
      ? deepMerge(result[key], value)
      : clone(value);
  }
  return result;
};

export function createRepo(storage) {
  const builtins = new Map();
  const records = new Map();
  const setlists = new Map();
  const listeners = new Set();
  const state = { prefs: {}, favorites: [], recent: [], transpose: {} };
  let sessionGeminiKey = "";
  const warnings = [];
  let initialized = false;
  const emit = (detail) => listeners.forEach((listener) => listener(detail));
  const putRecord = async (id, record) => {
    const value = { id, ...record };
    await storage.put("songs", id, value);
    records.set(id, value);
  };
  const writeKV = async (key, value) => {
    await storage.put("kv", key, clone(value));
    state[key] = clone(value);
  };
  const persistedPrefs = (prefs) => {
    const result = clone(prefs || {});
    if (!result.ai || typeof result.ai !== "object") return result;
    if (result.ai.keyRemembered === true) {
      if (sessionGeminiKey) result.ai.key = sessionGeminiKey;
      else delete result.ai.key;
    } else {
      delete result.ai.key;
    }
    return result;
  };
  const withBuiltinLyrics = (song) => {
    if (!song) return song;
    const resolved = { ...song };
    delete resolved.hasLyrics;
    if (!resolved.lyrics) {
      const lyrics = builtins.get(song.id)?.lyrics;
      if (lyrics) resolved.lyrics = lyrics;
    }
    return resolved;
  };
  const resolve = (id) => {
    const record = records.get(id);
    return withBuiltinLyrics(record?.song || builtins.get(id) || null);
  };
  const allSongs = () => {
    const ids = new Set([...builtins.keys(), ...records.keys()]);
    return [...ids].map(resolve).filter(Boolean);
  };
  const persistRecord = (id, record) => putRecord(id, record);

  async function init(catalog, { v1GetItem } = {}) {
    if (initialized) return { warnings: [...warnings] };
    for (const item of catalog || []) {
      if (item?.id) builtins.set(item.id, normalizeSong({ ...item, source: "builtin" }));
    }
    const [songValues, listValues] = await Promise.all([storage.getAll("songs"), storage.getAll("setlists")]);
    for (const value of songValues) {
      if (!value || typeof value.id !== "string" || !value.song || value.song.id !== value.id) {
        warnings.push("Skipped a corrupt saved song record.");
        continue;
      }
      records.set(value.id, value);
    }
    for (const value of listValues) {
      if (!value || typeof value.id !== "string" || typeof value.name !== "string" || !Array.isArray(value.songIds)) {
        warnings.push("Skipped a corrupt setlist record.");
        continue;
      }
      setlists.set(value.id, value);
    }
    for (const key of ["prefs", "favorites", "recent", "transpose", "meta"]) {
      const value = await storage.get("kv", key);
      if (value !== null && value !== undefined) state[key] = value;
    }
    state.prefs ||= {};
    if (typeof state.prefs.ai?.key === "string") {
      sessionGeminiKey = state.prefs.ai.key;
      if (state.prefs.ai.keyRemembered !== true) {
        delete state.prefs.ai.key;
        await storage.put("kv", "prefs", state.prefs);
      }
    }
    state.favorites = Array.isArray(state.favorites) ? state.favorites : [];
    state.recent = Array.isArray(state.recent) ? state.recent.slice(0, 6) : [];
    state.transpose = state.transpose && typeof state.transpose === "object" ? state.transpose : {};
    const meta = state.meta || {};
    if (!meta.migratedV1 && typeof v1GetItem === "function") {
      const migration = fromV1(v1GetItem);
      warnings.push(...migration.warnings);
      for (const song of migration.songs) {
        if (!records.has(song.id) && !builtins.has(song.id)) {
          await persistRecord(song.id, { song, trashedAt: null });
        }
      }
      for (const id of migration.trashIds) {
        const builtin = builtins.get(id);
        if (builtin) await persistRecord(id, { song: records.get(id)?.song || builtin, trashedAt: Date.now() });
        else if (records.has(id)) await persistRecord(id, { ...records.get(id), trashedAt: Date.now() });
      }
      if (Object.keys(migration.transpose).length) state.transpose = { ...state.transpose, ...migration.transpose };
      if (Object.keys(migration.prefs).length) {
        state.prefs = deepMerge(state.prefs, migration.prefs);
        if (typeof migration.prefs.ai?.key === "string") sessionGeminiKey = migration.prefs.ai.key;
        state.prefs = persistedPrefs(state.prefs);
      }
      await Promise.all([
        storage.put("kv", "transpose", state.transpose),
        storage.put("kv", "prefs", state.prefs),
        storage.put("kv", "meta", { ...meta, schema: 1, migratedV1: true })
      ]);
      state.meta = { ...meta, schema: 1, migratedV1: true };
    } else if (!meta.migratedV1) {
      await storage.put("kv", "meta", { ...meta, schema: 1, migratedV1: true });
      state.meta = { ...meta, schema: 1, migratedV1: true };
    }
    initialized = true;
    return { warnings: [...warnings] };
  }

  function list({ includeTrashed = false } = {}) {
    return allSongs().filter((song) => {
      const record = records.get(song.id);
      return !record?.hidden && (includeTrashed || !record?.trashedAt);
    });
  }

  function get(id) {
    const record = records.get(id);
    return record?.hidden || record?.trashedAt ? null : resolve(id);
  }

  function status(id) {
    const builtin = builtins.has(id);
    const record = records.get(id);
    const song = resolve(id);
    return {
      builtin,
      edited: Boolean(builtin && record?.song && !sameContent(song, builtins.get(id))),
      trashed: Boolean(record?.trashedAt),
      hidden: Boolean(record?.hidden),
      exists: Boolean(song)
    };
  }

  async function save(input) {
    const incoming = normalizeSong(input);
    if (!incoming.id) throw new Error("Song ID is required.");
    const old = resolve(incoming.id);
    const now = Date.now();
    const song = {
      ...incoming,
      source: builtins.has(incoming.id) ? "builtin" : (incoming.source === "ai" ? "ai" : "user"),
      createdAt: old?.createdAt ?? incoming.createdAt ?? now,
      updatedAt: now
    };
    const record = records.get(song.id);
    if (builtins.has(song.id) && sameContent(song, builtins.get(song.id)) && !record?.trashedAt && !record?.hidden) {
      await storage.del("songs", song.id);
      records.delete(song.id);
      emit({ type: "save", id: song.id });
      return song;
    }
    await persistRecord(song.id, { song, trashedAt: record?.trashedAt || null, ...(record?.hidden ? { hidden: true } : {}) });
    emit({ type: "save", id: song.id });
    return song;
  }

  async function trash(id) {
    const song = resolve(id);
    if (!song) return false;
    await persistRecord(id, { ...(records.get(id) || {}), song, trashedAt: Date.now(), ...(records.get(id)?.hidden ? { hidden: true } : {}) });
    emit({ type: "trash", id });
    return true;
  }

  async function restore(id) {
    const record = records.get(id);
    if (!record?.trashedAt) return false;
    const next = { ...record, trashedAt: null };
    if (!next.hidden && sameContent(next.song, builtins.get(id))) {
      await storage.del("songs", id);
      records.delete(id);
    } else {
      await persistRecord(id, next);
    }
    emit({ type: "restore", id });
    return true;
  }

  async function purge(id) {
    if (builtins.has(id)) {
      await persistRecord(id, { song: builtins.get(id), trashedAt: null, hidden: true });
    } else {
      await storage.del("songs", id);
      records.delete(id);
    }
    state.favorites = state.favorites.filter((x) => x !== id);
    state.recent = state.recent.filter((x) => x !== id);
    delete state.transpose[id];
    await Promise.all([storage.put("kv", "favorites", state.favorites), storage.put("kv", "recent", state.recent), storage.put("kv", "transpose", state.transpose)]);
    emit({ type: "purge", id });
    return true;
  }

  async function restoreHidden() {
    let restored = 0;
    for (const [id, record] of [...records]) {
      if (!record.hidden || !builtins.has(id)) continue;
      restored++;
      if (!record.trashedAt && sameContent(record.song, builtins.get(id))) {
        await storage.del("songs", id);
        records.delete(id);
      } else {
        const next = { ...record };
        delete next.hidden;
        await persistRecord(id, next);
      }
    }
    if (restored) emit({ type: "restoreHidden", count: restored });
    return restored;
  }

  async function revert(id) {
    if (!builtins.has(id)) return false;
    const current = records.get(id);
    if (!current) return false;
    if (current.trashedAt || current.hidden) {
      await persistRecord(id, { song: builtins.get(id), trashedAt: current.trashedAt || null, ...(current.hidden ? { hidden: true } : {}) });
    } else {
      await storage.del("songs", id);
      records.delete(id);
    }
    emit({ type: "revert", id });
    return true;
  }

  async function duplicate(id) {
    const source = get(id);
    if (!source) return null;
    const copy = normalizeSong({ ...source, id: "", source: "user", verified: true, createdAt: Date.now(), updatedAt: 0 });
    copy.id = newId(`${copy.artist} ${copy.name}`, new Set([...builtins.keys(), ...records.keys()]));
    return save(copy);
  }

  function isFav(id) {
    return state.favorites.includes(id);
  }

  async function toggleFav(id) {
    if (!get(id)) return false;
    state.favorites = isFav(id) ? state.favorites.filter((x) => x !== id) : [...state.favorites, id];
    await storage.put("kv", "favorites", state.favorites);
    emit({ type: "favorite", id });
    return isFav(id);
  }

  async function touch(id) {
    if (!get(id)) return;
    state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 6);
    await storage.put("kv", "recent", state.recent);
    emit({ type: "recent", id });
  }

  function recent() {
    return state.recent.map(get).filter(Boolean);
  }

  function getTranspose(id) {
    return clampTranspose(state.transpose[id] || 0);
  }

  async function setTranspose(id, value) {
    state.transpose[id] = clampTranspose(value);
    await storage.put("kv", "transpose", state.transpose);
    emit({ type: "transpose", id });
    return state.transpose[id];
  }

  function listSetlists() {
    return [...setlists.values()].map(clone);
  }

  function getSetlist(id) {
    return setlists.has(id) ? clone(setlists.get(id)) : null;
  }

  async function saveSetlist(input) {
    const now = Date.now();
    const existing = setlists.get(input.id);
    const list = {
      id: input.id,
      name: String(input.name || "").trim().slice(0, 100),
      songIds: [...new Set((input.songIds || []).filter((id) => Boolean(get(id))))],
      createdAt: existing?.createdAt || input.createdAt || now,
      updatedAt: now
    };
    if (!list.id || !list.name) throw new Error("Setlist ID and name are required.");
    await storage.put("setlists", list.id, list);
    setlists.set(list.id, list);
    emit({ type: "setlist", id: list.id });
    return clone(list);
  }

  async function deleteSetlist(id) {
    await storage.del("setlists", id);
    setlists.delete(id);
    emit({ type: "setlistDelete", id });
  }

  function getPrefs() {
    const prefs = clone(state.prefs || {});
    if (sessionGeminiKey) {
      prefs.ai ||= {};
      prefs.ai.key = sessionGeminiKey;
    }
    return prefs;
  }

  async function setPrefs(patch) {
    if (typeof patch?.ai?.key === "string") sessionGeminiKey = patch.ai.key;
    state.prefs = persistedPrefs(deepMerge(state.prefs, patch));
    await storage.put("kv", "prefs", state.prefs);
    emit({ type: "prefs" });
    return getPrefs();
  }

  async function exportAll() {
    const songs = [...records.values()].map((record) => resolve(record.id)).filter(Boolean);
    return buildExport({
      songs,
      trash: [...records.values()].filter((record) => record.trashedAt).map((record) => record.id),
      hidden: [...records.values()].filter((record) => record.hidden).map((record) => record.id),
      favorites: state.favorites,
      setlists: listSetlists(),
      transpose: state.transpose,
      prefs: state.prefs
    });
  }

  async function importAll(input, mode = "merge") {
    const incoming = parseImport(input);
    const local = await exportAll();
    local.prefs = getPrefs();
    local.knownIds = [...builtins.keys()];
    const { result, report } = planMerge(local, incoming, mode);
    if (mode === "replace") {
      await Promise.all(["songs", "setlists"].map((store) => storage.clear(store)));
      records.clear();
      setlists.clear();
    }
    const trashed = new Set(result.trash);
    const hidden = new Set(result.hidden);
    const mergedSongs = new Map(result.songs.map((song) => [song.id, withBuiltinLyrics(song)]));
    for (const [id, song] of mergedSongs) {
      const builtin = builtins.get(id);
      const needsRecord = !builtin || !sameContent(song, builtin) || trashed.has(id) || hidden.has(id);
      if (needsRecord) await persistRecord(id, { song, trashedAt: trashed.has(id) ? Date.now() : null, ...(hidden.has(id) ? { hidden: true } : {}) });
      else {
        await storage.del("songs", id);
        records.delete(id);
      }
    }
    for (const id of hidden) {
      if (builtins.has(id) && !records.has(id)) await persistRecord(id, { song: builtins.get(id), trashedAt: null, hidden: true });
    }
    for (const id of trashed) {
      if (builtins.has(id) && !records.has(id)) await persistRecord(id, { song: builtins.get(id), trashedAt: Date.now() });
    }
    for (const id of [...records.keys()]) {
      if (!mergedSongs.has(id) && !builtins.has(id)) {
        await storage.del("songs", id);
        records.delete(id);
      }
    }
    for (const list of result.setlists) {
      await storage.put("setlists", list.id, list);
      setlists.set(list.id, list);
    }
    state.favorites = result.favorites;
    state.transpose = result.transpose;
    if (mode === "replace") {
      if (typeof result.prefs.ai?.key === "string") sessionGeminiKey = result.prefs.ai.key;
      state.prefs = persistedPrefs(result.prefs);
    }
    await Promise.all([
      storage.put("kv", "favorites", state.favorites),
      storage.put("kv", "transpose", state.transpose),
      storage.put("kv", "prefs", state.prefs)
    ]);
    emit({ type: "import", mode });
    return report;
  }

  async function resetAll() {
    await Promise.all(["songs", "setlists", "kv"].map((store) => storage.clear(store)));
    records.clear();
    setlists.clear();
    state.prefs = {};
    state.favorites = [];
    state.recent = [];
    state.transpose = {};
    state.meta = { schema: 1, migratedV1: true };
    sessionGeminiKey = "";
    await storage.put("kv", "meta", state.meta);
    emit({ type: "reset" });
  }

  return {
    init, list, get, status, save, trash, restore, purge, restoreHidden, revert, duplicate,
    isFav, toggleFav, touch, recent, getTranspose, setTranspose,
    listSetlists, getSetlist, saveSetlist, deleteSetlist, getPrefs, setPrefs, exportAll, importAll, resetAll,
    on(event, fn) {
      if (event !== "change" || typeof fn !== "function") return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    get warnings() { return [...warnings]; }
  };
}
