import { test } from "node:test";
import assert from "node:assert/strict";
import { filterSongs, matchSong, normalizeText, sortSongs } from "../js/core/search.js";

test("search normalizes niqqud, case, punctuation, and AND terms", () => {
  assert.equal(normalizeText("שָׁלוֹם"), "שלום");
  const song = { id: "1", artist: "The Band", name: "Hello World", key: "C#", tuning: "Standard" };
  assert.equal(matchSong(song, "HELLO band"), true);
  assert.equal(matchSong(song, "hello absent"), false);
  assert.equal(matchSong({ artist: "", name: "שָׁלוֹם", key: "C", tuning: "" }, "שלום"), true);
});

test("sort and filters use category collation and requested filters", () => {
  const songs = [
    { id: "a", category: "hebrew", artist: "ש", name: "א", key: "C", bpm: 100, layout: "open", source: "builtin" },
    { id: "b", category: "hebrew", artist: "א", name: "א", key: "G", bpm: 90, layout: "easy", source: "user" },
    { id: "c", category: "english", artist: "Beatles", name: "Hey Jude", key: "F", bpm: 80, layout: "open", source: "builtin" }
  ];
  assert.deepEqual(sortSongs(songs, "artist").map((song) => song.id), ["b", "a", "c"]);
  assert.deepEqual(sortSongs(songs, "bpm").map((song) => song.id), ["b", "a", "c"]);
  assert.deepEqual(filterSongs(songs, { favoritesOnly: true, favIds: ["b"] }).map((song) => song.id), ["b"]);
  assert.deepEqual(filterSongs(songs, { layout: "open", mineOnly: true }).map((song) => song.id), []);
  assert.deepEqual(filterSongs(songs, { query: "hey beatles" }).map((song) => song.id), ["c"]);
});
