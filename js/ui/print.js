import { columnsFor } from "../core/columns.js";
import { sortSongs } from "../core/search.js";
import { chordMarkup } from "./chord-markup.js";
import { html, setHtml } from "./html.js";

function songBlock(song, mode = "both", index = null) {
  const columns = columnsFor(song, 0, mode);
  return html`<article class="print-song">
    ${index !== null ? html`<h2>${index} ${song.artist} — ${song.name}</h2>` : html`<h2>${song.artist} — ${song.name}</h2>`}
    <p class="print-meta">Key: ${song.key} | Tuning: ${song.tuning || "Standard"} | BPM: ${song.bpm} | Time: ${song.time} | Strum: ${song.strum}</p>
    <table class="print-table">
      <thead><tr>${columns.heads.map((head) => html`<th scope="col">${head}</th>`)}</tr></thead>
      <tbody>${song.rows.map((row) => html`<tr>
        <th scope="row">${row.section}</th>
        ${columns.cells(row).map((cell) => html`<td>${chordMarkup(cell)}</td>`)}
      </tr>`)}</tbody>
    </table>
    ${song.tabs ? html`<section class="print-tabs"><h3>Guitar tabs</h3><pre>${song.tabs}</pre></section>` : ""}
  </article>`;
}

function print(markup) {
  const host = document.querySelector("#printHost");
  setHtml(host, markup);
  const clear = () => {
    setHtml(host, "");
    removeEventListener("afterprint", clear);
  };
  addEventListener("afterprint", clear, { once: true });
  requestAnimationFrame(() => window.print());
}

export function printSong(song, mode = "both") {
  print(songBlock(song, mode));
}

export function printSetlist(list, songs) {
  print(html`<header class="print-cover"><p>SONGBOOK · AVIV MALIHI</p><h1>${list.name}</h1><p>Setlist · ${songs.length} songs</p></header>${songs.map((song, index) => songBlock(song, "both", `${index + 1}.`))}`);
}

export function printBook(songs) {
  const ordered = sortSongs(songs, "artist");
  const hebrew = ordered.filter((song) => song.category === "hebrew");
  const english = ordered.filter((song) => song.category === "english");
  const toc = (items, section) => items.map((song, index) => html`<li>${section}.${index + 1} ${song.artist} — ${song.name}</li>`);
  const blocks = (items, section) => items.map((song, index) => songBlock(song, "both", `${section}.${index + 1}`));
  print(html`
    <header class="print-cover"><h1>SONGBOOK</h1><p>AVIV MALIHI</p><p>Guitar chord archive</p></header>
    <section class="print-toc"><h1>Contents</h1><h2>1. Hebrew Songs</h2><ol>${toc(hebrew, 1)}</ol><h2>2. English Songs</h2><ol>${toc(english, 2)}</ol></section>
    <section><h1>1. Hebrew Songs</h1>${blocks(hebrew, 1)}</section>
    <section><h1>2. English Songs</h1>${blocks(english, 2)}</section>`);
}
