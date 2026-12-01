import { html, escape } from "../html.js";

export function songCard(song, ctx, { compact = false } = {}) {
  const status = ctx.repo.status(song.id);
  const badges = [
    status.edited ? html`<span class="badge badge-edited">Edited</span>` : "",
    song.source !== "builtin" ? html`<span class="badge">Mine</span>` : "",
    song.source === "ai" && !song.verified ? html`<span class="badge badge-ai">AI</span>` : ""
  ];
  return html`
    <article class="song-card">
      <div>
        <h3 class="song-card-title ${song.category === "hebrew" ? "hebrew-text" : ""}">
          <a href="#/song/${encodeURIComponent(song.id)}" data-song-id="${song.id}">${song.name}</a>
        </h3>
        <p class="song-card-artist ${song.category === "hebrew" ? "hebrew-text" : ""}">${song.artist || "Unknown artist"}</p>
        ${!compact ? html`<div class="badge-row">${badges}</div>` : ""}
      </div>
      <div class="song-card-actions">
        <button type="button" class="icon-button favorite-button" aria-label="${ctx.repo.isFav(song.id) ? "Remove favorite" : "Add favorite"}" aria-pressed="${ctx.repo.isFav(song.id)}" data-action="favorite" data-id="${song.id}">${ctx.repo.isFav(song.id) ? "★" : "☆"}</button>
      </div>
      <div class="song-card-meta">
        <span>Key ${song.key}</span>
        ${song.tuning !== "Standard" ? html`<span>${song.tuning}</span>` : ""}
        <span>${song.bpm} BPM</span>
        ${!compact ? html`<span>${song.time}</span>` : ""}
      </div>
    </article>`;
}

export function songGrid(songs, ctx) {
  return html`<div class="song-grid">${songs.map((song) => songCard(song, ctx))}</div>`;
}

export function emptyState(title, message, action = null) {
  return html`<div class="empty-state"><h2>${title}</h2><p>${message}</p>${action || ""}</div>`;
}

export function languageTitle(category) {
  return category === "hebrew" ? "Hebrew songs" : "English songs";
}

export function statusBadge(text) {
  return html`<span class="status-pill">${escape(text)}</span>`;
}
