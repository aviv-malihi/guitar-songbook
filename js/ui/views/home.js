import { html } from "../html.js";
import { emptyState, songGrid } from "./shared.js";
import { commonSongActions } from "../shared-actions.js";
import { createSetlist } from "../shared-actions.js";

export function render(ctx) {
  const songs = ctx.repo.list();
  const favorites = songs.filter((song) => ctx.repo.isFav(song.id)).slice(0, 6);
  const recent = ctx.repo.recent();
  const hebrew = songs.filter((song) => song.category === "hebrew");
  const english = songs.filter((song) => song.category === "english");
  return html`
    <section class="home-hero">
      <p class="eyebrow">Aviv Malihi · Guitar chord archive</p>
      <h1>Your songbook, ready to play.</h1>
      <p>Find chords, transpose to your key, and make a setlist for tonight.</p>
      <div class="hero-search-hint"><span aria-hidden="true">⌕</span> Search any song, artist or key in the bar above <kbd>/</kbd></div>
    </section>
    <section>
      <div class="section-heading"><h2>★ Favorites</h2><span class="list-count">${favorites.length} saved</span></div>
      ${favorites.length ? songGrid(favorites, ctx) : emptyState("Your favorites live here", "Tap the star on any song to keep it close.", html`<a class="button" href="#/hebrew">Browse songs</a>`)}
    </section>
    <section>
      <div class="section-heading"><h2>Recently opened</h2><span class="list-count">Up to six songs</span></div>
      ${recent.length ? songGrid(recent, ctx) : emptyState("Ready when you are", "Open a song and it will appear here.")}
    </section>
    <section>
      <div class="section-heading"><h2>Setlists</h2><a href="#/setlists">View all</a></div>
      ${ctx.repo.listSetlists().length ? html`<div class="quick-links">${ctx.repo.listSetlists().map((list) =>
        html`<a class="button" href="#/setlist/${encodeURIComponent(list.id)}">${list.name} · ${list.songIds.length}</a>`)}</div>`
        : emptyState("Plan a set", "Collect songs in a setlist and play through them.", html`<a class="button button-primary" href="#/setlists">Create a setlist</a>`)}
    </section>
    <section>
      <div class="section-heading"><h2>Browse the archive</h2></div>
      <div class="language-cards">
        <a class="language-card" href="#/hebrew"><span class="language-count">${hebrew.length}</span><span><strong>Hebrew</strong><small>songs for every gathering</small></span><b aria-hidden="true">→</b></a>
        <a class="language-card" href="#/english"><span class="language-count">${english.length}</span><span><strong>English</strong><small>classics and favorites</small></span><b aria-hidden="true">→</b></a>
      </div>
    </section>`;
}

export const view = {
  render,
  mount() { return () => {}; },
  actions: { ...commonSongActions(), "new-setlist": (_target, ctx) => createSetlist(ctx) },
  input() {},
  change() {}
};
