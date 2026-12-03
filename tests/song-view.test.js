import { test } from "node:test";
import assert from "node:assert/strict";
import { renderChart, renderSongPreview, renderSongSheet } from "../js/ui/views/song.js";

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

const renderContext = (song) => ({
  repo: {
    status: () => ({ edited: false }),
    getTranspose: () => 0,
    getPrefs: () => ({}),
    isFav: () => false,
    list: () => [song]
  },
  ui: {}
});
const renderSong = (song) => renderSongSheet(renderContext(song), song, { id: song.id });

test("song chord progressions split at newlines and keep slash chords intact", () => {
  const song = {
    key: "A",
    layout: "open",
    rows: [{ section: "Chorus", original: "A - F#m\nD - Dm\nB/D# - E", pentatonic: "A Maj" }]
  };
  const markup = renderChart(song, 0, "original");
  const interactive = renderChart(song, 0, "original", { interactive: true });

  assert.match(markup, /<span class="chord-phrase">A <wbr> F#m<\/span>/);
  assert.match(markup, /<span class="chord-phrase">D <wbr> Dm<\/span>/);
  assert.doesNotMatch(markup, / -<wbr>/);
  assert.doesNotMatch(markup, /chord-phrase-separator/);
  assert.match(interactive, /data-chord="B\/D#"/);
});

test("a repeat marker remains at the end of its progression line", () => {
  const markup = renderChart({
    key: "G#m",
    layout: "open",
    rows: [{ section: "Verse", original: "G#m - C#m x2\nE - C#m - D#", pentatonic: "—" }]
  }, 0, "original");

  assert.match(markup, /C#m x2<\/span><span class="chord-phrase">E /);
});

test("song section labels retain ordinals and lyric cues", () => {
  const markup = renderChart({
    key: "G#m",
    layout: "open",
    rows: [{ section: "Verse 3 (Ve'az nilbash begadim levanim...)", original: "G#m - C#m", pentatonic: "—" }]
  }, 0, "original");

  assert.match(markup, /Verse 3 \(Ve&#39;az nilbash begadim levanim\.\.\.\)/);
});

test("phrase rendering continues to escape chord content", () => {
  const markup = renderChart({
    key: "A",
    layout: "open",
    rows: [{ section: "Chorus", original: "A / <script>", pentatonic: "A Maj" }]
  }, 0, "original");

  assert.match(markup, /&lt;script&gt;/);
  assert.doesNotMatch(markup, /<script>/);
});

test("song charts make chord names interactive while previews remain static", () => {
  const song = {
    key: "C",
    layout: "open",
    rows: [{ section: "Verse", original: "C - G7 / Am", pentatonic: "—" }]
  };
  const interactive = renderChart(song, 0, "original", { interactive: true });
  assert.match(interactive, /<ol class="song-chart" aria-label="Song sections">/);
  assert.doesNotMatch(interactive, /<table/);
  assert.doesNotMatch(interactive, /Pentatonic/);
  assert.match(interactive, /data-action="chord-diagram" data-chord="C"/);
  assert.match(interactive, /aria-label="Show guitar fingering for G7"/);
  assert.doesNotMatch(interactive, /chord-phrase-separator/);
  assert.doesNotMatch(interactive, /data-chord="Maj"/);

  const preview = renderSongPreview(renderContext({}), viewSong());
  assert.doesNotMatch(preview, /data-action="chord-diagram"/);
});

test("chord diagram triggers carry the song tuning", () => {
  const markup = renderChart({
    key: "C",
    layout: "open",
    tuning: "Eb Standard (1/2 Step Down)",
    rows: [{ section: "Verse", original: "C - G", pentatonic: "C Maj" }]
  }, 0, "original", { interactive: true });

  assert.match(markup, /data-chord="C" data-tuning="Eb Standard \(1\/2 Step Down\)"/);
});

test("song pages embed valid YouTube links but editor previews do not load players", () => {
  const song = viewSong({
    videoUrl: "https://www.youtube.com/watch?v=abcdefghijk",
    backingUrl: "https://youtu.be/lmnopqrstuv"
  });
  const markup = renderSong(song);
  assert.match(markup, /<details class="song-media-panel">/);
  assert.match(markup, /src="https:\/\/www\.youtube-nocookie\.com\/embed\/abcdefghijk"/);
  assert.match(markup, /src="https:\/\/www\.youtube-nocookie\.com\/embed\/lmnopqrstuv"/);
  assert.match(markup, /title="Official video for Demo"/);
  assert.match(renderSongPreview(renderContext({}), song), /Official video/);
  assert.doesNotMatch(renderSongPreview(renderContext({}), song), /<iframe/);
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

test("editor preview renders the full song sheet without interactive actions", () => {
  const markup = renderSongPreview(renderContext({}), viewSong({
    name: "Preview song",
    artist: "Preview artist",
    layout: "easy",
    easyKey: "Am",
    rows: [{ section: "Chorus", original: "D - A - Bm - G", easy: "C - G", pentatonic: "D Maj" }],
    lyrics: "First lyric line\nSecond lyric line",
    tabs: "Intro\n    e|--2--|",
    videoUrl: "https://www.youtube.com/watch?v=abcdefghijk",
    backingUrl: "https://www.youtube.com/watch?v=lmnopqrstuv"
  }));

  assert.match(markup, /class="song-sheet song-sheet-preview"/);
  assert.match(markup, /<h1[^>]*>Preview song<\/h1>/);
  assert.match(markup, /Preview artist/);
  assert.match(markup, /Chords \(Key: C\)/);
  assert.match(markup, /D <wbr> A <wbr> Bm <wbr> G/);
  assert.match(markup, /First lyric line\nSecond lyric line/);
  assert.match(markup, /<details class="guitar-tabs-panel" open>/);
  assert.match(markup, /e\|--2--\|/);
  assert.match(markup, /Official video/);
  assert.match(markup, /Backing track/);
  assert.doesNotMatch(markup, /data-action=/);
  assert.doesNotMatch(markup, /<a\b/);
});
