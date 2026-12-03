# 03 — Design: Songbook v2

Role: Designer · Input: `01-requirements.md` v1.2 · Status: **v1.1 — approved** by SW Architect (04-design-review.md); fixes A-1..A-15 apply and take precedence over the text below

## 1. Technology decisions
| Decision | Choice | Why |
|---|---|---|
| Language | Modern JavaScript (ES2022) as **native ES modules** | Runs as-is on GitHub Pages, no build step (C-2, NFR-01) |
| Types | JSDoc `@typedef` annotations | Editor help without a compiler |
| UI | No framework. Small `html` tagged-template helper that **auto-escapes** every interpolation. Views render strings into a root and use event delegation | Small, fast, safe (NFR-05, NFR-09) |
| Styles | Plain CSS split by concern, with custom-property tokens | Same identity as v1 |
| Storage | IndexedDB → localStorage → in-memory driver chain behind one async KV/records API | NFR-04, NFR-12 |
| Offline | Hand-written service worker plus web manifest | NFR-02 |
| Tests | `node --test` (Node ≥ 18), pure modules only, no npm deps | NFR-10 |
| Fonts | Self-hosted woff2 (Inter, JetBrains Mono, Noto Sans Hebrew; latin and hebrew subsets) | NFR-03 |

## 2. Repository layout
```
/                         ← GitHub Pages root
├─ index.html             app shell (static markup: top bar, drawer, stage, dialogs host, print host)
├─ manifest.webmanifest
├─ sw.js                  service worker (must sit at root for scope "./")
├─ .nojekyll
├─ README.md
├─ package.json           { "type":"module", "scripts": { "test":"node --test tests/", "serve":"python3 -m http.server 8080" } } — no deps
├─ assets/
│  ├─ icons/  icon.svg, icon-192.png, icon-512.png, maskable-512.png, apple-touch-icon.png
│  └─ fonts/  *.woff2
├─ css/  tokens.css · base.css · layout.css · components.css · sheet.css · editor.css · print.css
├─ data/ songs.json       canonical built-in catalogue, including chords and lyrics (§4)
├─ js/
│  ├─ app.js              bootstrap: load data → migrate → init store → router → SW registration
│  ├─ config.js           APP_VERSION, constants, provider defaults
│  ├─ core/               PURE (no DOM, no storage) — unit-tested
│  │  ├─ theory.js        notes, keys, tokenizer, transpose, capo
│  │  ├─ columns.js       columnsFor(song, semitones, mode)
│  │  ├─ strum.js         parseStrum
│  │  ├─ song.js          normalizeSong, validateSong, splitTitle, newId, slug
│  │  ├─ chart-text.js    paste-chart parse/format
│  │  ├─ search.js        normalizeText, matchSong, sortSongs, groupByCategory
│  │  ├─ ai-parse.js      buildUserPrompt, MASTER_PROMPT, parseAiReply → validateSong
│  │  ├─ backup.js        buildExport, parseImport (validate, dedupe, plan merge/replace)
│  │  └─ migrate-v1.js    import existing v1 browser data; not a catalogue source
│  ├─ data/
│  │  ├─ storage.js       driver chain: idbDriver | lsDriver | memDriver
│  │  └─ repo.js          Repository: merges builtin + overrides, trash, favorites, setlists, prefs; emits "change"
│  ├─ ai/providers.js     gemini, pollinations, puter adapters + runProvider(id, prompt, signal)
│  └─ ui/
│     ├─ html.js          html``, raw(), escape(), attrs()
│     ├─ router.js        hash routes → view
│     ├─ shell.js         top bar, drawer, theme, search box, banners, toasts
│     ├─ dialogs.js       confirm(), consent(), prompt() on native <dialog>
│     ├─ pulse.js         Web Audio scheduler (port of v1 Pulse) + practice tempo
│     ├─ stage-mode.js    wake lock, auto-scroll, font size
│     ├─ print.js         printSong / printSetlist / printBook
│     └─ views/ home.js · library.js · song.js · editor.js · ai-add.js · setlists.js · setlist.js · settings.js · trash.js · not-found.js
├─ tests/  *.test.js
└─ tools/  e2e/run.mjs · update_video.sh · make-icons.py
```

## 3. Architecture
```
 index.html ─► app.js ─► repo (data/) ◄── storage driver chain
                 │          ▲   │ "change" events
                 ▼          │   ▼
              router ──► view(render(state) → html string; bind delegated events)
                              │ calls pure core/* for all logic
                              └► ai/providers (only after dialogs.consent())
```
- **State**: `repo` holds persistent state. `ui state` (current route, search query, filters, sort, drawer open, pulse running) is a small object in `app.js` with `setUi(patch)`, which re-renders the active view. Re-rendering preserves the search input's focus and caret (the search box lives in the shell, outside the view root).
- **Rendering**: every view exports `render(ctx) → string` and `mount(root, ctx) → cleanup()`. The router calls the previous cleanup (stops pulse, auto-scroll, wake lock) before mounting the next view.
- **Escaping rule**: views may only build markup with `html```. `raw()` is allowed only for strings produced by `html```. This is reviewed in SQA (no other `innerHTML` assignments outside `ui/html.js#setHtml`).

## 4. Data
### 4.1 Song (normalized, as used everywhere)
```js
/** @typedef {{section:string, original:string, easy?:string, standard?:string, pentatonic:string}} Row
 *  @typedef {{id:string, category:"hebrew"|"english", artist:string, name:string, key:string, tuning:string,
 *    bpm:number, time:string, strum:string, layout:"easy"|"open"|"alt", easyKey?:string, altHeader?:string,
 *    stdHeader?:string, capo?:number, notes?:string, lyrics?:string, rows:Row[], source:"builtin"|"user"|"ai",
 *    aiProvider?:string, verified?:boolean, createdAt:number, updatedAt:number}} Song */
```
`title` is derived as `artist ? artist + " - " + name` and is not stored. The v1 local-storage migration splits old titles on the first `" - "`.

### 4.2 Built-in catalogue — `data/songs.json`
`{ "format":"songbook-catalog", "version":1, "songs":[Song…] }` with `source:"builtin"`, `createdAt:0`. This is the editable source of truth for built-in songs; chords, lyrics, and links live together in each song object.

### 4.3 Persistent stores (IndexedDB database `songbook-v2`, version 1)
| Store | Key | Value |
|---|---|---|
| `songs` | `id` | `{song: Song, trashedAt: number\|null}`. Holds user songs, **and** overrides of built-ins (same id as the built-in) |
| `setlists` | `id` | `{id, name, songIds[], createdAt, updatedAt}` |
| `kv` | string | `prefs`, `favorites` (id[]), `recent` (id[] ≤6), `transpose` ({id: int}), `meta` ({schema:1, migratedV1:true}), `consent` ({provider: true}) |

The localStorage driver mirrors the same API under the prefix `songbook2:`. The memory driver is used when both fail and shows the banner "Changes won't be saved on this device."

### 4.4 Repository API (`js/data/repo.js`)
```js
init(builtins: Song[]) → Promise<{warnings: string[]}>
list({includeTrashed=false}) → Song[]            // merged: override wins over builtin; trashed excluded
get(id) → Song|null;  status(id) → {builtin, edited, trashed}
save(song) → Promise<Song>                         // sets updatedAt; createdAt if new
trash(id) / restore(id) / purge(id)               // user song: delete; builtin: tombstone {id, hidden:true}
restoreHidden() → n      // clears builtin tombstones
revert(id)                                         // drop override of builtin
duplicate(id) → Promise<Song>
favorites: isFav(id), toggleFav(id)
recent: touch(id), recent() → Song[]
transpose: get(id) → int, set(id, n)              // clamped −11..11 ints
setlists: listSetlists(), getSetlist(id), saveSetlist(s), deleteSetlist(id)
prefs: getPrefs(), setPrefs(patch)
exportAll() → object;  importAll(obj, "merge"|"replace") → report
on("change", fn)
```

### 4.5 v1 migration (first run when `meta.migratedV1` is missing)
Read `songbook.custom.v1` (songs, `source:"ai"` because v1 only added songs via AI; `verified:false`), `songbook.removed.v1` (→ trashed ids, built-ins included), `songbook.transpose.v1`, `songbook.theme.v1`, `songbook.easy.v1` (→ `displayMode: "easy"` if "1", else "original"), `songbook.sound.v1`, and `songbook.gemini.v1` (model; the key only if `remember`). Never delete v1 keys (so you can roll back).

## 5. Core logic
### 5.1 theory.js
Port the v1 functions **verbatim in behaviour**: `parseKey, preferFlats, transposeRoot, transposeSingleChord, transposeKeyLabel, transposeHeaderKey, transposeProgression, transposeScaleText`. Add:
- `tokenize(line) → Token[]` with `{t:"chord"|"sep"|"repeat"|"arrow"|"group"|"space"|"other", v}`: hyphens are separators, newlines divide progression phrases, `->` is an arrow, `x\d+` is a repeat, `(…)`/`[…]` are groups, and slash chords such as `D/F#` remain chord tokens. `/` and `|` are no longer progression separators. `transposeProgression` is implemented on top of `tokenize`, and validation uses the same tokenizer (single source of truth). Golden tests must stay green.
- `capoSuggestion(activeKey) → {capo, shapeKey}|null`: OPEN = [C, G, D, A, E, Am, Em, Dm]. If activeKey ∈ OPEN, return null. Otherwise, for n = 1..7, return the first n where `transpose(activeKey, −n)` (spelled with sharps) ∈ OPEN.

### 5.2 columns.js
Port v1 `columnsFor` and `easyScale` exactly (modes `original | easy | both`). The view adds nothing to cell content.

### 5.3 song.js — `validateSong(input, {existingIds}) → {song, errors[], warnings[]}`
Rules from v1 `validate()`, plus: rows 1–24, section ≤40, chord progression fields ≤200, pentatonic ≤120 (empty → "—"), capo integer 0–11, notes ≤500, artist ≤80, name 1–100. Errors are per field: `{field:"rows.3.original", msg}`, so the editor can highlight them.

### 5.4 chart-text.js
Line format: `Section: col2 | col3 | pentatonic`. For `open`: `Section: chords | pentatonic`. Chord phrase line breaks are serialized as `\n` within a column. The song view renders each newline as a new phrase and omits the stored hyphen separators between chord buttons. Blank lines are ignored. `format(song)` produces the same text, and `parse(text, layout)` gives rows plus per-line errors.

### 5.5 search.js
`normalizeText` = v1 `norm` (NFKD, strip niqqud U+0591–05C7 and combining marks, lowercase, collapse spaces). Haystack: artist, name, key, tuning. Matching: every query word must appear (AND). Sort comparators use `Intl.Collator("he")` / `Intl.Collator("en")` per category.

## 6. AI subsystem
- `MASTER_PROMPT` lives in `core/ai-parse.js` (v1 text with the glue bug fixed: a newline before "* Pentatonic Column").
- Flow (`views/ai-add.js`):
  1. Form (language, artist, name, notes), validated before continuing.
  2. Build the ordered provider list from prefs (enabled only; Gemini only if a key exists).
  3. For each provider: if `consent[provider]` isn't set, `await dialogs.consent({provider, sends, loadsScript})`, which returns `"once" | "always" | "cancel"`. Cancel stops everything.
  4. Progress panel: "Asking <Provider>… 12 s" with a Cancel button (AbortController, 45 s timeout).
  5. On failure: show the reason, then ask "Try <next provider>?" (step 3 consent applies). If none are left, show the error plus the manual route.
  6. On success: `parseAiReply(text, ctx)`, then open the **editor** pre-filled with `source:"ai", aiProvider:"<Provider> (<model>)"`, `verified:false`, and a banner.
- Manual route: Copy prompt and Paste reply, then the same `parseAiReply`, then the editor (`aiProvider:"Manual (pasted)"`).
- Gemini key: held in memory, persisted in `kv.prefs.ai.key` **only** if "Remember on this device" is ticked. It is never included in an export.
- CSP (meta tag in index.html):
  `default-src 'self'; script-src 'self' https://js.puter.com; connect-src 'self' https://generativelanguage.googleapis.com https://text.pollinations.ai https://puter.com https://api.puter.com https://*.puter.com; img-src 'self' data:; style-src 'self'; font-src 'self'; frame-src https://puter.com https://*.puter.com; base-uri 'none'; form-action 'none'`

## 7. UI design
### 7.1 Routes
| Hash | View |
|---|---|
| `#/` | Home: search hint, ★ Favorites strip, Recently opened, Setlists, language cards with counts |
| `#/hebrew`, `#/english` | Library grid (filters: ★ / layout / mine; sort menu) |
| `#/song/:id` | Song sheet |
| `#/song/:id/edit` · `#/new` · `#/new/ai` | Editor · empty editor · AI add |
| `#/setlists` · `#/setlist/:id` · `#/setlist/:id/play/:n` | Setlists · edit setlist · play (song sheet with setlist nav) |
| `#/settings` · `#/trash` | Settings · Trash |
| anything else / missing id | Not found |

While a search query is active, the drawer list and the stage show **results grouped by language** (Hebrew, then English). Clearing the query restores the route view.

### 7.2 Layout
- **≥ 900 px**: top bar (56 px), then a two-column workspace: drawer list (300 px, sticky, with the tabs Hebrew | English | ★ | Setlists, scrollable list, and a "+ Add" split button at the bottom) and the stage (max content 1100 px).
- **< 900 px**: the drawer is an off-canvas overlay (`inert` when closed, focus trapped, Esc and backdrop close it). The top bar shows ☰, title, a 🔍 that expands the search over the title, and ⚙. The theme toggle sits at the drawer bottom.
- **< 600 px**: the chord table renders as cards: `<section class="row-card"><h4>Verse</h4><dl><dt>Original (Key: Fm)</dt><dd>…</dd>…</dl></section>`. The same `columns` data feeds both renderers.

### 7.3 Song sheet anatomy
```
[← Back]  Artist                                [★] [✎ Edit] [⋯ More: Duplicate · Add to setlist · Print · Delete]
Song name (h2, dir=auto)                       [AI badge if unverified]
[Original | Easy | Both] (segmented, easy/alt only)      Transpose [−] +2 [+] [Reset]
Key Fm→Gm · Tuning · 130 BPM · 4/4 · Capo hint: "Capo 3 → play Em shapes"
Strum: ↓ ↓ ↑ ↑ ↓ ↑   [▶ Pulse] [Sound ✓] Practice [−] 100% [+]
Chord table / cards
[‹ Previous]   3 / 21  (or Setlist "Friday" 3 / 12)   [Next ›]          [⛶ Stage mode]
```
Stage mode is a fullscreen class on the sheet. It hides the chrome and shows a floating bar with A− A+, ▶ auto-scroll with speed 1–10, prev/next, and exit. Space pauses scrolling and Esc exits.

### 7.4 Editor anatomy
Two panes (stacked below 900 px): **Form** (song fields; layout radio, which reveals easyKey or alt headers; a rows table with [↑][↓][✕] per row and [+ Row]; a "Paste chart" toggle that swaps the rows table for a textarea; Verified checkbox for AI songs) and a **Live preview** (columns render, original mode, st 0). Errors show inline next to fields plus a summary at the top. Save is disabled while there are errors. Leaving with unsaved changes opens a confirm.

### 7.5 Visual tokens
v1 tokens are kept (`--brand-forest #15382e`, `--accent-gold #be9248`, `--bg-canvas #f4f1ea`, …, plus the dark set). New tokens: `--focus-ring: 0 0 0 3px var(--accent-gold-bright)`, `--marker-w: 4px`. The selected list item gets a forest background plus a gold 4 px left marker (non-colour cue: shape). The active tab gets a 3 px underline. The active beat gets scale(1.15) plus a 2 px outline. Spacing uses a 4 px grid. Radii are 6/10/16.

### 7.6 Feedback
- **Toasts**: polite live region, 5 s, with optional Undo (for trash and remove from setlist).
- **Banners**: storage problems, update available.
- **Dialogs**: native `<dialog>` with `aria-labelledby`, initial focus on the safest button, and focus returned to the trigger.

## 8. Print
`print.js` renders into `#printHost` (hidden on screen), adds `body.printing`, calls `window.print()`, and clears everything on `afterprint`. Song blocks use `break-inside: avoid` on rows and headers. The book gets a cover, a TOC (numbered list with section numbers; page numbers aren't possible in browser print, so the TOC lists numbers and titles), sections ordered by artist, and mode `both`. Everything is black and white, with chord cells in a monospace font.

## 9. Service worker
- `CACHE = "songbook-" + APP_VERSION`. On install, precache the list in `sw.js` (all shell files, CSS, JS, fonts, icons, `data/songs.json`). On activate, delete old `songbook-*` caches.
- Fetch handling: same-origin GET is cache-first with network fallback. Navigation requests fall back to cached `./index.html`. Cross-origin requests (AI) pass through and are never cached.
- Update: the app listens for `registration.waiting`, shows the banner "New version available [Reload]", then posts `SKIP_WAITING` and reloads on `controllerchange`.

## 10. Testing strategy (feeds SQA)
- Catalogue chart invariants: for each built-in song × st ∈ [−11..11] × mode ∈ {original, easy, both}, verify columns and cells remain structurally consistent (`tests/catalog-chart.test.js`).
- Unit tests: tokenizer, capo, validateSong (each rule), chart-text round trip, search (niqqud, AND, case), backup round trip and bad files, migrate-v1 with fixture localStorage, ai-parse (fenced JSON, prose around JSON, bad shapes).
- Browser checks (SQA): flows from requirements §6.2, responsive at 320/600/900/1440, keyboard-only, dark mode, offline reload, sub-path serving (`http://localhost:8080/sb/`).

## 11. Architect fixes (summary, normative)
- No `style=` in templates; dynamic styles go through the CSSOM (A-1).
- `sw.js` VERSION equals `config.js` APP_VERSION; the precache list equals the files on disk, enforced by a test (A-3).
- The editor never fully re-renders on input (A-4). Pulse uses class toggles only (A-5).
- Storage driver chain with a 3 s IDB timeout and probe writes (A-6). Wake Lock re-acquire (A-7).
- Import hardening (A-8). The original v1 parity tooling was retired when the catalogue became the sole source of truth. Modulepreload (A-10).
- `innerHTML`, `insertAdjacentHTML` and `outerHTML` appear only in `ui/html.js`, enforced by a test (A-11). OFL fonts (A-12). Light-only print (A-13). Bounded setlist index (A-14). `html``` semantics (A-15).
