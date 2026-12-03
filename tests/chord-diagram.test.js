import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { tokenize } from "../js/core/theory.js";
import { baseFretForVoicing, chordTriads, chordVoicings } from "../js/ui/chord-diagram.js";

const catalog = JSON.parse(await readFile(new URL("../data/songs.json", import.meta.url), "utf8"));
const ROOT_PITCHES = {
  C: 0, "B#": 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, Fb: 4,
  F: 5, "E#": 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11, Cb: 11
};
const QUALITY_INTERVALS = {
  "": [0, 4, 7], maj: [0, 4, 7], major: [0, 4, 7],
  m: [0, 3, 7], min: [0, 3, 7], minor: [0, 3, 7],
  "7": [0, 4, 7, 10], maj7: [0, 4, 7, 11], ma7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10], min7: [0, 3, 7, 10], m7b5: [0, 3, 6, 10],
  "ø": [0, 3, 6], dim: [0, 3, 6], "°": [0, 3, 6],
  dim7: [0, 3, 6, 9], "°7": [0, 3, 6, 9], "5": [0, 7],
  sus2: [0, 2, 7], sus4: [0, 5, 7], sus: [0, 5, 7],
  add9: [0, 2, 4, 7], "6": [0, 4, 7, 9],
  m6: [0, 3, 7, 9], min6: [0, 3, 7, 9]
};
const STANDARD_OPEN_STRINGS = [4, 9, 2, 7, 11, 4];

function openStringsFor(tuning) {
  const parseNotes = (text) => {
    const notes = text.trim().split(/[\s,]+/);
    if (notes.length !== 6) return null;
    const pitches = notes.map((note) => ROOT_PITCHES[note.replace(/-?\d+$/, "")]);
    return pitches.every((pitch) => pitch !== undefined) ? pitches : null;
  };
  for (const match of tuning.matchAll(/\(([^()]*)\)/g)) {
    const notes = parseNotes(match[1]);
    if (notes) return notes;
  }
  if (/\b(?:half[- ]step|1\/2\s*step)\s*down\b/i.test(tuning)) {
    return STANDARD_OPEN_STRINGS.map((pitch) => (pitch + 11) % 12);
  }
  const root = tuning.match(/^([A-G][#b]?)\s+standard\b/i)?.[1];
  if (root && ROOT_PITCHES[root] !== undefined) {
    const offset = (ROOT_PITCHES[root] - STANDARD_OPEN_STRINGS[0] + 6 + 12) % 12 - 6;
    return STANDARD_OPEN_STRINGS.map((pitch) => (pitch + offset + 12) % 12);
  }
  if (/standard/i.test(tuning)) return [...STANDARD_OPEN_STRINGS];
  throw new Error(`Test tuning is not mapped: ${tuning}`);
}

test("major and minor chords expose labelled CAGED positions", () => {
  const major = chordVoicings("C");
  const minor = chordVoicings("Am");

  assert.deepEqual(major.map((voicing) => voicing.label), ["C shape", "A shape", "G shape", "E shape", "D shape"]);
  assert.equal(minor[0].label, "A shape");
  assert.ok(minor.some((voicing) => voicing.label === "C shape"));
  assert.equal(new Set(minor.map((voicing) => voicing.frets.join(","))).size, minor.length);
  assert.deepEqual(major[0].frets, [null, 3, 2, 0, 1, 0]);
  assert.deepEqual(minor[0].frets, [null, 0, 2, 2, 1, 0]);
});

test("common extended chords produce playable generated positions", () => {
  const openNotes = [4, 9, 2, 7, 11, 4];
  const chordPitches = {
    G7: new Set([7, 11, 2, 5]),
    "F#m7b5": new Set([6, 9, 0, 4]),
    Dsus4: new Set([2, 7, 9]),
    Cadd9: new Set([0, 2, 4, 7]),
    A5: new Set([9, 4])
  };
  for (const chord of ["G7", "F#m7b5", "Dsus4", "Cadd9", "A5"]) {
    const voicings = chordVoicings(chord);
    assert.ok(voicings.length > 0, `${chord} should have at least one fingering`);
    assert.ok(voicings.every((voicing) => voicing.frets.length === 6));
    assert.ok(voicings.every((voicing) => voicing.frets.every((fret) => fret === null || (fret >= 0 && fret <= 15))));
    for (const voicing of voicings) {
      const pitches = voicing.frets.flatMap((fret, index) => fret === null ? [] : [(openNotes[index] + fret) % 12]);
      assert.ok(pitches.every((pitch) => chordPitches[chord].has(pitch)), `${chord} must not contain unrelated notes`);
      for (const requiredPitch of chordPitches[chord]) {
        assert.ok(pitches.includes(requiredPitch), `${chord} fingering must include every chord tone`);
      }
    }
  }
});

test("unsupported chord suffixes do not receive misleading diagrams", () => {
  assert.deepEqual(chordVoicings("Cxyz"), []);
});

test("alternate tunings produce diagrams for the chord's sounding pitch", () => {
  const halfStepDown = "Eb Standard (1/2 Step Down)";
  const explicitEb = "Eb Standard (Eb Ab Db Gb Bb Eb) — or Standard (E A D G B E)";
  const expectedCShape = [null, 4, 3, 1, 2, 1];

  assert.deepEqual(chordVoicings("C", halfStepDown)[0].frets, expectedCShape);
  assert.deepEqual(chordVoicings("C", explicitEb)[0].frets, expectedCShape);
  assert.ok(chordTriads("C", halfStepDown).length > 0);
  assert.equal(chordVoicings("C", "Mystery tuning").length, 0);
});

test("Bb starts with the correct first-position A-shape fingering", () => {
  const [voicing] = chordVoicings("Bb");
  assert.equal(voicing.label, "A shape");
  assert.deepEqual(voicing.frets, [null, 1, 3, 3, 3, 1]);
});

test("every supported chord quality is pitch-correct in all twelve keys", () => {
  const roots = Object.entries(ROOT_PITCHES);
  const qualities = Object.entries(QUALITY_INTERVALS);
  const openStrings = STANDARD_OPEN_STRINGS;

  for (const [root, rootPitch] of roots) {
    for (const [quality, intervals] of qualities) {
      const chord = `${root}${quality}`;
      const expected = new Set(intervals.map((interval) => (rootPitch + interval) % 12));
      const voicings = chordVoicings(chord);
      assert.ok(voicings.length, `${chord} should have voicings`);
      for (const voicing of voicings) {
        const sounding = voicing.frets.flatMap((fret, string) =>
          fret === null ? [] : [(openStrings[string] + fret) % 12]);
        const actual = new Set(sounding);
        const baseFret = baseFretForVoicing(voicing.frets);
        assert.deepEqual(actual, expected, `${chord} ${voicing.label} must contain exactly its chord tones`);
        assert.ok(voicing.frets.every((fret) => fret === null || (fret >= 0 && fret <= 15)));
        assert.ok(voicing.frets.every((fret) => fret === null || fret === 0 || (fret >= baseFret && fret <= baseFret + 4)),
          `${chord} ${voicing.label} must fit in the displayed fret window`);
      }

      if (intervals.length >= 3) {
        const triad = new Set(intervals.slice(0, 3).map((interval) => (rootPitch + interval) % 12));
        const inversions = chordTriads(chord);
        assert.ok(inversions.length, `${chord} should have triad inversions`);
        for (const voicing of inversions) {
          const sounding = voicing.frets.flatMap((fret, string) =>
            fret === null ? [] : [(openStrings[string] + fret) % 12]);
          const baseFret = baseFretForVoicing(voicing.frets);
          assert.deepEqual(new Set(sounding), triad, `${chord} ${voicing.label} must have the right triad tones`);
          assert.ok(voicing.frets.every((fret) => fret === null || fret === 0 || (fret >= baseFret && fret <= baseFret + 4)),
            `${chord} ${voicing.label} triad must fit in the displayed fret window`);
        }
      }
    }
  }
});

test("every built-in chord has full and triad diagrams in its song tuning", () => {
  const chords = new Map();
  for (const song of catalog.songs) {
    for (const row of song.rows || []) {
      for (const field of ["original", "easy", "standard"]) {
        for (const { v: chord } of tokenize(row[field]).filter((token) => token.t === "chord")) {
          chords.set(`${song.tuning || "Standard"}\0${chord}`, { chord, tuning: song.tuning || "Standard" });
        }
      }
    }
  }

  const chordExpression = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/;
  for (const { chord, tuning } of chords.values()) {
    const match = chord.match(chordExpression);
    assert.ok(match, `${chord} should be parseable`);
    const rootPitch = ROOT_PITCHES[match[1]];
    const intervals = QUALITY_INTERVALS[match[2].toLowerCase()];
    assert.ok(intervals, `${chord} should have a registered quality`);
    const bassPitch = match[3] ? ROOT_PITCHES[match[3]] : rootPitch;
    const expected = new Set([...intervals.map((interval) => (rootPitch + interval) % 12), bassPitch]);
    const openStrings = openStringsFor(tuning);
    const fullVoicings = chordVoicings(chord, tuning);
    assert.ok(fullVoicings.length, `${chord} should have a full voicing in ${tuning}`);
    for (const voicing of fullVoicings) {
      const sounding = voicing.frets.flatMap((fret, string) =>
        fret === null ? [] : [(openStrings[string] + fret) % 12]);
      const baseFret = baseFretForVoicing(voicing.frets);
      assert.deepEqual(new Set(sounding), expected, `${chord} ${voicing.label} must match its chord tones in ${tuning}`);
      assert.equal(sounding[0], bassPitch, `${chord} ${voicing.label} must have the requested bass note`);
      assert.ok(voicing.frets.every((fret) => fret === null || fret === 0 || (fret >= baseFret && fret <= baseFret + 4)),
        `${chord} ${voicing.label} must fit in the displayed fret window`);
    }

    const triads = chordTriads(chord, tuning);
    if (intervals.length < 3) {
      assert.equal(triads.length, 0, `${chord} should not have a three-note triad`);
    } else {
      const expectedTriad = new Set(intervals.slice(0, 3).map((interval) => (rootPitch + interval) % 12));
      assert.ok(triads.length, `${chord} should have triads in ${tuning}`);
      for (const voicing of triads) {
        const sounding = voicing.frets.flatMap((fret, string) =>
          fret === null ? [] : [(openStrings[string] + fret) % 12]);
        const baseFret = baseFretForVoicing(voicing.frets);
        assert.deepEqual(new Set(sounding), expectedTriad, `${chord} ${voicing.label} must match its triad tones in ${tuning}`);
        assert.ok(voicing.frets.every((fret) => fret === null || fret === 0 || (fret >= baseFret && fret <= baseFret + 4)),
          `${chord} ${voicing.label} triad must fit in the displayed fret window`);
      }
    }
  }
});

test("triad mode provides three-note inversions on adjacent string groups", () => {
  const triads = chordTriads("C");
  assert.ok(triads.length >= 3);
  assert.ok(triads.some((voicing) => voicing.label.startsWith("Root position")));
  assert.ok(triads.some((voicing) => voicing.label.startsWith("1st inversion")));
  assert.ok(triads.some((voicing) => voicing.label.startsWith("2nd inversion")));
  for (const voicing of triads) {
    const played = voicing.frets.filter((fret) => fret !== null);
    assert.equal(played.length, 3);
    assert.ok(voicing.frets.every((fret) => fret === null || (fret >= 0 && fret <= 15)));
  }
  assert.deepEqual(chordTriads("A5"), []);
});
