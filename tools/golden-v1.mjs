// One-off: runs the real v1 engine over every built-in song × semitones −11..11 × modes and
// writes tests/fixtures/v1-golden.json. tests/parity.test.js compares v2 output against it.
// Run: node tools/golden-v1.mjs
import { writeFileSync } from "node:fs";
import { loadV1 } from "./v1-source.mjs";

const { SONGS, MusicTheoryEngine: E, columnsFor } = loadV1();
const MODES = ["original", "easy", "both"];
const out = { generatedFrom: "legacy/index.html", semitones: [-11, 11], modes: MODES, songs: {} };
for (const song of SONGS) {
  const perSt = {};
  for (let st = -11; st <= 11; st++) {
    const entry = { keyLabel: E.transposeKeyLabel(song.key, st), flats: E.preferFlats(song.key, st) };
    for (const mode of MODES) {
      const c = columnsFor(song, st, mode);
      entry[mode] = { heads: c.heads, cells: song.rows.map((r) => c.cells(r)) };
    }
    perSt[st] = entry;
  }
  out.songs[song.id] = perSt;
}
writeFileSync(new URL("../tests/fixtures/v1-golden.json", import.meta.url), JSON.stringify(out) + "\n");
console.log(`golden: ${SONGS.length} songs × 23 offsets × ${MODES.length} modes`);
