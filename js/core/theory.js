const SHARP_NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NOTES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const NOTE_TO_SEMITONE = {
  C: 0, "B#": 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, Fb: 4,
  F: 5, "E#": 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10,
  Bb: 10, B: 11, Cb: 11
};
const FLAT_MAJOR = [1, 3, 5, 6, 8, 10];
const FLAT_MINOR = [0, 2, 3, 5, 7, 10];
const mod12 = (n) => ((n % 12) + 12) % 12;
const CHORD_RE = /^[A-G][#b]?[A-Za-z0-9+#()°ø]*(\/[A-G][#b]?)?$/;
const NOTE_IN_TEXT = /(^|[\s(|>,/])([A-G][#b]?)(?=m?(?:\/|[\s),|:]|$))/g;

export function parseKey(key) {
  const m = String(key || "").match(/^([A-G][#b]?)(m?)(?![a-z])/);
  if (!m || NOTE_TO_SEMITONE[m[1]] === undefined) return null;
  return { semi: NOTE_TO_SEMITONE[m[1]], minor: m[2] === "m" };
}

export function preferFlats(key, semitones = 0) {
  const k = parseKey(key);
  return Boolean(k && (k.minor ? FLAT_MINOR : FLAT_MAJOR).includes(mod12(k.semi + semitones)));
}

export function transposeRoot(root, semitones, flats = false) {
  const base = NOTE_TO_SEMITONE[root];
  return base === undefined ? root : (flats ? FLAT_NOTES : SHARP_NOTES)[mod12(base + semitones)];
}

export function transposeSingleChord(token, semitones, flats = false) {
  if (!semitones) return token;
  const m = String(token).match(/^([A-G][b#]?)([^/]*)(?:\/([A-G][b#]?))?$/);
  if (!m) return token;
  return transposeRoot(m[1], semitones, flats) + m[2] + (m[3] ? `/${transposeRoot(m[3], semitones, flats)}` : "");
}

export function transposeKeyLabel(key, semitones) {
  if (!semitones || !key) return key;
  const flats = preferFlats(key, semitones);
  return key.replace(/^([A-G][#b]?)/, (n) => transposeRoot(n, semitones, flats));
}

export function transposeHeaderKey(header, semitones) {
  return semitones
    ? String(header).replace(/(Key:\s*)([A-G][#b]?m?)/, (_, p, k) => p + transposeKeyLabel(k, semitones))
    : header;
}

export function tokenize(line) {
  const text = String(line ?? "");
  const parts = [];
  for (let i = 0; i < text.length;) {
    if (/\s/.test(text[i])) {
      let end = i + 1;
      while (end < text.length && /\s/.test(text[end])) end++;
      parts.push(text.slice(i, end));
      i = end;
      continue;
    }
    if (text[i] === "(" || text[i] === "[") {
      const closing = text[i] === "(" ? ")" : "]";
      const end = text.indexOf(closing, i + 1);
      if (end >= 0) {
        parts.push(text.slice(i, end + 1));
        i = end + 1;
        continue;
      }
    }
    let end = i + 1;
    while (end < text.length && !/\s/.test(text[end])) end++;
    parts.push(text.slice(i, end));
    i = end;
  }
  return parts.map((v) => {
    if (/^\s+$/.test(v)) return { t: "space", v };
    if (v === "->") return { t: "arrow", v };
    if (v === "-" || v === "/" || v === "|") return { t: "sep", v };
    if (/^x\d+$/i.test(v)) return { t: "repeat", v };
    if ((v.startsWith("(") && v.endsWith(")")) || (v.startsWith("[") && v.endsWith("]"))) return { t: "group", v };
    if (CHORD_RE.test(v)) return { t: "chord", v };
    return { t: "other", v };
  });
}

export function isChordToken(value) {
  return CHORD_RE.test(String(value ?? ""));
}

export function transposeProgression(line, semitones, flats = false) {
  if (!semitones || !line) return line;
  return tokenize(line).map(({ t, v }) => t === "chord" ? transposeSingleChord(v, semitones, flats) : v).join("");
}

export function transposeScaleText(text, semitones, flats, stdFlats = flats) {
  if (!semitones || !text) return text;
  return text.split(/(\((?:Easy|Std):[^)]*\))/).map((part, i) => {
    if (i % 2 === 1) {
      if (part.startsWith("(Easy:")) return part;
      return part.replace(NOTE_IN_TEXT, (_, pre, n) => pre + transposeRoot(n, semitones, stdFlats));
    }
    return part.replace(NOTE_IN_TEXT, (_, pre, n) => pre + transposeRoot(n, semitones, flats));
  }).join("");
}

export function capoSuggestion(activeKey) {
  const cleanKey = String(activeKey ?? "").replace(/\s*\(Shapes\)\s*$/, "");
  const current = parseKey(cleanKey);
  if (!current) return null;
  const openPitches = new Set(["C", "G", "D", "A", "E", "Am", "Em", "Dm"].map((key) => {
    const parsed = parseKey(key);
    return `${parsed.semi}:${parsed.minor}`;
  }));
  if (openPitches.has(`${current.semi}:${current.minor}`)) return null;
  for (let capo = 1; capo <= 7; capo++) {
    const shapeKey = transposeRoot(cleanKey.match(/^([A-G][#b]?)/)?.[1], -capo, false) + (current.minor ? "m" : "");
    if (openPitches.has(`${parseKey(shapeKey).semi}:${current.minor}`)) return { capo, shapeKey };
  }
  return null;
}
