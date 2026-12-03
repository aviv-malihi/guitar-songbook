import { html, raw } from "./html.js";
import { tokenize } from "../core/theory.js";

const chordPhraseMarkup = (value, interactive, tuning) => String(value).split(" - ").map((part) => {
  if (!interactive) return html`${part}`;
  return html`${tokenize(part).map(({ t, v }) => t === "chord"
    ? html`<button class="chord-trigger" type="button" data-action="chord-diagram" data-chord="${v}" data-tuning="${tuning || "Standard"}" title="View ${v} chord fingering" aria-label="Show guitar fingering for ${v}">${v}</button>`
    : html`${v}`)}`;
}).join(" -<wbr> ");

export function chordMarkup(value, { interactive = false, tuning = "Standard" } = {}) {
  const parts = String(value ?? "").split(/ ([/|]) /);
  if (parts.length === 1) return raw(chordPhraseMarkup(parts[0], interactive, tuning));
  const phrases = [];
  let separator = "";
  for (let index = 0; index < parts.length; index += 2) {
    phrases.push(html`<span class="chord-phrase">${separator
      ? html`<span class="chord-phrase-separator">${separator}</span>` : ""}${raw(chordPhraseMarkup(parts[index], interactive, tuning))}</span>`);
    separator = parts[index + 1] || "";
  }
  return raw(html`<span class="chord-phrases">${phrases}</span>`);
}
