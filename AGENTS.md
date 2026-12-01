# Songbook v2 — agent notes

Static PWA for GitHub Pages: native ES modules, no build step, no npm dependencies. v1 lives in `legacy/index.html` and is the catalogue source: chord fixes are made in its `RAW_SONGS` and then `data/songs.json` + the golden fixture are regenerated with the two tools.

## Commands
- Unit tests (includes v1 parity golden test, release blocker): `npm test` (= `node --test tests/`)
- Local serve under a sub-path (mimics GitHub Pages): from the parent dir `python3 -m http.server 8765` → `http://localhost:8765/sb/`
- E2E/SQA suite (Playwright global + /usr/bin/google-chrome, server on 8765 must be running): `node tools/e2e/run.mjs` (`SB_E2E_ONLY=X-2` for one case)
- Regenerate catalogue / golden fixture from v1 (one-off, normally never): `node tools/extract-v1.mjs`, `node tools/golden-v1.mjs`

## Rules
- When changing any shipped file, keep `sw.js` PRECACHE in sync, and bump `VERSION` in `sw.js` together with `APP_VERSION` in `js/config.js` (enforced by tests/static.test.js).
- `innerHTML` only via `js/ui/html.js` (`html``` auto-escapes); no `style=` attributes or inline scripts (CSP).
- Process docs live in `docs/` (01 requirements → 02 review → 03 design → 04 architect review → 06 test plan → 07 SQA report).

## Adding song links & lyrics
- **YouTube links (`videoUrl`, `backingUrl`):** edit directly in `data/songs.json` under the song object (must be `https://` YouTube URLs). Bump `VERSION` in `sw.js` and `APP_VERSION` in `js/config.js`. Preserved automatically if `tools/extract-v1.mjs` runs.
- **Built-in lyrics:** create `data/lyrics/<song-id>.txt` (plain text, one line per lyric line), add `"./data/lyrics/<song-id>.txt"` to `sw.js` PRECACHE, set `"hasLyrics": true` on that song in `data/songs.json`, and bump `VERSION`/`APP_VERSION`. Run `npm test` to verify sync.
- **User overrides:** users can add custom lyrics or links via the song editor; custom values override built-in ones on that device only. Reverting brings the built-in versions back.
