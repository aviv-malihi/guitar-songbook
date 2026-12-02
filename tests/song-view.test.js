import { test } from "node:test";
import assert from "node:assert/strict";
import { renderTable } from "../js/ui/views/song.js";

test("song chord progressions split at slash and pipe separators", () => {
  const markup = renderTable({
    key: "A",
    layout: "open",
    rows: [{ section: "Chorus", original: "A - F#m / D - Dm | Bm - E", pentatonic: "A Maj" }]
  }, 0, "original");

  assert.match(markup, /<span class="chord-phrase">A -<wbr> F#m <span class="chord-phrase-separator">\/ <\/span><\/span>/);
  assert.match(markup, /<span class="chord-phrase">D -<wbr> Dm <span class="chord-phrase-separator">\| <\/span><\/span>/);
  assert.match(markup, /<span class="chord-phrase">Bm -<wbr> E<\/span>/);
});

test("phrase rendering continues to escape chord content", () => {
  const markup = renderTable({
    key: "A",
    layout: "open",
    rows: [{ section: "Chorus", original: "A / <script>", pentatonic: "A Maj" }]
  }, 0, "original");

  assert.match(markup, /&lt;script&gt;/);
  assert.doesNotMatch(markup, /<script>/);
});
