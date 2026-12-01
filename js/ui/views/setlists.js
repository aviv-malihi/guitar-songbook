import { html } from "../html.js";
import { emptyState } from "./shared.js";
import { createSetlist } from "../shared-actions.js";

export function render(ctx) {
  const lists = ctx.repo.listSetlists();
  return html`
    <header class="view-header"><p class="eyebrow">For tonight</p><h1>Setlists</h1><p class="muted">Put songs in order, then play through the set.</p></header>
    <div class="button-row"><button class="button button-primary" type="button" data-action="new-setlist">+ New setlist</button></div>
    ${lists.length ? html`<div class="setlist-cards">${lists.map((list) => html`
      <article class="setlist-card">
        <div><h2><a href="#/setlist/${encodeURIComponent(list.id)}">${list.name}</a></h2><p>${list.songIds.length} songs</p></div>
        <a class="button" href="#/setlist/${encodeURIComponent(list.id)}/play/1">▶ Play</a>
      </article>`)}
    </div>` : emptyState("No setlists yet", "Create a setlist for a gig, gathering or practice.", html`<button class="button button-primary" type="button" data-action="new-setlist">Create a setlist</button>`)}
  `;
}

export const view = {
  render,
  mount() { return () => {}; },
  actions: { "new-setlist": (_target, ctx) => createSetlist(ctx) },
  input() {},
  change() {}
};
