// Loads pieces of the legacy v1 app (legacy/index.html) by source markers and evaluates them in node:vm.
// Used only by one-off tools; never shipped to the browser.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SRC = readFileSync(new URL("../legacy/index.html", import.meta.url), "utf8");

function slice(startMarker, endMarker) {
  const a = SRC.indexOf(startMarker);
  if (a < 0) throw new Error(`marker not found: ${startMarker}`);
  const b = SRC.indexOf(endMarker, a + startMarker.length);
  if (b < 0) throw new Error(`end marker not found: ${endMarker}`);
  return SRC.slice(a, b);
}

export function loadV1() {
  const songsSrc = slice("const RAW_SONGS = [", "\n  const SONGS = RAW_SONGS.map(toSong);");
  const promptSrc = slice("const APPENDIX_PROMPT = `", "\n\n  function getAllSongs()");
  const engineSrc = slice("const MusicTheoryEngine = (() => {", "\nconst SongAI = ");
  const columnsSrc = slice("const easyScale = (txt) => {", "\n  function songSheetHtml(");
  const code = `${songsSrc}
const SONGS = RAW_SONGS.map(toSong);
${promptSrc}
${engineSrc}
${columnsSrc}
({ SONGS, APPENDIX_PROMPT, MusicTheoryEngine, columnsFor });`;
  // columnsFor references only MusicTheoryEngine and easyScale from its closure.
  return vm.runInNewContext(code, {}, { filename: "legacy-v1.js" });
}
