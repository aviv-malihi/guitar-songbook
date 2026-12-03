import { test } from "node:test";
import assert from "node:assert/strict";
import { printSong } from "../js/ui/print.js";

test("printed chord progressions break at slash and pipe separators", () => {
  const host = { innerHTML: "" };
  const names = ["document", "window", "requestAnimationFrame", "addEventListener", "removeEventListener"];
  const previous = new Map(names.map((name) => [name, globalThis[name]]));
  let afterPrint;

  globalThis.document = { querySelector: (selector) => selector === "#printHost" ? host : null };
  globalThis.window = { print() {} };
  globalThis.requestAnimationFrame = (callback) => callback();
  globalThis.addEventListener = (_name, callback) => { afterPrint = callback; };
  globalThis.removeEventListener = () => {};

  try {
    printSong({
      key: "A",
      layout: "open",
      rows: [{ section: "Chorus", original: "A - F#m / D - Dm | Bm - E", pentatonic: "A Maj" }]
    }, "original");

    assert.match(host.innerHTML, /<span class="chord-phrase">A -<wbr> F#m<\/span>/);
    assert.match(host.innerHTML, /<span class="chord-phrase"><span class="chord-phrase-separator">\/<\/span>D -<wbr> Dm<\/span>/);
    assert.match(host.innerHTML, /<span class="chord-phrase"><span class="chord-phrase-separator">\|<\/span>Bm -<wbr> E<\/span>/);
  } finally {
    afterPrint?.();
    for (const [name, value] of previous) {
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
  }
});
