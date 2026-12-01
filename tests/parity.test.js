// Release blocker (AC-1, AC-2): v2 must render exactly what v1 rendered.
// Fixture generated from legacy/index.html by tools/golden-v1.mjs — do not hand-edit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { columnsFor } from "../js/core/columns.js";
import { transposeKeyLabel, preferFlats } from "../js/core/theory.js";

const golden = JSON.parse(readFileSync(new URL("./fixtures/v1-golden.json", import.meta.url), "utf8"));
const catalog = JSON.parse(readFileSync(new URL("../data/songs.json", import.meta.url), "utf8"));

test("catalog has every golden song and nothing else", () => {
  assert.deepEqual(catalog.songs.map((s) => s.id).sort(), Object.keys(golden.songs).sort());
  assert.equal(catalog.songs.length, 47);
});

test("columns tolerate an incomplete alternate-layout editor draft", () => {
  const { heads } = columnsFor({
    key: "C", layout: "alt", rows: [{ section: "Verse", original: "C", pentatonic: "—" }]
  }, 0, "original");
  assert.deepEqual(heads, ["Section", undefined, "Pentatonic"]);
});

for (const song of catalog.songs) {
  test(`parity: ${song.id}`, () => {
    for (let st = -11; st <= 11; st++) {
      const g = golden.songs[song.id][st];
      assert.equal(transposeKeyLabel(song.key, st), g.keyLabel, `keyLabel st=${st}`);
      assert.equal(preferFlats(song.key, st), g.flats, `flats st=${st}`);
      for (const mode of golden.modes) {
        const c = columnsFor(song, st, mode);
        assert.deepEqual(c.heads, g[mode].heads, `heads st=${st} mode=${mode}`);
        assert.deepEqual(song.rows.map((r) => c.cells(r)), g[mode].cells, `cells st=${st} mode=${mode}`);
      }
    }
  });
}
