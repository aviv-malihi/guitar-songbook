import { html, raw } from "./html.js";

const chordPhraseMarkup = (value) => String(value).split(" - ").map((part) => html`${part}`).join(" -<wbr> ");

export function chordMarkup(value) {
  const parts = String(value ?? "").split(/ ([/|]) /);
  if (parts.length === 1) return raw(chordPhraseMarkup(parts[0]));
  const phrases = [];
  for (let index = 0; index < parts.length; index += 2) {
    phrases.push(html`<span class="chord-phrase">${raw(chordPhraseMarkup(parts[index]))}${parts[index + 1]
      ? html` <span class="chord-phrase-separator">${parts[index + 1]} </span>` : ""}</span>`);
  }
  return raw(html`<span class="chord-phrases">${phrases}</span>`);
}
