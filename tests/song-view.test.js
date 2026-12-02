import { test } from "node:test";
import assert from "node:assert/strict";
import { renderSongSheet, renderTable } from "../js/ui/views/song.js";

const viewSong = (patch = {}) => ({
  id: "demo-song",
  name: "Demo",
  artist: "Artist",
  category: "english",
  key: "C",
  tuning: "Standard",
  bpm: 100,
  time: "4/4",
  strum: "↓ ↓ ↑ ↑ (D D U U)",
  layout: "open",
  rows: [{ section: "Verse", original: "C - G", pentatonic: "C Maj" }],
  source: "builtin",
  ...patch
});

const renderSong = (song) => renderSongSheet({
  repo: {
    status: () => ({ edited: false }),
    getTranspose: () => 0,
    getPrefs: () => ({}),
    isFav: () => false,
    list: () => [song]
  },
  ui: {}
}, song, { id: song.id });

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

test("songs with lyrics place the chart and lyrics in a shared responsive layout", () => {
  const withLyrics = renderSong(viewSong({ lyrics: "Verse line" }));
  assert.match(withLyrics, /<div class="song-content-layout"><div class="song-chart-column">/);
  assert.match(withLyrics, /<aside class="song-lyrics-column" aria-label="Lyrics">\s*<details class="lyrics-panel"/);

  const withoutLyrics = renderSong(viewSong());
  assert.doesNotMatch(withoutLyrics, /song-content-layout/);
  assert.match(withoutLyrics, /No lyrics yet/);
});

test("guitar tabs render in an escaped, left-to-right preformatted panel", () => {
  const tabs = "Intro\n    e|--2--|\n<script>";
  const markup = renderSong(viewSong({ tabs }));

  assert.match(markup, /<details class="guitar-tabs-panel">\s*<summary>Guitar tabs<\/summary>/);
  assert.match(markup, /<pre class="guitar-tabs-text" dir="ltr" tabindex="0">Intro\n    e\|--2--\|\n&lt;script&gt;<\/pre>/);
  assert.doesNotMatch(markup, /<pre[^>]*>[\s\S]*<script>/);
});
