# Songbook v2 — agent notes

Static PWA for GitHub Pages: native ES modules, no build step, no npm dependencies. `data/songs.json` is the single source for built-in song content, including chords, lyrics, and guitar tabs. The old v1 snapshot and its extraction/parity tooling have been removed; `migrate-v1.js` remains only to import existing browser data.

## Commands
- Unit tests: `npm test` (= `node --test tests/`)
- Local catalogue editor: `npm run catalog-editor` → `http://127.0.0.1:4179/` (local-only; writes `data/songs.json` and bumps app/service-worker versions)
- Local serve under a sub-path (mimics GitHub Pages): from the parent dir `python3 -m http.server 8765` → `http://localhost:8765/sb/`
- E2E/SQA suite (Playwright global + /usr/bin/google-chrome, server on 8765 must be running): `node tools/e2e/run.mjs` (`SB_E2E_ONLY=X-2` for one case)

## Rules
- When changing any shipped file, keep `sw.js` PRECACHE in sync, and bump `VERSION` in `sw.js` together with `APP_VERSION` in `js/config.js` (enforced by tests/static.test.js).
- Diagnostics use `js/core/logging.js`; PWA logs stay in browser storage, while local editor logs are written under the Git-ignored `.songbook-logs/` directory. Do not log full song records or secrets.
- `innerHTML` only via `js/ui/html.js` (`html``` auto-escapes); no `style=` attributes or inline scripts (CSP).
- Process docs live in `docs/` (01 requirements → 02 review → 03 design → 04 architect review → 06 test plan → 07 SQA report).

## Adding song links, lyrics & tabs
- **Built-in songs:** edit the song object in `data/songs.json`; chord progressions are in `rows`, lyrics are in the optional multiline `lyrics` field, and space-preserving tablature belongs in the optional multiline `tabs` field. Video/backing links also live on that same object.
- For shipped content changes, bump `VERSION` in `sw.js` and `APP_VERSION` in `js/config.js`, then run `npm test`.
- The local catalogue editor synchronizes those versions, runs tests before commits, commits only the catalogue/version files, and previews outgoing commits before push. It cannot switch branches while any worktree changes remain.
- **User overrides:** users can add custom lyrics, tabs, or links via the song editor; custom values override built-in ones on that device only. Reverting brings the built-in versions back.
