import { columnsFor } from "../../core/columns.js";
import { youtubeEmbedUrl } from "../../core/song.js";
import { capoSuggestion, transposeKeyLabel } from "../../core/theory.js";
import { parseStrum } from "../../core/strum.js";
import { commonSongActions } from "../shared-actions.js";
import { chordMarkup } from "../chord-markup.js";
import { songViewActions } from "./song-actions.js";
import { html } from "../html.js";
import { emptyState } from "./shared.js";

const songPath = (id) => `#/song/${encodeURIComponent(id)}`;
const displaySectionLabel = (section) => String(section || "")
  .replace(/\s+\(Part ([A-Z])\)/g, " $1")
  .replace(/\s+\d+(?=\s*(?:\(|$))/g, "");
const youtubeSearch = (song, suffix = "") => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${song.artist} ${song.name}${suffix ? ` ${suffix}` : ""}`.trim())}`;

export function mountLyricsPreference(root, ctx) {
  const onToggle = (event) => {
    const panel = event.target;
    if (!panel.matches?.(".lyrics-panel") || Boolean(ctx.repo.getPrefs().lyricsOpen) === panel.open) return;
    ctx.repo.setPrefs({ lyricsOpen: panel.open })
      .catch((error) => ctx.toast?.(error.message || "Could not save lyrics preference."));
  };
  root.addEventListener("toggle", onToggle, true);
  return () => root.removeEventListener("toggle", onToggle, true);
}

export function renderTable(song, st, mode, { interactive = false } = {}) {
  const columns = columnsFor(song, st, mode);
  return html`
    <div class="table-scroll">
      <table class="chord-table">
        <thead><tr>${columns.heads.map((head) => html`<th scope="col">${head}</th>`)}</tr></thead>
        <tbody>${song.rows.map((row) => {
          const cells = columns.cells(row);
          return html`<tr>
            <th class="section-cell" scope="row">${displaySectionLabel(row.section)}</th>
            ${cells.map((cell, index) => html`<td class="${index === cells.length - 1 ? "pentatonic-cell" : "chord-cell"}">${chordMarkup(cell, { interactive: interactive && index !== cells.length - 1, tuning: song.tuning })}</td>`)}
          </tr>`;
        })}</tbody>
      </table>
    </div>
    <div class="row-cards">
      ${song.rows.map((row) => {
        const cells = columns.cells(row);
        return html`<section class="row-card">
          <h3>${displaySectionLabel(row.section)}</h3>
          <dl>${cells.map((cell, index) => html`
            <dt>${columns.heads[index + 1]}</dt>
            <dd>${chordMarkup(cell, { interactive: interactive && index !== cells.length - 1, tuning: song.tuning })}</dd>`)}
          </dl>
        </section>`;
      })}
    </div>`;
}

function navigation(ctx, song) {
  const live = ctx.repo.list();
  const ids = ctx.ui.navIds?.length ? ctx.ui.navIds : live.filter((item) => item.category === song.category).map((item) => item.id);
  const index = ids.indexOf(song.id);
  return { ids, index };
}

export function renderSongSheet(ctx, song, route = ctx.route, play = null, { preview = false } = {}) {
  if (!song) return emptyState("Song not found", "This song may have been deleted or hidden.", html`<div class="quick-links"><a class="button" href="#/">Home</a><a class="button" href="#/trash">Open Trash</a></div>`);
  const status = ctx.repo.status(song.id);
  const st = ctx.repo.getTranspose(song.id);
  const hasEasy = song.layout === "easy" || song.layout === "alt";
  const mode = hasEasy ? (ctx.ui.modeBySong?.[song.id] || ctx.repo.getPrefs().displayMode || "original") : "original";
  const modeLabel = mode === "both"
    ? (song.layout === "alt" ? "Original + standard" : "Original + easy")
    : mode === "easy" ? (song.layout === "alt" ? "Standard tuning" : "Easy chords") : "Original chords";
  const easyLock = song.layout === "easy" && mode === "easy";
  const activeKey = easyLock ? song.easyKey : transposeKeyLabel(song.key, st);
  const capo = capoSuggestion(activeKey);
  const favorite = preview ? false : ctx.repo.isFav(song.id);
  const steps = parseStrum(song.strum);
  const sound = ctx.repo.getPrefs().sound !== false;
  const lyricsOpen = preview || ctx.repo.getPrefs().lyricsOpen === true;
  const practice = ctx.ui.practice?.[song.id] || 100;
  const hasLyrics = Boolean(song.lyrics);
  const nav = play ? { ids: play.ids, index: play.index } : preview ? { ids: [], index: -1 } : navigation(ctx, song);
  const previous = nav.index > 0 ? nav.ids[nav.index - 1] : null;
  const next = nav.index >= 0 && nav.index + 1 < nav.ids.length ? nav.ids[nav.index + 1] : null;
  const navPath = (id, index) => play
    ? `#/setlist/${encodeURIComponent(play.id)}/play/${index + 1}`
    : songPath(id);
  const setlistLabel = play?.name;
  const songLink = (url, label) => preview
    ? html`<span class="button" aria-disabled="true">${label}</span>`
    : html`<a class="button" href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  const songLinks = html`
    <div class="song-links">
      ${songLink(song.videoUrl || youtubeSearch(song), song.videoUrl ? "▶ Official video" : "⌕ Find video on YouTube")}
      ${songLink(song.backingUrl || youtubeSearch(song, "backing track"), song.backingUrl ? "♫ Backing track" : "⌕ Find backing track")}
    </div>`;
  const mediaPlayers = [
    ["Official video", song.videoUrl],
    ["Backing track", song.backingUrl]
  ].map(([label, url]) => {
    const embedUrl = youtubeEmbedUrl(url);
    return embedUrl ? html`
      <div class="song-media-player">
        <h3>${label}</h3>
        <iframe
          src="${embedUrl}"
          title="${label} for ${song.name}"
          loading="lazy"
          referrerpolicy="strict-origin-when-cross-origin"
          allow="encrypted-media; picture-in-picture"
          allowfullscreen></iframe>
      </div>` : "";
  });
  const embeddedMedia = mediaPlayers.some(Boolean) ? html`
    <details class="song-media-panel">
      <summary>Play video and backing track here</summary>
      <div class="song-media-grid">${mediaPlayers}</div>
    </details>` : "";
  const lyricsPanel = html`
    <details class="lyrics-panel" ${lyricsOpen ? "open" : ""}>
      <summary>Lyrics</summary>
      <div class="lyrics-content">
        ${song.lyrics
          ? html`<div class="lyrics-text ${song.category === "hebrew" ? "hebrew-text" : ""}" dir="auto">${song.lyrics}</div>`
          : preview
            ? html`<p class="muted">No lyrics added yet.</p>`
            : html`<p class="muted">No lyrics yet. <a href="${songPath(song.id)}/edit">Add them in the editor</a>.</p>`}
      </div>
    </details>`;
  const tabsPanel = song.tabs
    ? html`<details class="guitar-tabs-panel"${preview ? " open" : ""}>
        <summary>Guitar tabs</summary>
        <pre class="guitar-tabs-text" dir="ltr" tabindex="0">${song.tabs}</pre>
      </details>`
    : "";
  const chartContent = hasLyrics
    ? html`<div class="song-chart-column">${renderTable(song, st, mode, { interactive: !preview })}${songLinks}${preview ? "" : embeddedMedia}</div>`
    : html`${renderTable(song, st, mode, { interactive: !preview })}${songLinks}${preview ? "" : embeddedMedia}`;
  return html`
    <article class="song-sheet ${preview ? "song-sheet-preview" : ""}" data-song="${song.id}">
      <header class="song-sheet-header">
        <div class="song-title-block">
          <p class="eyebrow">${preview
            ? song.source === "ai" && !song.verified ? "AI generated" : ""
            : `${status.edited ? "Edited" : ""}${song.source === "user" ? `${status.edited ? " · " : ""}Mine` : ""}${(status.edited || song.source === "user") && song.source === "ai" && !song.verified ? " · " : ""}${song.source === "ai" && !song.verified ? "AI generated" : ""}`}</p>
          <h1 class="song-sheet-title ${song.category === "hebrew" ? "hebrew-text" : ""}" dir="auto">${song.name}</h1>
          <p class="song-sheet-artist ${song.category === "hebrew" ? "hebrew-text" : ""}" dir="auto">${song.artist || "Unknown artist"}</p>
        </div>
        ${preview ? "" : html`<div class="song-sheet-actions">
          <button class="icon-button favorite-button" type="button" data-action="favorite" data-id="${song.id}" aria-label="${favorite ? "Remove favorite" : "Add favorite"}" aria-pressed="${favorite}">${favorite ? "★" : "☆"}</button>
          <a class="button" href="#/song/${encodeURIComponent(song.id)}/edit" data-action="edit-song" data-id="${song.id}">✎ Edit</a>
          <details class="more-menu">
            <summary class="button" aria-label="More song actions">More</summary>
            <div class="more-menu-content">
              <button type="button" data-action="duplicate" data-id="${song.id}">Duplicate</button>
              <button type="button" data-action="add-to-setlist" data-id="${song.id}">Add to setlist</button>
              <button type="button" data-action="print-song" data-id="${song.id}">Print</button>
              <button type="button" data-action="trash-song" data-id="${song.id}">Move to Trash</button>
            </div>
          </details>
        </div>`}
      </header>
      <div class="song-sheet-controls">
        ${preview ? html`<span class="status-pill">${modeLabel}</span>` : hasEasy ? html`<div class="segment-control" role="group" aria-label="Chord display">
          <button type="button" aria-pressed="${mode === "original"}" data-action="song-mode" data-mode="original" data-id="${song.id}">Original</button>
          <button type="button" aria-pressed="${mode === "easy"}" data-action="song-mode" data-mode="easy" data-id="${song.id}">${song.layout === "alt" ? "Standard" : "Easy"}</button>
          <button type="button" aria-pressed="${mode === "both"}" data-action="song-mode" data-mode="both" data-id="${song.id}">Both</button>
        </div>` : html`<span class="status-pill">Original chords</span>`}
        ${preview ? "" : html`<div class="transpose-controls" role="group" aria-label="Transpose chords">
          <span class="transpose-label">Transpose</span>
          <button class="icon-button" type="button" data-action="transpose" data-step="-1" data-id="${song.id}" aria-label="Transpose down one semitone" ${easyLock || st <= -11 ? "disabled" : ""}>−</button>
          <span class="transpose-count" aria-live="polite" aria-atomic="true" aria-label="Transpose ${st === 0 ? "Original" : st > 0 ? `+${st}` : `minus ${Math.abs(st)}`}, key ${activeKey}">${st === 0 ? "Original" : st > 0 ? `+${st}` : `−${Math.abs(st)}`}</span>
          <button class="icon-button" type="button" data-action="transpose" data-step="1" data-id="${song.id}" aria-label="Transpose up one semitone" ${easyLock || st >= 11 ? "disabled" : ""}>+</button>
          <button class="button button-quiet" type="button" data-action="transpose-reset" data-id="${song.id}" ${easyLock || st === 0 ? "disabled" : ""}>Reset</button>
        </div>`}
      </div>
      ${song.source === "ai" && !song.verified ? html`<p class="notice">AI-generated chart · Please check for mistakes.</p>` : ""}
      <div class="metadata-grid">
        <div class="metadata-card"><span class="metadata-label">Active key</span><span class="metadata-value" aria-live="polite">${activeKey}</span></div>
        ${easyLock ? html`<p class="capo-hint">Transpose is disabled while easy chords are selected.</p>` : ""}
        <div class="metadata-card"><span class="metadata-label">Tuning</span><span class="metadata-value">${song.tuning || "Standard"}</span></div>
        <div class="metadata-card"><span class="metadata-label">Tempo</span><span class="metadata-value">${song.bpm} BPM</span></div>
        <div class="metadata-card"><span class="metadata-label">Time</span><span class="metadata-value">${song.time}</span></div>
        ${song.capo ? html`<div class="metadata-card"><span class="metadata-label">Capo</span><span class="metadata-value">${song.capo}</span></div>` : ""}
        ${capo ? html`<div class="capo-hint">Capo ${capo.capo} → play ${capo.shapeKey} shapes</div>` : ""}
      </div>
      <div class="strum-panel">
        <span class="strum-label">Strum</span>
        <span class="strum-beats" aria-label="${steps.map((step) => step.dir).join(", ")}">${steps.map((step, index) =>
          html`<span class="strum-beat" data-beat="${index}"><span class="arrow" aria-hidden="true">${step.arrow}</span><span class="letter" aria-hidden="true">${step.letter}</span></span>`)}</span>
        ${preview ? "" : html`<button class="button" type="button" data-action="pulse" data-id="${song.id}">${ctx.ui.pulseSong === song.id ? "■ Stop pulse" : "▶ Pulse"}</button>
        <button class="chip" type="button" data-action="sound" aria-pressed="${sound}">Sound <span>${sound ? "On" : "Off"}</span></button>
        <span class="practice-controls">
          Practice ${practice} % · ${Math.round(song.bpm * practice / 100)} BPM
          <button class="icon-button" type="button" data-action="practice" data-step="-10" data-id="${song.id}" aria-label="Decrease practice tempo">−</button>
          <button class="icon-button" type="button" data-action="practice" data-step="10" data-id="${song.id}" aria-label="Increase practice tempo">+</button>
          <button class="button button-quiet" type="button" data-action="practice-reset" data-id="${song.id}">Reset</button>
        </span>`}
      </div>
      ${hasLyrics
        ? html`<div class="song-content-layout">${chartContent}<aside class="song-lyrics-column" aria-label="Lyrics">${lyricsPanel}</aside></div>`
        : html`${chartContent}${lyricsPanel}`}
      ${tabsPanel}
      ${preview ? "" : html`<nav class="sheet-navigation" aria-label="Song navigation">
        ${previous ? html`<a class="button" href="${navPath(previous, nav.index - 1)}" data-song-id="${previous}">‹ Previous</a>` : html`<span></span>`}
        <span class="sheet-position">${setlistLabel ? `${setlistLabel} · ` : ""}${nav.index >= 0 ? `${nav.index + 1} / ${nav.ids.length}` : ""}</span>
        ${next ? html`<a class="button" href="${navPath(next, nav.index + 1)}" data-song-id="${next}">Next ›</a>` : html`<span></span>`}
      </nav>`}
      ${preview ? "" : html`<div class="button-row stage-entry"><button class="button" type="button" data-action="stage-mode">⛶ Stage mode</button></div>`}
    </article>
    ${preview ? "" : html`<div id="stageControls" class="stage-controls" hidden>
      <button class="icon-button" type="button" data-action="stage-font" data-step="-2" aria-label="Decrease stage font">A−</button>
      <button class="icon-button" type="button" data-action="stage-font" data-step="2" aria-label="Increase stage font">A+</button>
      <button class="button" type="button" data-action="auto-scroll">▶ Scroll</button>
      <span id="wakeLockHint" class="stage-hint" role="status"></span>
      <label class="stage-speed">Speed <input type="range" min="1" max="10" value="${ctx.repo.getPrefs().autoscrollSpeed || 3}" data-stage-speed></label>
      ${previous ? html`<a class="button" href="${navPath(previous, nav.index - 1)}">‹</a>` : ""}
      ${next ? html`<a class="button" href="${navPath(next, nav.index + 1)}">›</a>` : ""}
      <button class="button" type="button" data-action="stage-exit">Exit stage</button>
    </div>`}`;
}

export function renderSongPreview(ctx, song) {
  const displaySong = {
    ...song,
    id: song.id || "editor-preview",
    name: String(song.name || "").trim() ? song.name : "Song title",
    artist: String(song.artist || "").trim() ? song.artist : "Artist"
  };
  return renderSongSheet(ctx, displaySong, ctx.route, null, { preview: true });
}

export function render(ctx, route) {
  const song = ctx.repo.get(route.id);
  if (song) return renderSongSheet(ctx, song, route);
  return renderSongSheet(ctx, null, route);
}

export const view = {
  render,
  mount: mountLyricsPreference,
  actions: { ...commonSongActions(), ...songViewActions },
  input() {},
  change() {}
};
