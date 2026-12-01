import { filterSongs, sortSongs } from "../../core/search.js";
import { html } from "../html.js";
import { emptyState, songGrid } from "./shared.js";
import { commonSongActions } from "../shared-actions.js";

export function render(ctx, route) {
  const all = ctx.repo.list();
  const favoritesTab = !ctx.ui.query && ctx.ui.sidebarTab === "favorites";
  const categorySongs = favoritesTab
    ? all.filter((song) => ctx.repo.isFav(song.id))
    : all.filter((song) => song.category === route.category);
  const source = ctx.ui.query
    ? all
    : categorySongs;
  const results = sortSongs(filterSongs(source, {
    query: ctx.ui.query,
    favoritesOnly: ctx.ui.favoritesOnly,
    favIds: ctx.repo.list().filter((song) => ctx.repo.isFav(song.id)).map((song) => song.id),
    layout: ctx.ui.layoutFilter || "",
    mineOnly: ctx.ui.mineOnly
  }), ctx.ui.sort || "artist");
  const categories = ctx.ui.query || favoritesTab ? ["hebrew", "english"] : [route.category];
  return html`
    <header class="view-header">
      <p class="eyebrow">${ctx.ui.query ? "Search results" : "The archive"}</p>
      <h1>${ctx.ui.query ? `Songs matching “${ctx.ui.query}”` : favoritesTab ? "Favorites" : route.category === "hebrew" ? "Hebrew songs" : "English songs"}</h1>
      <p class="muted">${results.length} ${results.length === 1 ? "song" : "songs"}${ctx.ui.query ? " across both languages" : ""}.</p>
    </header>
    <div class="filter-row" aria-label="Library filters">
      <button class="chip" type="button" aria-pressed="${ctx.ui.favoritesOnly}" data-action="filter-favorites">★ Favorites</button>
      <select class="select-control" aria-label="Filter layout" data-filter-layout>
        <option value="">All layouts</option>
        <option value="easy" ${ctx.ui.layoutFilter === "easy" ? "selected" : ""}>Easy</option>
        <option value="open" ${ctx.ui.layoutFilter === "open" ? "selected" : ""}>Open</option>
        <option value="alt" ${ctx.ui.layoutFilter === "alt" ? "selected" : ""}>Alternate tuning</option>
      </select>
      <button class="chip" type="button" aria-pressed="${ctx.ui.mineOnly}" data-action="filter-mine">Mine</button>
      <label class="sort-select">Sort
        <select class="select-control" data-sort>
          <option value="artist" ${ctx.ui.sort === "artist" || !ctx.ui.sort ? "selected" : ""}>Artist</option>
          <option value="name" ${ctx.ui.sort === "name" ? "selected" : ""}>Song name</option>
          <option value="key" ${ctx.ui.sort === "key" ? "selected" : ""}>Key</option>
          <option value="bpm" ${ctx.ui.sort === "bpm" ? "selected" : ""}>BPM</option>
          <option value="recent" ${ctx.ui.sort === "recent" ? "selected" : ""}>Recently added</option>
        </select>
      </label>
    </div>
    ${categories.map((category) => {
      const group = results.filter((song) => song.category === category);
      return html`<section class="library-group" aria-label="${category === "hebrew" ? "Hebrew" : "English"} songs">
        ${ctx.ui.query ? html`<div class="section-heading"><h2>${category === "hebrew" ? "Hebrew" : "English"}</h2><span class="list-count">${group.length}</span></div>` : ""}
        ${group.length ? songGrid(group, ctx) : ctx.ui.query ? html`<p class="muted">No matches in ${category === "hebrew" ? "Hebrew" : "English"}.</p>` : emptyState("No songs match", "Try clearing a filter or choosing another layout.", html`<button class="button" type="button" data-action="clear-filters">Clear filters</button>`)}
      </section>`;
    })}${ctx.ui.query && !results.length ? html`<div class="empty-state"><h2>No songs match that search</h2><p>Try another title, artist, key or tuning.</p><button class="button" type="button" data-action="clear-search">Clear search</button></div>` : ""}`;
}

export const view = {
  render,
  mount() { return () => {}; },
  actions: commonSongActions(),
  input() {},
  change(target, ctx) {
    if (target.matches("[data-filter-layout]")) ctx.ui.layoutFilter = target.value;
    else if (target.matches("[data-sort]")) ctx.ui.sort = target.value;
    else return;
    ctx.refresh();
  }
};
