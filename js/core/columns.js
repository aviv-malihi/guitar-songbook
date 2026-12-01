import { preferFlats, transposeHeaderKey, transposeKeyLabel, transposeProgression, transposeScaleText } from "./theory.js";

const easyScale = (txt) => {
  const m = String(txt).match(/^(.*?)\s*\|\s*(.*?)\s*\(Easy:\s*([^)]*)\)\s*$/);
  return m ? `${m[3].trim()} | ${m[2].replace(/\s*->.*$/, "")}` : txt;
};

export function columnsFor(song, st, mode) {
  const flats = preferFlats(song.key, st);
  const origKey = transposeKeyLabel(song.key, st);
  const scale = (txt, stdFlats) => transposeScaleText(txt, st, flats, stdFlats);
  if (song.layout === "easy") {
    const orig = { head: `Original (Key: ${origKey})`, cell: (r) => transposeProgression(r.original, st, flats) };
    const easy = { head: `Easy Version (Key: ${song.easyKey})`, cell: (r) => r.easy };
    if (mode === "both") return { heads: ["Section", orig.head, easy.head, "Pentatonic"], cells: (r) => [orig.cell(r), easy.cell(r), scale(r.pentatonic)] };
    if (mode === "easy") return { heads: ["Section", easy.head, "Pentatonic"], cells: (r) => [easy.cell(r), easyScale(r.pentatonic)] };
    return { heads: ["Section", `Chords (Key: ${origKey})`, "Pentatonic"], cells: (r) => [orig.cell(r), scale(r.pentatonic)] };
  }
  if (song.layout === "alt") {
    const stdHeader = String(song.stdHeader || "");
    const stdKey = (stdHeader.match(/Key:\s*([A-G][#b]?m?)/) || [])[1];
    const stdFlats = stdKey ? preferFlats(stdKey, st) : flats;
    const orig = (r) => transposeProgression(r.original, st, flats);
    const std = (r) => transposeProgression(r.standard, st, stdFlats);
    const stdHead = transposeHeaderKey(stdHeader, st);
    if (mode === "both") return { heads: ["Section", song.altHeader, stdHead, "Pentatonic"], cells: (r) => [orig(r), std(r), scale(r.pentatonic, stdFlats)] };
    if (mode === "easy") return { heads: ["Section", stdHead, "Pentatonic"], cells: (r) => [std(r), scale(r.pentatonic, stdFlats)] };
    return { heads: ["Section", song.altHeader, "Pentatonic"], cells: (r) => [orig(r), scale(r.pentatonic, stdFlats)] };
  }
  return {
    heads: ["Section", `Chords (Key: ${origKey})`, "Pentatonic"],
    cells: (r) => [transposeProgression(r.original, st, flats), scale(r.pentatonic)]
  };
}
