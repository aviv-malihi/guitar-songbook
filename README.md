# Songbook | Aviv Malihi

A private, single-user guitar chord archive for Hebrew and English songs. Songbook is a static web app: songs stay in the browser, and the app can be hosted from any GitHub Pages sub-path.

https://aviv-malihi.github.io/guitar-songbook/

**Live app:** [Go to App](https://aviv-malihi.github.io/guitar-songbook/)

## Features

- Search by song, artist, key or tuning; filter and sort the library.
- Transpose chords, compare original/easy/standard-tuning versions, and use a capo helper.
- Edit built-in songs, add songs manually, or ask a free AI provider after reviewing its consent prompt.
- Add YouTube video and backing-track links, plus optional lyrics, to songs.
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

This runs the Node.js test suite, including golden rendering parity against the preserved v1 reference.

## Development

The browser SQA suite uses the globally available Playwright CLI package and Chrome; it is intentionally separate from `npm test`.

```sh
node tools/e2e/run.mjs
```

It expects the app to be served at `http://localhost:8765/sb/`, writes screenshots to `/tmp/sb-qa/`, and prints a `PASS`/`FAIL` line for each SQA case.

## Publish on GitHub Pages

1. Push the repository to GitHub.
2. Open **Settings → Pages**.
3. Choose **Deploy from a branch**, select branch `main` and folder `/ (root)`, then save.
4. Wait for GitHub Pages to publish the site. The relative paths and service-worker scope work under a repository sub-path.
5. Set `REPO_URL` in `js/config.js` to the published repository URL if you want the Settings → About page to show a repository link.

## Library and backups

The built-in catalogue is `data/songs.json`. Your edits, custom songs, setlists, favorites, preferences and hidden-song markers are stored in this browser using IndexedDB, with a localStorage fallback. Export a JSON backup before moving to another device or clearing browser data. Import offers merge and replace modes; the Gemini key is never included in a backup.

## AI privacy

AI generation is optional. Songbook asks before sending any request and identifies the provider. The artist, song name, notes and prompt are sent to the provider you approve. Gemini keys are session-only by default; choosing “Remember on this device” stores the key unencrypted in this browser. Puter loads its remote script only after consent.

## Fonts and icons

Inter, JetBrains Mono and Noto Sans Hebrew are self-hosted from Google Fonts and distributed under the SIL Open Font License. `assets/fonts/OFL.txt` contains the notices.
