import { test } from "node:test";
import assert from "node:assert/strict";
import {
  capoSuggestion, isChordToken, tokenize, transposeProgression
} from "../js/core/theory.js";

test("tokenize classifies chord tokens and preserves newline progression breaks", () => {
  const tokens = tokenize("D/F# - C#m7b5\nE - x4 -> (Key Shift)");
  assert.deepEqual(tokens.map(({ t }) => t), [
    "chord", "space", "sep", "space", "chord", "space", "chord", "space",
    "sep", "space", "repeat", "space", "arrow", "space", "group"
  ]);
  assert.equal(tokens.map(({ v }) => v).join(""), "D/F# - C#m7b5\nE - x4 -> (Key Shift)");
  assert.deepEqual(tokenize("/ |").map(({ t }) => t), ["other", "space", "other"]);
  assert.equal(isChordToken("C#m7b5"), true);
});

test("transposeProgression retains line breaks, repeats, and slash chords", () => {
  assert.equal(
    transposeProgression("D/F# - C#m7b5\nE - x4 -> (Key Shift)", 2, false),
    "E/G# - D#m7b5\nF# - x4 -> (Key Shift)"
  );
});

test("capo suggestions use the lowest open-key shape and ignore Shapes suffix", () => {
  assert.deepEqual(capoSuggestion("F"), { capo: 1, shapeKey: "E" });
  assert.deepEqual(capoSuggestion("Bb"), { capo: 1, shapeKey: "A" });
  assert.equal(capoSuggestion("G"), null);
  assert.equal(capoSuggestion("Am (Shapes)"), null);
  assert.deepEqual(capoSuggestion("F#m"), { capo: 2, shapeKey: "Em" });
});
