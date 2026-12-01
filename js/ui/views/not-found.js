import { html } from "../html.js";

export function render() {
  return html`<section class="empty-state not-found"><p class="eyebrow">404 · Not found</p><h1>That page is not here</h1><p>The link may be out of date, or the song was removed.</p><div class="quick-links"><a class="button button-primary" href="#/">Home</a><a class="button" href="#/trash">Trash</a><a class="button" href="#/hebrew">Browse songs</a></div></section>`;
}

export const view = { render, mount() { return () => {}; }, actions: {}, input() {}, change() {} };
