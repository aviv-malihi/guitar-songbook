import { html } from "../html.js";
import { mountLyricsPreference, renderSongSheet } from "./song.js";
import { emptyState } from "./shared.js";
import { reorder } from "../shared-actions.js";
import { toast } from "../toasts.js";
import { printSetlist } from "../print.js";
import { commonSongActions } from "../shared-actions.js";
import { songViewActions } from "./song-actions.js";

export function render(ctx, route) {
  const list = ctx.repo.getSetlist(route.id);
  if (!list) return emptyState("Setlist not found", "This setlist may have been removed.", html`<div class="quick-links"><a class="button" href="#/setlists">All setlists</a><a class="button" href="#/">Home</a></div>`);
  const songs = list.songIds.map((id) => ctx.repo.get(id)).filter(Boolean);
  if (route.playing) {
    if (!Number.isInteger(route.playIndex) || route.playIndex < 1 || route.playIndex > songs.length || !songs.length) {
      return emptyState("Song not found", "This setlist position is outside the available songs.", html`<a class="button" href="#/setlist/${encodeURIComponent(list.id)}">Back to ${list.name}</a>`);
    }
    const song = songs[route.playIndex - 1];
    return renderSongSheet(ctx, song, route, { id: list.id, name: list.name, ids: songs.map((item) => item.id), index: route.playIndex - 1 });
  }
  const available = ctx.repo.list();
  return html`
    <header class="view-header"><p class="eyebrow">Setlist</p><h1>${list.name}</h1><p class="muted">${songs.length} live songs</p></header>
    <div class="button-row">
      <button class="button" type="button" data-action="rename-setlist" data-id="${list.id}">Rename</button>
      <button class="button button-danger" type="button" data-action="delete-setlist" data-id="${list.id}">Delete</button>
      <button class="button" type="button" data-action="print-setlist" data-id="${list.id}">Print setlist</button>
      ${songs.length ? html`<a class="button button-primary" href="#/setlist/${encodeURIComponent(list.id)}/play/1">▶ Play</a>` : ""}
    </div>
    <section>
      <h2>Songs in this set</h2>
      ${songs.length ? html`<div class="setlist-song-list">
        ${songs.map((song, index) => html`<div class="setlist-row" draggable="true" data-setlist-index="${index}" data-song-id="${song.id}">
          <span class="setlist-row-name">${song.artist} — ${song.name}</span>
          <button class="icon-button" type="button" data-action="setlist-move" data-id="${list.id}" data-index="${index}" data-step="-1" aria-label="Move ${song.name} up">↑</button>
          <button class="icon-button" type="button" data-action="setlist-move" data-id="${list.id}" data-index="${index}" data-step="1" aria-label="Move ${song.name} down">↓</button>
          <button class="icon-button" type="button" data-action="setlist-remove" data-id="${list.id}" data-song-id="${song.id}" aria-label="Remove ${song.name}">×</button>
        </div>`)}
      </div>` : emptyState("Your set is empty", "Choose songs below to build your set.")}
    </section>
    <section>
      <div class="section-heading"><h2>Add songs</h2><span class="list-count">${available.length} available</span></div>
      <div class="song-grid">${available.filter((song) => !list.songIds.includes(song.id)).map((song) =>
        html`<article class="song-card"><div><h3 class="song-card-title">${song.name}</h3><p class="song-card-artist">${song.artist}</p></div><button class="button" type="button" data-action="setlist-add" data-id="${list.id}" data-song-id="${song.id}">Add</button></article>`)}</div>
    </section>`;
}

export const view = {
  render,
  mount(root, ctx, route) {
    const cleanupLyrics = mountLyricsPreference(root, ctx);
    if (route.playing) return cleanupLyrics;
    let from = null;
    const start = (event) => {
      const row = event.target.closest("[data-setlist-index]");
      if (!row) return;
      from = Number(row.dataset.setlistIndex);
      event.dataTransfer?.setData("text/plain", String(from));
    };
    const over = (event) => { if (event.target.closest("[data-setlist-index]")) event.preventDefault(); };
    const drop = async (event) => {
      const row = event.target.closest("[data-setlist-index]");
      if (!row || from === null) return;
      event.preventDefault();
      const list = ctx.repo.getSetlist(route.id);
      const to = Number(row.dataset.setlistIndex);
      await ctx.repo.saveSetlist({ ...list, songIds: reorder(list.songIds, from, to) });
      ctx.refresh();
      from = null;
    };
    root.addEventListener("dragstart", start);
    root.addEventListener("dragover", over);
    root.addEventListener("drop", drop);
    return () => {
      cleanupLyrics();
      root.removeEventListener("dragstart", start);
      root.removeEventListener("dragover", over);
      root.removeEventListener("drop", drop);
    };
  },
  actions: {
    ...commonSongActions(),
    ...songViewActions,
    "rename-setlist": async (target, ctx) => {
      const list = ctx.repo.getSetlist(target.dataset.id);
      const name = await ctx.prompt({ title: "Rename setlist", label: "Setlist name", value: list.name });
      if (name) { await ctx.repo.saveSetlist({ ...list, name }); ctx.refresh(); }
    },
    "delete-setlist": async (target, ctx) => {
      if (!(await ctx.confirm({ title: "Delete setlist?", message: "Songs in your library will not be deleted.", confirmText: "Delete", danger: true }))) return;
      await ctx.repo.deleteSetlist(target.dataset.id);
      ctx.router.navigate("/setlists");
      toast("Setlist deleted.");
    },
    "setlist-add": async (target, ctx) => {
      const list = ctx.repo.getSetlist(target.dataset.id);
      await ctx.repo.saveSetlist({ ...list, songIds: [...list.songIds, target.dataset.songId] });
      ctx.refresh();
    },
    "setlist-remove": async (target, ctx) => {
      const list = ctx.repo.getSetlist(target.dataset.id);
      await ctx.repo.saveSetlist({ ...list, songIds: list.songIds.filter((id) => id !== target.dataset.songId) });
      ctx.refresh();
      toast("Removed from setlist.", { undo: () => ctx.repo.saveSetlist(list).then(ctx.refresh) });
    },
    "setlist-move": async (target, ctx) => {
      const list = ctx.repo.getSetlist(target.dataset.id);
      const from = Number(target.dataset.index);
      await ctx.repo.saveSetlist({ ...list, songIds: reorder(list.songIds, from, from + Number(target.dataset.step)) });
      ctx.refresh();
    },
    "print-setlist": (target, ctx) => {
      ctx.stopSongEffects();
      const list = ctx.repo.getSetlist(target.dataset.id);
      printSetlist(list, list.songIds.map((id) => ctx.repo.get(id)).filter(Boolean));
    }
  },
  input() {},
  change() {}
};
