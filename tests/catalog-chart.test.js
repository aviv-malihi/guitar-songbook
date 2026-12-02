import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { columnsFor } from "../js/core/columns.js";

const catalog = JSON.parse(readFileSync(new URL("../data/songs.json", import.meta.url), "utf8"));
const modes = ["original", "easy", "both"];

test("catalog charts produce consistent column shapes across modes and transpositions", () => {
  for (const song of catalog.songs) {
    for (let semitones = -11; semitones <= 11; semitones++) {
      for (const mode of modes) {
        const columns = columnsFor(song, semitones, mode);
        assert.ok(columns.heads.length >= 2, `${song.id} has chart columns`);
        for (const row of song.rows) {
          const cells = columns.cells(row);
          assert.equal(cells.length, columns.heads.length - 1, `${song.id} has a cell per chart column`);
          assert.ok(cells.every((cell) => typeof cell === "string"), `${song.id} chart cells are strings`);
        }
      }
    }
  }
});

test("columns tolerate an incomplete alternate-layout editor draft", () => {
  const { heads } = columnsFor({
    key: "C", layout: "alt", rows: [{ section: "Verse", original: "C", pentatonic: "—" }]
  }, 0, "original");
  assert.deepEqual(heads, ["Section", undefined, "Pentatonic"]);
});
