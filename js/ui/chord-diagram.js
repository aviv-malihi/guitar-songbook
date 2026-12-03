import { isChordToken } from "../core/theory.js";
import { html, setHtml } from "./html.js";

const PITCH = {
  C: 0, "B#": 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, Fb: 4,
  F: 5, "E#": 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10,
  Bb: 10, B: 11, Cb: 11
};
const STANDARD_STRINGS = [4, 9, 2, 7, 11, 4];
const STRING_NAMES = ["E", "A", "D", "G", "B", "e"];
const CHORD_TYPES = {
  "": { name: "Major", intervals: [0, 4, 7], caged: "major" },
  maj: { name: "Major", intervals: [0, 4, 7], caged: "major" },
  major: { name: "Major", intervals: [0, 4, 7], caged: "major" },
  m: { name: "Minor", intervals: [0, 3, 7], caged: "minor" },
  min: { name: "Minor", intervals: [0, 3, 7], caged: "minor" },
  minor: { name: "Minor", intervals: [0, 3, 7], caged: "minor" },
  "7": { name: "Dominant 7", intervals: [0, 4, 7, 10] },
  maj7: { name: "Major 7", intervals: [0, 4, 7, 11] },
  ma7: { name: "Major 7", intervals: [0, 4, 7, 11] },
  m7: { name: "Minor 7", intervals: [0, 3, 7, 10] },
  min7: { name: "Minor 7", intervals: [0, 3, 7, 10] },
  m7b5: { name: "Half-diminished 7", intervals: [0, 3, 6, 10] },
  "ø": { name: "Half-diminished", intervals: [0, 3, 6] },
  dim: { name: "Diminished", intervals: [0, 3, 6] },
  "°": { name: "Diminished", intervals: [0, 3, 6] },
  dim7: { name: "Diminished 7", intervals: [0, 3, 6, 9] },
  "°7": { name: "Diminished 7", intervals: [0, 3, 6, 9] },
  "5": { name: "Power chord", intervals: [0, 7] },
  sus2: { name: "Suspended 2", intervals: [0, 2, 7] },
  sus4: { name: "Suspended 4", intervals: [0, 5, 7] },
  sus: { name: "Suspended 4", intervals: [0, 5, 7] },
  add9: { name: "Add 9", intervals: [0, 2, 4, 7] },
  "6": { name: "Major 6", intervals: [0, 4, 7, 9] },
  m6: { name: "Minor 6", intervals: [0, 3, 7, 9] },
  min6: { name: "Minor 6", intervals: [0, 3, 7, 9] }
};

const CAGED_SHAPES = {
  major: [
    { name: "C shape", rootString: 1, rootFret: 3, frets: [null, 3, 2, 0, 1, 0] },
    { name: "A shape", rootString: 1, rootFret: 0, frets: [null, 0, 2, 2, 2, 0] },
    { name: "G shape", rootString: 0, rootFret: 3, frets: [3, 2, 0, 0, 0, 3] },
    { name: "E shape", rootString: 0, rootFret: 0, frets: [0, 2, 2, 1, 0, 0] },
    { name: "D shape", rootString: 2, rootFret: 0, frets: [null, null, 0, 2, 3, 2] }
  ],
  minor: [
    { name: "C shape", rootString: 1, rootFret: 3, frets: [null, 3, 5, 5, 4, 3] },
    { name: "A shape", rootString: 1, rootFret: 0, frets: [null, 0, 2, 2, 1, 0] },
    { name: "G shape", rootString: 0, rootFret: 3, frets: [3, 5, 5, 3, 3, 3] },
    { name: "E shape", rootString: 0, rootFret: 0, frets: [0, 2, 2, 0, 0, 0] },
    { name: "D shape", rootString: 2, rootFret: 0, frets: [null, null, 0, 2, 3, 1] }
  ]
};

const mod12 = (value) => ((value % 12) + 12) % 12;

function tuningNotes(value) {
  const tuning = String(value || "Standard").trim();
  const parseNotes = (notes) => {
    const parsed = notes.trim().split(/[\s,]+/).map((note) => note.match(/^([A-G][#b]?)(?:-?\d+)?$/i)?.[1]);
    if (parsed.length !== 6 || parsed.some((note) => !note)) return null;
    return parsed.map((note) => PITCH[note[0].toUpperCase() + note.slice(1)]);
  };
  for (const match of tuning.matchAll(/\(([^()]*)\)/g)) {
    const notes = parseNotes(match[1]);
    if (notes?.every((note) => note !== undefined)) return notes;
  }
  const directNotes = parseNotes(tuning);
  if (directNotes?.every((note) => note !== undefined)) return directNotes;
  if (/drop\s*d\b/i.test(tuning)) return [2, 9, 2, 7, 11, 4];
  if (/\bdadgad\b/i.test(tuning)) return [2, 9, 2, 7, 9, 2];
  if (/\bopen\s*d\b/i.test(tuning)) return [2, 9, 2, 6, 9, 2];
  if (/\bopen\s*g\b/i.test(tuning)) return [2, 7, 2, 7, 11, 2];

  const standardRoot = tuning.match(/^([A-G][#b]?)\s+standard\b/i)?.[1];
  const semitonesDown = /\b(?:half[- ]step|1\/2\s*step)\s*down\b/i.test(tuning);
  if (standardRoot && PITCH[standardRoot] !== undefined) {
    const offset = ((PITCH[standardRoot] - STANDARD_STRINGS[0] + 6) % 12) - 6;
    return STANDARD_STRINGS.map((note) => mod12(note + offset));
  }
  if (semitonesDown) return STANDARD_STRINGS.map((note) => mod12(note - 1));
  if (/^standard(?:\s+tuning)?$/i.test(tuning) || /\bstandard\b/i.test(tuning)) return [...STANDARD_STRINGS];
  return null;
}

function parseChord(chord) {
  if (!isChordToken(chord)) return null;
  const match = String(chord).match(/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/);
  if (!match) return null;
  const root = PITCH[match[1]];
  const type = CHORD_TYPES[match[2].toLowerCase()];
  const bass = match[3] ? PITCH[match[3]] : root;
  if (root === undefined || bass === undefined || !type) return null;
  return {
    chord: String(chord),
    root: match[1],
    rootPitch: root,
    bassPitch: bass,
    type,
    chordPitches: new Set(type.intervals.map((interval) => mod12(root + interval))),
    pitches: new Set([...type.intervals.map((interval) => mod12(root + interval)), bass])
  };
}

function lowestFret(frets) {
  const played = frets.filter((fret) => fret !== null && fret > 0);
  return played.length ? Math.min(...played) : 1;
}

export function baseFretForVoicing(frets) {
  const played = frets.filter((fret) => fret !== null && fret > 0);
  if (!played.length) return 1;
  const naturalBase = frets.includes(0) ? 1 : Math.min(...played);
  return Math.max(naturalBase, Math.max(...played) - 4);
}

function makeCagedVoicings(parsed, openStrings) {
  if (parsed.bassPitch !== parsed.rootPitch || !parsed.type.caged) return [];
  return CAGED_SHAPES[parsed.type.caged].flatMap((shape) => {
    const rootFret = mod12(parsed.rootPitch - openStrings[shape.rootString]);
    for (const targetFret of [rootFret, rootFret + 12]) {
      const shift = targetFret - shape.rootFret;
      if (shift < 0) continue;
      const frets = shape.frets.map((fret) => fret === null ? null : fret + shift);
      if (frets.some((fret) => fret !== null && (fret < 0 || fret > 15))) continue;
      return [{
        label: shape.name,
        frets,
        position: lowestFret(frets),
        score: frets.filter((fret) => fret === 0).length * -2 + Math.max(...frets.filter((fret) => fret !== null)) * 0.1
      }];
    }
    return [];
  }).sort((a, b) => a.position - b.position || a.score - b.score)
    .filter((shape, index, shapes) => shapes.findIndex((other) => other.frets.join(",") === shape.frets.join(",")) === index);
}

function makeGeneratedVoicings(parsed, openStrings) {
  const minimumStrings = parsed.type.intervals.length === 2 ? 2 : 3;
  const candidates = new Map();
  for (let window = 0; window <= 11; window++) {
    const frets = Array(6).fill(null);
    const choices = openStrings.map((_, string) => {
      const lowest = window === 0 ? 0 : window;
      const highest = Math.min(15, window + 4);
      const allowed = [];
      for (let fret = lowest; fret <= highest; fret++) {
        if (parsed.pitches.has(mod12(openStrings[string] + fret))) allowed.push(fret);
      }
      return [null, ...allowed];
    });
    const visit = (string) => {
      if (string === 6) {
        const selected = frets.filter((fret) => fret !== null);
        if (selected.length < minimumStrings) return;
        const sounding = frets.flatMap((fret, index) => fret === null ? [] : [mod12(openStrings[index] + fret)]);
        const soundingPitches = new Set(sounding);
        if ([...parsed.chordPitches].some((pitch) => !soundingPitches.has(pitch))) return;
        if (!sounding.includes(parsed.rootPitch)) return;
        const bassString = frets.findIndex((fret) => fret !== null);
        if (bassString < 0 || mod12(openStrings[bassString] + frets[bassString]) !== parsed.bassPitch) return;
        const muted = frets.filter((fret) => fret === null).length;
        const opens = frets.filter((fret) => fret === 0).length;
        const duplicates = sounding.length - new Set(sounding).size;
        const position = lowestFret(frets);
        const highest = Math.max(...selected);
        const score = muted * 2.2 - opens * 1.8 + duplicates * 1.2 + position * 0.3 + highest * 0.1;
        const key = frets.join(",");
        candidates.set(key, { label: `Position near fret ${position}`, frets: [...frets], position, score });
        return;
      }
      for (const fret of choices[string]) {
        frets[string] = fret;
        visit(string + 1);
      }
      frets[string] = null;
    };
    visit(0);
  }
  const sorted = [...candidates.values()].sort((a, b) => a.score - b.score);
  const selected = [];
  const groups = new Set();
  for (const candidate of sorted) {
    const group = Math.floor((candidate.position - 1) / 3);
    if (groups.has(group)) continue;
    groups.add(group);
    selected.push(candidate);
    if (selected.length === 5) break;
  }
  for (const candidate of sorted) {
    if (selected.length === 5) break;
    if (!selected.some((item) => item.frets.join(",") === candidate.frets.join(","))) selected.push(candidate);
  }
  return selected;
}

function makeTriads(parsed, openStrings) {
  if (parsed.type.intervals.length < 3) return [];
  const triadPitches = new Set(parsed.type.intervals.slice(0, 3).map((interval) => mod12(parsed.rootPitch + interval)));
  const candidates = new Map();
  for (let stringStart = 0; stringStart <= 3; stringStart++) {
    for (let window = 0; window <= 11; window++) {
      const frets = Array(6).fill(null);
      const choices = [0, 1, 2].map((offset) => {
        const string = stringStart + offset;
        const lowest = window === 0 ? 0 : window;
        const highest = Math.min(15, window + 4);
        const allowed = [];
        for (let fret = lowest; fret <= highest; fret++) {
          if (triadPitches.has(mod12(openStrings[string] + fret))) allowed.push(fret);
        }
        return allowed;
      });
      const visit = (offset) => {
        if (offset === 3) {
          const sounding = frets.flatMap((fret, index) => fret === null ? [] : [mod12(openStrings[index] + fret)]);
          if (new Set(sounding).size !== 3 || sounding.some((pitch) => !triadPitches.has(pitch))) return;
          if ([...triadPitches].some((pitch) => !sounding.includes(pitch))) return;
          const bassPitch = sounding[0];
          const inversion = [...triadPitches].indexOf(bassPitch);
          const names = ["Root position", "1st inversion", "2nd inversion"];
          const position = lowestFret(frets);
          const score = frets.filter((fret) => fret === 0).length * -2 + position * 0.3
            + Math.max(...frets.filter((fret) => fret !== null)) * 0.1;
          const key = frets.join(",");
          candidates.set(key, {
            label: `${names[inversion]} · ${STRING_NAMES.slice(stringStart, stringStart + 3).join("-")}`,
            frets: [...frets],
            position,
            score,
            stringStart,
            inversion
          });
          return;
        }
        const string = stringStart + offset;
        for (const fret of choices[offset]) {
          frets[string] = fret;
          visit(offset + 1);
        }
        frets[string] = null;
      };
      visit(0);
    }
  }
  const bestByGroup = new Map();
  for (const candidate of candidates.values()) {
    const key = `${candidate.stringStart}:${candidate.inversion}`;
    const current = bestByGroup.get(key);
    if (!current || candidate.score < current.score) bestByGroup.set(key, candidate);
  }
  return [...bestByGroup.values()].sort((a, b) =>
    b.stringStart - a.stringStart || a.inversion - b.inversion || a.position - b.position);
}

export function chordVoicings(chord, tuning = "Standard") {
  const openStrings = tuningNotes(tuning);
  if (!openStrings) return [];
  const parsed = parseChord(chord);
  if (!parsed) return [];
  const caged = makeCagedVoicings(parsed, openStrings);
  return caged.length ? caged : makeGeneratedVoicings(parsed, openStrings);
}

export function chordTriads(chord, tuning = "Standard") {
  const openStrings = tuningNotes(tuning);
  if (!openStrings) return [];
  const parsed = parseChord(chord);
  return parsed ? makeTriads(parsed, openStrings) : [];
}

export function supportsChordTuning(tuning = "Standard") {
  return Boolean(tuningNotes(tuning));
}

function diagramMarkup(chord, voicing, index, total) {
  const baseFret = baseFretForVoicing(voicing.frets);
  const positionLabel = voicing.frets.includes(0) ? "Open position" : `Fret ${voicing.position} position`;
  const x = (string) => 30 + string * 20;
  const y = (fret) => 50 + (fret - baseFret + 0.5) * 20;
  const aria = `${chord}, ${voicing.label}, voicing ${index + 1} of ${total}`;
  const strings = STRING_NAMES.map((_, string) => html`<line class="chord-diagram-string" x1="${x(string)}" y1="50" x2="${x(string)}" y2="150"/>`);
  const fretNumbers = Array.from({ length: 5 }, (_, fret) =>
    html`<text class="chord-diagram-fret-number" x="15" y="${50 + (fret + 0.5) * 20}">${baseFret + fret}</text>`);
  const fretLines = Array.from({ length: 6 }, (_, fret) =>
    html`<line class="${baseFret === 1 && fret === 0 ? "chord-diagram-nut" : "chord-diagram-fret"}" x1="30" y1="${50 + fret * 20}" x2="130" y2="${50 + fret * 20}"/>`);
  const markers = voicing.frets.map((fret, string) => fret === null
    ? html`<text class="chord-diagram-muted" x="${x(string)}" y="39">×</text>`
    : fret === 0
      ? html`<circle class="chord-diagram-open" cx="${x(string)}" cy="35" r="4"/>`
      : html`<circle class="chord-diagram-dot" cx="${x(string)}" cy="${y(fret)}" r="7"/>`);
  const stringNames = STRING_NAMES.map((name, string) =>
    html`<text class="chord-diagram-string-name" x="${x(string)}" y="174">${name}</text>`);
  return html`
    <div class="chord-diagram-content">
      <div class="chord-diagram-heading">
        <div><p class="eyebrow">${voicing.label}</p><h2 id="chord-diagram-title">${chord}</h2><span class="chord-diagram-position">${positionLabel}</span></div>
        <span class="chord-diagram-count" aria-live="polite">${index + 1} / ${total}</span>
      </div>
      <svg class="chord-diagram-svg" viewBox="0 0 160 190" role="img" aria-label="${aria}">
        <title>${aria}</title>
        ${baseFret > 1 ? html`<text class="chord-diagram-fret-label" x="3" y="45">${baseFret}fr</text>` : ""}
        ${fretNumbers}${fretLines}${strings}${markers}${stringNames}
      </svg>
      <p class="chord-diagram-help">Strings run from low E to high e. × means don’t play; ○ means play open.</p>
      <div class="chord-diagram-controls">
        <button class="button" type="button" data-voicing-step="-1" aria-label="Previous chord voicing" ${index === 0 ? "disabled" : ""}>‹ Previous</button>
        <span>${voicing.label}</span>
        <button class="button" type="button" data-voicing-step="1" aria-label="Next chord voicing" ${index === total - 1 ? "disabled" : ""}>Next ›</button>
      </div>
    </div>`;
}

function diagramContent(chord, tuning, fullVoicings, triads, mode, index) {
  const voicings = mode === "triads" ? triads : fullVoicings;
  const parsed = parseChord(chord);
  const infoNote = !supportsChordTuning(tuning)
    ? "This tuning isn't recognized. Use a standard tuning name or list all six open-string notes."
    : !triads.length && parsed?.type.intervals.length === 2
    ? "Power chords use only the root and fifth, so they have no triad inversions."
    : !voicings.length ? "No fingering diagram is available for this chord yet." : "";
  return html`
    <div class="chord-diagram-tabs" role="group" aria-label="Chord voicing type">
      <button class="button ${mode === "full" ? "button-primary" : ""}" type="button" data-diagram-mode="full" aria-pressed="${mode === "full"}" ${fullVoicings.length ? "" : "disabled"}>Full chord</button>
      <button class="button ${mode === "triads" ? "button-primary" : ""}" type="button" data-diagram-mode="triads" aria-pressed="${mode === "triads"}" ${triads.length ? "" : "disabled"}>Triads</button>
    </div>
    ${infoNote ? html`<p class="chord-diagram-unavailable">${infoNote}</p>` : ""}
    <div data-diagram-current>${voicings.length
      ? diagramMarkup(chord, voicings[index], index, voicings.length)
      : html`<h2 id="chord-diagram-title">${chord}</h2>`}
    </div>`;
}

export function openChordDiagram(chord, returnFocus = document.activeElement, tuning = "Standard") {
  const fullVoicings = chordVoicings(chord, tuning);
  const triads = chordTriads(chord, tuning);
  let mode = fullVoicings.length ? "full" : "triads";
  let index = 0;
  const host = document.querySelector("#dialogs");
  setHtml(host, html`
    <dialog class="dialog chord-diagram-dialog" aria-labelledby="chord-diagram-title">
      <div class="dialog-body">
        <div class="chord-diagram-topline">
          <p class="muted">${tuning || "Standard"} tuning</p>
          <button class="icon-button" type="button" data-diagram-close aria-label="Close chord diagram">×</button>
        </div>
        <div data-diagram-content>${diagramContent(chord, tuning, fullVoicings, triads, mode, index)}</div>
      </div>
    </dialog>`);
  const dialog = host.querySelector("dialog");
  const close = () => dialog.close();
  const currentVoicings = () => mode === "triads" ? triads : fullVoicings;
  const renderContent = () => setHtml(
    dialog.querySelector("[data-diagram-content]"),
    diagramContent(chord, tuning, fullVoicings, triads, mode, index)
  );
  const updateVoicing = (step) => {
    index = Math.max(0, Math.min(currentVoicings().length - 1, index + step));
    renderContent();
    dialog.querySelector(`[data-voicing-step="${step}"]`)?.focus();
  };
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog || event.target.closest("[data-diagram-close]")) close();
    const modeButton = event.target.closest("[data-diagram-mode]");
    if (modeButton && !modeButton.disabled && modeButton.dataset.diagramMode !== mode) {
      mode = modeButton.dataset.diagramMode;
      index = 0;
      renderContent();
      dialog.querySelector(`[data-diagram-mode="${mode}"]`)?.focus();
    }
    const step = event.target.closest("[data-voicing-step]")?.dataset.voicingStep;
    if (step) updateVoicing(Number(step));
  });
  dialog.addEventListener("close", () => {
    setHtml(host, "");
    returnFocus?.focus?.();
  }, { once: true });
  dialog.showModal();
  dialog.querySelector("[data-diagram-close]").focus();
}
