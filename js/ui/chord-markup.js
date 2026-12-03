import { html, raw } from "./html.js";
import { tokenize } from "../core/theory.js";

const chordPhraseMarkup = (value, interactive) => String(value).split(" - ").map((part) => {
  if (!interactive) return html`${part}`;
  return html`${tokenize(part).map(({ t, v }) => t === "chord"
    ? html`<button class="chord-trigger" type="button" data-action="chord-diagram" data-chord="${v}" title="View ${v} chord fingering" aria-label="Show guitar fingering for ${v}">${v}</button>`
    : html`${v}`)}`;
}).join(" -<wbr> ");

export function chordMarkup(value, { interactive = false } = {}) {
  const parts = String(value ?? "").split(/ ([/|]) /);
  if (parts.length === 1) return raw(chordPhraseMarkup(parts[0], interactive));
  const phrases = [];
  for (let index = 0; index < parts.length; index += 2) {
    phrases.push(html`<span class="chord-phrase">${raw(chordPhraseMarkup(parts[index], interactive))}${parts[index + 1]
      ? html` <span class="chord-phrase-separator">${parts[index + 1]} </span>` : ""}</span>`);
  }
  return raw(html`<span class="chord-phrases">${phrases}</span>`);
}
