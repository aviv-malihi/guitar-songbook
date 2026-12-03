# 01 — Requirements: Songbook v2 (Aviv Malihi Guitar Chord Archive)

Role: Application Engineer · Status: **v1.3 — approved** by Application & Marketing Manager (see 02-requirements-review.md)

## 1. Background
v1 is a single 151 KB `index.html` (3,276 lines) holding 47 built-in songs (21 Hebrew, 26 English), CSS, and all logic. It works, but:

- Data is hard-coded. Built-in songs can't be edited. Custom songs live in one browser's `localStorage` and are "shared" by downloading a clone of the page.
- AI generation silently falls back to third-party free services (Pollinations, Puter). The user never consents and never sees which service answered. The Gemini key is stored in plain `localStorage`.
- No offline mode, no tests, no edit flow, no favorites or setlists, and the internal AI prompt is shown as an end-user "Appendix" tab.
- Bug: the master prompt's last paragraph is glued onto a placeholder line (`...list new songs here]* Pentatonic Column...`).

## 2. Product constraints (decided with the owner)
| ID | Constraint |
|----|------------|
| C-1 | **Single user** (the owner). No accounts, no login. |
| C-2 | Hosted as **static files on GitHub Pages** (any sub-path, e.g. `https://<user>.github.io/<repo>/`). No server, no build step required to deploy. |
| C-3 | Must also open from a local static server for development. |
| C-4 | AI "add song" keeps the **free providers**, but every request needs **explicit consent first**, and the **provider that answered is shown**. |
| C-5 | **Manual add and edit** of songs must exist (independent of AI). |

## 3. Users & key scenarios
Persona: Aviv, a guitarist playing at home, at gigs, and around campfires, on a phone, tablet, and laptop.

- S-1 Find a song in a few seconds and read its chords at a glance while playing.
- S-2 Transpose to suit a singer, or switch to easy (open) chords.
- S-3 Add a new song quickly: ask AI, or type it in, then fix mistakes.
- S-4 Prepare a setlist for tonight and step through it on stage.
- S-5 Print or save a PDF of one song, a setlist, or the whole book.
- S-6 Use it with no internet (campfire).
- S-7 Move the library to a new device, or back it up.

## 4. Functional requirements

### 4.1 Library & navigation
- **FR-01** The library shows songs grouped by **language**: Hebrew and English. A song is in exactly one group.
- **FR-02** Each list row/card shows song name, artist, original key, tuning (if not Standard), BPM, and badges for *Edited*, *Mine* (user-added), *Favorite*, and *AI* (an AI-generated song not yet marked Verified).
- **FR-03** Default sort is artist A→Z, then song name (Hebrew collation for Hebrew, English for English). Other sorts: song name, key, BPM, recently added.
- **FR-04** Search across title, artist, key, and tuning. It is case-, accent- and niqqud-insensitive, results update as you type, and it covers both languages (results are grouped). `/` focuses search and Esc clears it.
- **FR-05** Filters: favorites only, layout (easy / open / alternate tuning), mine only.
- **FR-06** Deep links: every view has a URL hash (`#/song/<id>`, `#/setlist/<id>`, `#/hebrew`, …). Back and forward work, and reloading restores the view. While a search is active, song prev/next follow the search results within that song's language. An unknown or deleted song ID in the URL shows a "Song not found" state with links to Home and to Trash (if the song is there). It is never a blank page.
- **FR-08** **Home view** (no song selected): quick search, ★ Favorites row, Recently opened (last 6), setlists, then the language tabs.
- **FR-07** Song view has previous/next within the current list (filtered list, or setlist), via buttons and ←/→ keys.

### 4.2 Song sheet
- **FR-10** Header: title (correct text direction), artist, and metadata cards for active key, tuning, BPM, time signature, and capo (if set).
- **FR-11** Chord table by layout, with v1 semantics preserved:
  - `easy`: Section | Original (Key X) | Easy (Key Y) | Pentatonic
  - `open`: Section | Chords (Key X) | Pentatonic
  - `alt`: Section | Original (tuning shapes) | Standard tuning (Key Z) | Pentatonic
- **FR-12** Display mode toggle (easy/alt songs only): *Original* / *Easy (or Standard tuning)* / *Both*. The choice is remembered globally.
- **FR-13** Transpose by −/+ semitones (range −11..+11) with Reset. It is remembered per song. It applies to chords, the key label, and the pentatonic scale text, and keeps chord qualities, slash basses, `x2`, `->`, `/`, and parenthesized tokens. Sharps vs. flats are chosen by the target key. Easy chords are never transposed (same as v1).
- **FR-14** (Should) Capo helper: for the active key, show at most one suggestion "Capo N → play in <open key>" using the open keys C, G, D, A, E, Am, Em, Dm (pick the lowest N from 1–7). Hide it when the active key is already open.
- **FR-15** Strumming pattern: arrow display plus **Pulse** (Web Audio click at the song BPM, with accent on beat 1 and a sound on/off toggle). It stops when you leave the song, print, or hide the tab. (Should) Practice tempo: the Pulse speed can be set to 50–150 % of the song BPM in 10 % steps, shown as "Practice 80 % · 104 BPM" and reset per song.
- **FR-16** (Should) **Stage mode**: large font, minimal chrome, screen kept awake (Wake Lock API when available), optional auto-scroll at an adjustable speed, and font size A−/A+ that is remembered.
- **FR-17** Favorite toggle (★) on the sheet and on list items.

### 4.3 Add / edit / delete
- **FR-20** **Song editor** (manual add and edit) with fields: language, artist, song name, key, tuning, BPM, time, strum, layout, easy key, alt headers, capo, notes, plus an editable list of rows (section, original, easy/standard, pentatonic) with add, remove and reorder. Chord fields are multiline: press Enter for each progression line. A **"Paste chart"** bulk mode takes one row per line in the form `Section: original | easy-or-standard | pentatonic`; multiline chord values use `\n` escapes. A **Verified** checkbox clears the AI badge.
- **FR-21** Live validation with the same rules as v1 (key regex, BPM 30–260, time `n/n`, layout-required fields, 1–24 rows). Unknown chord tokens are shown as warnings, not errors. A live preview of the sheet is shown.
- **FR-22** **Built-in songs are editable.** Edits are stored as an overlay. "Revert to original" restores the **current** shipped version. If a later app version changes a built-in song that the user has edited, the user's edit wins.
- **FR-23** Delete moves the song to **Trash**. Trash supports restore and permanent delete. Built-in songs can be hidden (trashed) and restored. Permanently deleting a built-in song makes it **permanently hidden** (tombstone). Settings → "Restore hidden built-in songs (N)" brings them back. User songs are truly removed.
- **FR-24** (Should) Duplicate a song (for example to make an acoustic version).

### 4.4 AI-assisted add
- **FR-30** Inputs: language, artist, song name, optional notes.
- **FR-31** Before any network call, a **consent step** lists the provider that will be tried and what is sent (artist, song, notes, prompt; no personal data). Options: *Send*, *Always allow for this provider* (remembered, revocable in Settings), *Cancel*.
- **FR-32** Providers, in an order the user can configure in Settings, each of which can be enabled or disabled:
  1. Google Gemini (only if the user has entered a key)
  2. Pollinations (free)
  3. Puter (free; loads a remote script, so the consent text says so)
  If a provider fails, the user is asked before the next one is tried (unless "always allow" is set). Never silent.
- **FR-33** The result opens in the **song editor** pre-filled, with a banner showing **"Generated by <provider> (<model>)"**, warnings, and a note that AI charts may contain mistakes. Nothing is saved until the user presses Save. Saved AI songs keep `source: "ai"` and the AI badge until marked Verified.
- **FR-34** Manual AI path: "Copy prompt" → paste into any AI chat → "Paste reply" → the parsed result opens in the editor (same validation).
- **FR-35** Cancel at any time (abort in-flight request). Each provider times out after 45 s.
- **FR-36** Gemini key: stored only on this device. By default it lives for the session only; "Remember on this device" is opt-in. There is a clear warning that it is stored unencrypted in the browser, and a "Forget key" button.

### 4.5 Setlists
- **FR-40** Create, rename, and delete setlists. Add songs from the list or sheet. Reorder by drag and by keyboard (move up/down).
- **FR-41** Setlist play mode: open the first song, prev/next follow setlist order, and position "3 / 12" is shown. Works in stage mode.
- ~~FR-42~~ Deferred to v2.1 (per-entry transpose).

### 4.6 Print & export
- **FR-50** Print the current song (clean B&W layout, table never split mid-row, header with title and metadata).
- **FR-51** Print a setlist, or the full book with a cover page, table of contents (numbered 1.x Hebrew, 2.x English), songs sorted by artist, and both easy and original columns.
- **FR-52** **Export library** to a JSON file (custom songs, edits, trash, favorites, setlists, transpose, settings excluding the API key). **Import** with a preview and a merge/replace choice; IDs are deduplicated and the file is validated (max 5 MB). Merge rules: songs and setlists — the newer `updatedAt` wins, ties go to the local one; favorites, trash and tombstones — union; transpose — imported values only fill IDs not set locally; prefs — unchanged. Replace overwrites everything except the API key. The preview shows added / updated / skipped / invalid counts.
- ~~FR-53~~ Deferred to v2.1 (single-song import/export).

### 4.7 Settings & reference
- **FR-60** Settings: theme (system/light/dark), default display mode, sound, stage-mode font, AI providers (enable, order, consent revocation), Gemini key and model, export/import, reset all local data (with typed confirmation).
- **FR-61** The "Master prompt" (fixed text, with the v1 glue bug corrected) moves into Settings → AI as a reference and copy source. It is no longer a library tab.
- **FR-62** About: version, song counts, storage used, and a link to the repo.
- **FR-63** Branding: favicon/app icon (gold "S" monogram on forest green, SVG plus PNG 192/512), OG and Twitter meta tags, `README.md` with a description, a screenshot placeholder, and a live link placeholder.
- **FR-64** README section "Publish on GitHub Pages" (push, then Settings → Pages → Deploy from branch `main` / root). No configuration is needed.

## 5. Non-functional requirements
- **NFR-01 Hosting**: pure static files. All URLs are relative, so it works under a GitHub Pages sub-path. No build step. `.nojekyll` is included.
- **NFR-02 Offline/PWA**: installable (manifest and icons). A service worker precaches the app shell, built-in data, and fonts. After the first load the app works fully offline (except AI). An update notice offers "Reload to update".
- **NFR-03 No runtime third-party dependencies** for core features: fonts are self-hosted or come from the system font stack, and there are no CDN scripts. Puter's script loads only on consent.
- **NFR-04 Persistence**: IndexedDB for user data, with a `localStorage` fallback. A schema version and migrations are included. On first run, v1 data is **migrated automatically** from `songbook.custom.v1`, `songbook.removed.v1`, `songbook.transpose.v1`, `songbook.theme.v1`, `songbook.easy.v1`, `songbook.sound.v1`, and `songbook.gemini.v1` (model only; the key is migrated only if the user had chosen "remember").
- **NFR-05 Performance**: first contentful paint under 1.5 s on mid-range mobile over 4G, search responds in under 50 ms for 500 songs, app JS under 120 KB unminified excluding song data.
- **NFR-06 Accessibility**: WCAG 2.2 AA. Full keyboard operation, visible focus, ARIA tabs, dialogs, and live regions, colour contrast ≥ 4.5:1, honours `prefers-reduced-motion`, touch targets ≥ 44 px. **Every** interactive element has a visible `:focus-visible` style. State is **never shown by colour alone**: the selected list item has a leading marker bar plus `aria-current`, the active tab has an underline plus `aria-selected` (tabs use `aria-selected`, not `aria-pressed`), the active strum beat is enlarged and outlined, and toggles show an on/off label. Icon-only buttons have `aria-label`. The drawer toggle has `aria-controls` and `aria-expanded`. Overlays use native `<dialog>` with focus trap and return.
- **NFR-07 i18n / RTL**: the UI chrome is English and LTR. Hebrew titles render with `lang="he" dir="auto"`. Chords are always LTR-isolated. Hebrew collation is used for sorting.
- **NFR-08 Responsive**: 320 px phone up to 1920 px desktop. Below 900 px, the library becomes a drawer or a separate view. The top bar never overflows from 320 px up. Below 600 px each chord-table row becomes a **card** (section heading, then labelled chord lines), with no two-dimensional scrolling. From 600 px up the table fits its width, with long chord lines wrapping at ` - ` separators.
- **NFR-09 Security**: all user and AI text is rendered with escaping (no `innerHTML` with unescaped data). A strict CSP meta tag allows `connect-src` only to the configured AI hosts. The API key is never exported or logged.
- **NFR-10 Quality**: ES modules, and pure logic (theory engine, validation, parsing, storage migrations, search) has unit tests runnable with `node --test`, with no npm dependencies.
- **NFR-12 Robustness**: corrupt or unreadable stored data, invalid built-in JSON, and failed storage writes (quota, private mode) never crash the app. Bad records are skipped and reported in a dismissible banner, and the app keeps running on built-in data and in-memory state. Transpose values from storage or the URL are clamped to −11..+11 and must be integers.
- **NFR-11 Browser support**: last 2 versions of Chrome, Edge, Firefox, Safari (iOS 16+).

## 6. UI/UX
### 6.1 Information architecture
```
Top bar (desktop): [☰] SONGBOOK | AVIV MALIHI   [ Search… / ]   [Setlists] [⚙] [Theme]
Top bar (<900px): [☰] SONGBOOK  [🔍] [⚙]   (theme toggle moves into the drawer)
Library (left pane / drawer):  Tabs: Hebrew (21) | English (26) | ★ | Setlists
                               Filter chips · Sort menu · [+ Add song ▾ (AI / Manual / Import)]
Stage (right):                 Song list grid  |  Song sheet  |  Editor  |  Setlist  |  Settings  |  Trash
```
### 6.2 Key flows
1. **Find & play**: type in search → Enter opens the first result → adjust transpose or easy mode → Stage mode.
2. **AI add**: + Add → AI → form → consent → progress (provider name, Cancel) → editor pre-filled with provider banner → Save → song sheet.
3. **Manual add / edit**: + Add → Manual (or ✎ on a sheet) → editor with live preview → Save, or Cancel (which asks to confirm discarding changes).
4. **Setlist night**: Setlists → New → add songs → ▶ Play → Stage mode with prev/next.
5. **Backup**: Settings → Export → JSON file. New device → Import → preview → Merge.

### 6.3 Visual direction
Keep v1's identity: forest green `#15382e`, gold `#be9248`, warm paper canvas, and a dark theme. Fonts: Inter (UI), JetBrains Mono (chords), Noto Sans Hebrew (Hebrew titles), all self-hosted. Chord text is monospace and high-contrast.

### 6.4 Empty, error, and loading states
Every list has an empty state with an action, AI progress shows provider and elapsed time, failures give a plain-language message plus a next step, and destructive actions use a confirm dialog or Undo toast.

## 7. Frontend / "backend" scope
There is no server (C-2). The "backend" is a client-side **data layer**:
- `data/songs.json`: built-in catalogue (read-only, versioned).
- IndexedDB stores: `overrides` (edited/added songs), `trash`, `favorites`, `setlists`, `prefs`, `meta` (schema version).
- Repository API merges built-in songs and overrides, so the UI sees one song list.
- AI provider adapters (fetch to external APIs from the browser).
- Service worker for caching.

## 8. Data model (logical)
```
Song { id, category: "hebrew"|"english", artist, name, key, tuning, bpm, time, strum, verified?,
       layout: "easy"|"open"|"alt", easyKey?, altHeader?, stdHeader?, capo?, notes?,
       rows: [{ section, original, easy?, standard?, pentatonic }],
       source: "builtin"|"user"|"ai", aiProvider?, createdAt, updatedAt }
Setlist { id, name, songIds: [id], createdAt, updatedAt }
Prefs { theme, displayMode, recent: [id] (max 6), sound, stageFont, autoscrollSpeed, transposeBySong{}, ai{ providers[], consent{}, model, keyRemembered } }
Export { format: "songbook-export", version, exportedAt, songs[], trash[], favorites[], setlists[], prefs }
```
v1 `title: "Artist - Name"` is split on the first `" - "` during migration.

## 9. Acceptance criteria (summary; SQA expands these; AC-1 and AC-2 are release blockers)
- AC-1 Every built-in song in the canonical catalogue validates and renders its chord rows in each applicable display mode.
- AC-2 Transposing every built-in song across supported offsets preserves valid key labels and chart column shapes.
- AC-3 v1 localStorage data (custom, removed, transpose, prefs) appears after first load of v2.
- AC-4 No network request happens for AI without a consent action, and the answering provider is shown.
- AC-5 Works offline after first visit, and works from a GitHub Pages sub-path.
- AC-6 Export → reset → import round-trip restores the library exactly.
- AC-7 Keyboard-only and screen-reader smoke tests pass, and Lighthouse a11y score is ≥ 95.

## 10. Out of scope (v2)
Accounts and cloud sync, lyrics, chord diagrams library, audio playback of songs, multi-user sharing.

## Changelog
- v1.1: applied Manager review (02).
- v1.2: applied external code review: added not-found and corrupt-data states (FR-06, NFR-12), non-colour state indicators and focus-visible everywhere (NFR-06), phone card layout below 600 px and top bar that never overflows (NFR-08), practice tempo (FR-15, Should). Rejected: `aria-pressed` on tabs (wrong ARIA pattern; tabs use `aria-selected`).
- v1.3: SW Architect gaps G-1..G-4 answered (built-in permanent delete, edited built-ins after a catalogue update, import merge rules, search-scoped prev/next). These are clarifications, not new scope.
