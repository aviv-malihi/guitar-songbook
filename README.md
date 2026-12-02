# Songbook | Aviv Malihi

Songbook is a static, single-user guitar songbook for Hebrew and English songs. The deployed app is public, but songs and personal edits are normally stored in the browser on the device where you use it.

[Open the live app](https://aviv-malihi.github.io/guitar-songbook/)

## Features

- Search songs by title, artist, key, or tuning; filter and sort the library.
- Transpose chords, compare chord versions, and use the capo helper.
- Add and edit songs in your browser, or generate a song draft with an optional AI provider.
- Add YouTube links, lyrics, and guitar tabs to songs.
- Create and play setlists, use stage mode, and print songs or setlists.
- Export and import a validated JSON backup.
- Continue offline after the app has loaded once.

## Run locally

The app has no build step or npm dependencies. To serve it with Python 3, run this from the repository root:

```sh
python3 -m http.server 8080
```

Then open <http://localhost:8080/>. Alternatively, `npm run serve` starts the same server on port 8080.

On Windows Git Bash, `bash tools/start_songbook.sh` serves the repository on port 8765 and opens Chrome at <http://127.0.0.1:8765/>. Stop the server with Ctrl+C. If the port is already in use, stop the other server first.

Running `npm test` is not required to start the app; see [Tests](#tests).

## Tests

Requires Node.js. Run the unit test suite with Node's built-in test runner:

```sh
npm test
```

## Browser SQA

The browser SQA suite requires a running app server, Node.js, Python 3, Playwright, and Chrome. Start the server so the app is available at the base URL used by the test runner, then run:

```sh
node tools/e2e/run.mjs
```

The default base URL is `http://localhost:8765/sb/`. For this checkout, serve the repository's parent directory so the app is available at `/guitar-songbook/`. In one terminal, from the repository root, run:

```sh
cd ..
python3 -m http.server 8765
```

In a second terminal, from the repository root, run:

```sh
SB_E2E_BASE=http://localhost:8765/guitar-songbook/ node tools/e2e/run.mjs
```

The runner prints a `PASS` or `FAIL` result for each case and saves screenshots and results under `/tmp/sb-qa/`.

## Local catalogue editor

The catalogue editor changes the built-in catalogue in the repository; it is separate from the in-browser song editor, whose changes stay in that browser.

Run `npm run catalog-editor` from the repository root, then open <http://127.0.0.1:4179/>. On Windows Git Bash, `bash tools/start_songs_editor.sh` starts the editor and opens Chrome. The editor is local-only and is not part of the published app.

The editor lists built-in songs and lets you edit song details, chart rows, YouTube links, lyrics, tabs, and catalogue metadata. Saving updates `data/songs.json` and synchronizes the app and service-worker versions. Use **Guitar tabs** for multiline tablature and riffs; spaces and line breaks are preserved. Notes are limited to 500 characters. Tabs are shown in a collapsible, horizontally scrollable panel and included when printing.

The editor can show a diff before committing, runs `npm test` before its catalogue commit, and limits that commit to `data/songs.json`, `js/config.js`, and `sw.js`. Before a push, it shows the outgoing commits and diff. Branch switching is available only when the worktree is clean. The editor's catalogue commit excludes unrelated paths.

Diagnostics are available in the editor and in the app under **Settings → Diagnostics**. The app keeps up to 500 diagnostic entries in the browser and can download them. The editor writes browser and server diagnostics to `.songbook-logs/catalog-editor.log` (excluded from Git), limits the file size, and offers a combined download. Logs may contain song IDs and validation warnings; review them before sharing.

## Publish on GitHub Pages

1. Push the repository to GitHub.
2. In the repository, open **Settings → Pages**.
3. Choose **Deploy from a branch**, select branch `main` and folder `/ (root)`, then save.
4. Wait for GitHub Pages to publish the site. The app uses relative paths and supports the repository sub-path used by GitHub Pages.
5. To show a repository link under **Settings → About**, set `REPO_URL` in `js/config.js` to the repository URL.

## Built-in catalogue and backups

The built-in catalogue is `data/songs.json`. To change songs shipped with the app, use the local catalogue editor or edit that file directly. Run `npm test` after catalogue changes. When making shipped changes, keep the versions in `js/config.js` and `sw.js` synchronized; add new static assets to the service worker's precache list when needed.

Changes made through the app are personal browser overrides; they do not change `data/songs.json`. They are stored in IndexedDB, with a localStorage fallback. Export a backup before moving to another device or clearing browser data. Import supports merge and replace modes. Backups never include the Gemini API key.

## AI and privacy

AI generation is optional. Songbook asks for consent before first use of a provider and identifies it; you can allow future requests in Settings or revoke that consent there. The song details and prompt are sent to the provider you approve, so review that provider's terms before use. Gemini requires an API key. Its key is kept in memory by default; selecting **Remember on this device** stores it in browser storage without encryption. Puter's remote script is loaded only after consent.

## Fonts and icons

The self-hosted Inter, JetBrains Mono, and Noto Sans Hebrew fonts are distributed under the SIL Open Font License. See `assets/fonts/OFL.txt` for the license.
