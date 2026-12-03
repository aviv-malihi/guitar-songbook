import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { tokenize } from "../js/core/theory.js";
import { chordTriads, chordVoicings } from "../js/ui/chord-diagram.js";

const catalog = JSON.parse(await readFile(new URL("../data/songs.json", import.meta.url), "utf8"));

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

  for (const { chord, tuning } of chords.values()) {
    assert.ok(chordVoicings(chord, tuning).length, `${chord} should have a full voicing in ${tuning}`);
    if (!/^[A-G][#b]?5(?:\/[A-G][#b]?)?$/.test(chord)) {
      assert.ok(chordTriads(chord, tuning).length, `${chord} should have triads in ${tuning}`);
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
