import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatChart, parseChart } from "../js/core/chart-text.js";

const songs = JSON.parse(readFileSync(new URL("../data/songs.json", import.meta.url), "utf8")).songs;

test("all built-in song charts round-trip without changing rows", () => {
  for (const song of songs) {
    for (const row of song.rows) {
      for (const field of ["original", "easy", "standard"]) {
        assert.doesNotMatch(row[field] || "", / [|/] /, `${song.id}.${field}`);
      }
    }
    const chart = formatChart(song.rows, song.layout);
    const parsed = parseChart(chart, song.layout);
    assert.deepEqual(parsed.errors, [], song.id);
    assert.deepEqual(parsed.rows, song.rows, song.id);
  }
});

test("chart fields escape pipes, backslashes, and progression line breaks", () => {
  const rows = [{
    section: "Chorus",
    original: "F#m | Bm \\ G\nA - D",
    pentatonic: "F#m | Pos 1"
  }];
  const chart = formatChart(rows, "open");

  assert.equal(chart, "Chorus: F#m \\| Bm \\\\ G\\nA - D | F#m \\| Pos 1");
  assert.deepEqual(parseChart(chart, "open"), { rows, errors: [] });
});

test("chart parser reports malformed lines with source line numbers", () => {
  assert.deepEqual(parseChart("Verse C - G\n\n: C | D\nChorus: C | D", "open"), {
    rows: [{ section: "Chorus", original: "C", pentatonic: "D" }],
    errors: [
      { line: 1, msg: "Expected “Section: chords | …”." },
      { line: 3, msg: "Expected “Section: chords | …”." }
    ]
  });
});
