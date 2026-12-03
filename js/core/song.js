import { DEFAULT_STRUM } from "../config.js";
import { isChordToken, tokenize } from "./theory.js";
import { parseStrum } from "./strum.js";

const KEY_RE = /^[A-G][#b]?m?( \(Shapes\))?$/;
const clean = (value) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
const cleanProgression = (value) => typeof value === "string"
  ? value.replace(/\r\n?/g, "\n").split("\n").map((line) => line.replace(/[ \t]+/g, " ").trim()).filter(Boolean).join("\n")
  : "";
const idSet = (ids) => ids instanceof Set ? ids : new Set(ids || []);
const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);

function optionalYouTubeUrl(value, field, fail) {
  const url = String(value ?? "").trim();
  if (!url) return "";
  let valid = url.length <= 300;
  if (valid) {
    try {
      const parsed = new URL(url);
      valid = parsed.protocol === "https:" && YOUTUBE_HOSTS.has(parsed.hostname);
    } catch {
      valid = false;
    }
  }
  if (!valid) fail(field, "Use a YouTube link (https://…)");
  return url;
}

export function youtubeEmbedUrl(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    if (url.protocol !== "https:" || !YOUTUBE_HOSTS.has(url.hostname)) return "";
    const id = url.hostname === "youtu.be"
      ? url.pathname.split("/").filter(Boolean)[0]
      : url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1];
    return id && /^[\w-]{11}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : "";
  } catch {
    return "";
  }
}

export function titleOf(song) {
  return song?.artist ? `${song.artist} - ${song.name}` : (song?.name || "");
}

export function splitTitle(title) {
  const value = String(title ?? "");
  const at = value.indexOf(" - ");
  return at > 0 ? { artist: value.slice(0, at), name: value.slice(at + 3) } : { artist: "", name: value };
}

export function slugify(value) {
  return String(value ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
}

export function newId(title, existingIds = []) {
  const base = `u-${slugify(title) || Date.now().toString(36)}`;
  const ids = idSet(existingIds);
  let id;
  do {
    id = `${base}-${Math.random().toString(36).slice(2, 6).padEnd(4, "0")}`;
  } while (ids.has(id));
  return id;
}

export function normalizeSong(song = {}) {
  const { title, ...fields } = song;
  delete fields.hasLyrics;
  if (typeof fields.tabs === "string") fields.tabs = fields.tabs.replace(/\r\n?/g, "\n");
  else delete fields.tabs;
  const split = splitTitle(title);
  return {
    ...fields,
    source: ["builtin", "user", "ai"].includes(fields.source) ? fields.source : "user",
    artist: clean(song.artist ?? split.artist),
    name: clean(song.name ?? split.name),
    rows: Array.isArray(song.rows) ? song.rows.map((row = {}) => ({
      ...row,
      section: clean(row.section),
      original: cleanProgression(row.original),
      ...(row.easy !== undefined ? { easy: cleanProgression(row.easy) } : {}),
      ...(row.standard !== undefined ? { standard: cleanProgression(row.standard) } : {}),
      pentatonic: clean(row.pentatonic) || "—"
    })) : []
  };
}

export function sameContent(a = {}, b = {}) {
  const fields = [
    "id", "category", "artist", "name", "key", "tuning", "bpm", "time", "strum",
    "layout", "easyKey", "altHeader", "stdHeader", "capo", "notes", "videoUrl", "backingUrl", "lyrics", "tabs"
  ];
  if (fields.some((field) => a[field] !== b[field])) return false;
  const rowFields = ["section", "original", "easy", "standard", "pentatonic"];
  const rowsA = Array.isArray(a.rows) ? a.rows : [];
  const rowsB = Array.isArray(b.rows) ? b.rows : [];
  return rowsA.length === rowsB.length && rowsA.every((row, index) =>
    rowFields.every((field) => row?.[field] === rowsB[index]?.[field])
  );
}

export function validateSong(input, { existingIds = [] } = {}) {
  const errors = [];
  const warnings = [];
  const fail = (field, msg) => errors.push({ field, msg });
  const raw = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const split = splitTitle(raw.title);
  const artist = clean(raw.artist ?? split.artist);
  const name = clean(raw.name ?? split.name);
  const category = raw.category;
  const key = clean(raw.key);
  const layout = raw.layout;
  if (!["hebrew", "english"].includes(category)) fail("category", "Choose Hebrew or English.");
  if (artist.length > 80) fail("artist", "Artist must be 80 characters or fewer.");
  if (!name || name.length > 100) fail("name", "Song name must be 1–100 characters.");
  if (!KEY_RE.test(key)) fail("key", "The key is invalid.");
  const bpm = Math.round(Number(raw.bpm));
  if (!Number.isFinite(bpm) || bpm < 30 || bpm > 260) fail("bpm", "BPM must be between 30 and 260.");
  const time = clean(raw.time);
  if (time.length > 6 || !/^\d{1,2}\/\d{1,2}$/.test(time)) fail("time", "The time signature is invalid.");
  if (!["easy", "open", "alt"].includes(layout)) fail("layout", "The chart layout is invalid.");
  if (layout === "easy" && !KEY_RE.test(clean(raw.easyKey))) fail("easyKey", "The easy-version key is missing or invalid.");
  if (layout === "alt") {
    if (!clean(raw.altHeader)) fail("altHeader", "The alternate-tuning header is required.");
    if (!/Key:\s*[A-G][#b]?m?/.test(clean(raw.stdHeader))) fail("stdHeader", "The standard-tuning header must include a key.");
  }
  const tuning = clean(raw.tuning) || "Standard";
  if (tuning.length > 60) fail("tuning", "Tuning must be 60 characters or fewer.");
  let strum = clean(raw.strum);
  const stepCount = parseStrum(strum).length;
  if (strum.length > 60 || !/\([DU\s]+\)/i.test(strum) || stepCount < 2 || stepCount > 16) {
    if (strum) warnings.push("The strumming pattern was unclear, so the default was used.");
    strum = DEFAULT_STRUM;
  }
  const notes = clean(raw.notes);
  if (notes.length > 500) fail("notes", "Notes must be 500 characters or fewer.");
  const videoUrl = optionalYouTubeUrl(raw.videoUrl, "videoUrl", fail);
  const backingUrl = optionalYouTubeUrl(raw.backingUrl, "backingUrl", fail);
  const lyrics = String(raw.lyrics ?? "").replace(/\r\n?/g, "\n")
    .split("\n").map((line) => line.replace(/\s+$/u, "")).join("\n")
    .replace(/\n{3,}/g, "\n\n").trim();
  if (lyrics.length > 10000) fail("lyrics", "Lyrics must be 10,000 characters or fewer.");
  const tabs = String(raw.tabs ?? "").replace(/\r\n?/g, "\n");
  if (tabs.length > 20000) fail("tabs", "Guitar tabs must be 20,000 characters or fewer.");
  const source = ["builtin", "user", "ai"].includes(raw.source) ? raw.source : "user";
  const rows = Array.isArray(raw.rows) ? raw.rows : [];
  if (!Array.isArray(raw.rows) || rows.length < 1 || rows.length > 24) fail("rows", "The chart must have 1–24 rows.");
  const required = layout === "easy" ? "easy" : layout === "alt" ? "standard" : null;
  const normalizedRows = rows.slice(0, 24).map((r = {}, i) => {
    const row = {
      section: clean(r.section),
      original: cleanProgression(r.original),
      ...(required ? { [required]: cleanProgression(r[required]) } : {}),
      pentatonic: clean(r.pentatonic) || "—"
    };
    if (row.section.length > 80) fail(`rows.${i}.section`, "Section must be 80 characters or fewer.");
    if (!row.section) fail(`rows.${i}.section`, "Section is required.");
    if (row.original.length > 200) fail(`rows.${i}.original`, "Chord progression must be 200 characters or fewer.");
    if (!row.original) fail(`rows.${i}.original`, "Original chords are required.");
    if (required) {
      if (row[required].length > 200) fail(`rows.${i}.${required}`, "Chord progression must be 200 characters or fewer.");
      if (!row[required]) fail(`rows.${i}.${required}`, `${required} chords are required.`);
    }
    if (row.pentatonic.length > 120) fail(`rows.${i}.pentatonic`, "Pentatonic text must be 120 characters or fewer.");
    [row.original, required && row[required]].filter(Boolean).forEach((line) => {
      const bad = tokenize(line).filter(({ t, v }) => t === "other" && !isChordToken(v)).map(({ v }) => v);
      if (bad.length) warnings.push(`${row.section || `Row ${i + 1}`}: check “${bad.slice(0, 3).join(" ")}”`);
    });
    return row;
  });
  const capo = raw.capo === undefined || raw.capo === null || raw.capo === "" ? undefined : Number(raw.capo);
  if (capo !== undefined && (!Number.isInteger(capo) || capo < 0 || capo > 11)) fail("capo", "Capo must be an integer from 0 to 11.");
  const ids = idSet(existingIds);
  const id = clean(raw.id) || newId(titleOf({ artist, name }), ids);
  if (id.length > 128) fail("id", "Song ID must be 128 characters or fewer.");
  const song = {
    id, category, artist, name, key, tuning, bpm, time, strum, layout,
    ...(layout === "easy" ? { easyKey: clean(raw.easyKey) } : {}),
    ...(layout === "alt" ? { altHeader: clean(raw.altHeader), stdHeader: clean(raw.stdHeader) } : {}),
    rows: normalizedRows,
    source,
    ...(raw.aiProvider !== undefined ? { aiProvider: raw.aiProvider } : {}),
    ...(raw.verified !== undefined ? { verified: Boolean(raw.verified) } : {}),
    ...(Number.isFinite(Number(raw.createdAt)) ? { createdAt: Number(raw.createdAt) } : {}),
    ...(Number.isFinite(Number(raw.updatedAt)) ? { updatedAt: Number(raw.updatedAt) } : {}),
    ...(capo !== undefined ? { capo } : {}),
    ...(notes ? { notes } : {}),
    ...(videoUrl ? { videoUrl } : {}),
    ...(backingUrl ? { backingUrl } : {}),
    ...(lyrics ? { lyrics } : {}),
    ...(tabs.trim() ? { tabs } : {})
  };
  return { song, errors, warnings: warnings.slice(0, 6) };
}
