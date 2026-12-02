# Songbook | Aviv Malihi

A private, single-user guitar chord archive for Hebrew and English songs. Songbook is a static web app: songs stay in the browser, and the app can be hosted from any GitHub Pages sub-path.

https://aviv-malihi.github.io/guitar-songbook/

**Live app:** [Go to App](https://aviv-malihi.github.io/guitar-songbook/)

## Features

- Search by song, artist, key or tuning; filter and sort the library.
- Transpose chords, compare original/easy/standard-tuning versions, and use a capo helper.
- Edit built-in songs, add songs manually, or ask a free AI provider after reviewing its consent prompt.
- Add YouTube video and backing-track links, optional lyrics, and space-preserving guitar tabs to songs.
- Create setlists, play through them, use stage mode, and print songs or the full archive.
- Export and import a validated JSON backup.
- Offline use after the first visit through the service worker.

## Run locally

Requirements: Python 3 or Node.js 20. There are no npm dependencies or build step.

```sh
python3 -m http.server 8080
```

Open <http://localhost:8080/>. Alternatively, run `npm run serve`.

## Tests

```sh
npm test
```

This runs the Node.js test suite, including catalogue and chart invariant checks.

## Development

The browser SQA suite uses the globally available Playwright CLI package and Chrome; it is intentionally separate from `npm test`.

```sh
node tools/e2e/run.mjs
```

It expects the app to be served at `http://localhost:8765/sb/`, writes screenshots to `/tmp/sb-qa/`, and prints a `PASS`/`FAIL` line for each SQA case.

## Local catalogue editor

Run `npm run catalog-editor` from the repository to open the local-only editor at <http://127.0.0.1:4179/>. It lists all built-in songs and lets you edit song details, chart rows, links, lyrics, guitar tabs, and catalogue metadata. Saving updates `data/songs.json` and bumps the synchronized app/service-worker versions.

Use the dedicated **Guitar tabs** field for multiline tablature and riffs; spaces and line breaks are preserved. Keep Notes for short comments (up to 500 characters). Tabs appear in a collapsible, horizontally scrollable panel on the song page and are included when printing.

The editor can review a diff before committing, runs `npm test` before its catalogue commit, and limits that commit to `data/songs.json`, `js/config.js`, and `sw.js`. Push review lists the outgoing commits and diff first. Branch switching is disabled until the entire worktree is clean; unrelated paths are not included in the editor's commit. The editor binds to `127.0.0.1` and is not part of the published app.

Diagnostics are available from the editor's **Diagnostics** button and the PWA's **Settings → Diagnostics** section. The PWA keeps up to 500 entries in that browser and downloads them on request. The local editor appends browser and server events to `.songbook-logs/catalog-editor.log` (excluded from Git), keeps the file bounded, and offers a combined download. Entries include timestamp, level, message, and source function/file/line. Logs can include song IDs and validation warnings; review them before sharing.

## Publish on GitHub Pages

1. Push the repository to GitHub.
2. Open **Settings → Pages**.
3. Choose **Deploy from a branch**, select branch `main` and folder `/ (root)`, then save.
4. Wait for GitHub Pages to publish the site. The relative paths and service-worker scope work under a repository sub-path.
5. Set `REPO_URL` in `js/config.js` to the published repository URL if you want the Settings → About page to show a repository link.

## Library and backups

The built-in catalogue is `data/songs.json`; each song's chords and optional lyrics are edited together in its song object. Use the local catalogue editor above or edit the JSON directly. Run `npm test` after catalogue changes. For shipped changes, keep the versions in `js/config.js` and `sw.js` synchronized.

Edits made through the app are personal overrides stored in this browser using IndexedDB, with a localStorage fallback; they do not modify the source catalogue. Export a JSON backup before moving to another device or clearing browser data. Import offers merge and replace modes; the Gemini key is never included in a backup.

## AI privacy

AI generation is optional. Songbook asks before sending any request and identifies the provider. The artist, song name, notes and prompt are sent to the provider you approve. Gemini keys are session-only by default; choosing “Remember on this device” stores the key unencrypted in this browser. Puter loads its remote script only after consent.

## Fonts and icons

Inter, JetBrains Mono and Noto Sans Hebrew are self-hosted from Google Fonts and distributed under the SIL Open Font License. `assets/fonts/OFL.txt` contains the notices.
