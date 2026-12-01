import { html } from "../html.js";
import { emptyState } from "./shared.js";
import { toast } from "../toasts.js";

export function render(ctx) {
  const songs = ctx.repo.list({ includeTrashed: true }).filter((song) => ctx.repo.status(song.id).trashed);
  return html`
    <header class="view-header"><p class="eyebrow">Recently removed</p><h1>Trash</h1><p class="muted">Restore songs or permanently remove them. Built-in songs are hidden until restored in Settings.</p></header>
    ${songs.length ? html`<div class="trash-list">${songs.map((song) => html`<article class="song-card">
      <div><h2 class="song-card-title">${song.name}</h2><p class="song-card-artist">${song.artist}</p></div>
      <div class="button-row"><button class="button" type="button" data-action="restore-song" data-id="${song.id}">Restore</button><button class="button button-danger" type="button" data-action="purge-song" data-id="${song.id}">Delete permanently</button></div>
    </article>`)}</div>` : emptyState("Trash is empty", "Deleted songs will be kept here until you restore or permanently remove them.")}
    <p class="muted"><a href="#/settings">Restore hidden built-in songs in Settings</a></p>`;
}

export const view = {
  render,
  mount() { return () => {}; },
  actions: {
    "restore-song": async (target, ctx) => {
      await ctx.repo.restore(target.dataset.id);
      ctx.refresh();
      toast("Song restored.");
    },
    "purge-song": async (target, ctx) => {
      const id = target.dataset.id;
      const builtin = ctx.repo.status(id).builtin;
      if (!(await ctx.confirm({
        title: "Delete permanently?",
        message: builtin ? "This built-in song will be hidden until you restore hidden songs in Settings." : "This song will be removed from this device.",
        confirmText: "Delete permanently",
        danger: true
      }))) return;
      await ctx.repo.purge(id);
      ctx.refresh();
      toast(builtin ? "Built-in song hidden." : "Song deleted permanently.");
    }
  },
  input() {},
  change() {}
};
