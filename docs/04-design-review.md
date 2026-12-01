# 04 — Design Review (SW Architect)

Reviewed: `03-design.md` v1.0 against `01-requirements.md` v1.2 · Verdict: **Approved after fixes** (design v1.1, requirements v1.3)

## A. Design findings (fixed in 03-design v1.1)
| # | Sev | Finding | Fix |
|---|-----|---------|-----|
| A-1 | High | CSP `style-src 'self'` blocks `style="…"` attributes in rendered markup (v1 used them, e.g. the empty-list item). | Rule: no `style=` attributes in templates. Dynamic values (stage font size, scroll) are set through the CSSOM (`el.style.setProperty`), which CSP allows. A static test greps templates for `style=`. |
| A-2 | High | `*.puter.com` doesn't match the apex `puter.com`, and puter.js may inject its own styles, iframes and popups. | Add `https://puter.com https://api.puter.com` to `connect-src` and `frame-src`. Puter is **best effort**: its failure goes through the normal "try next provider?" flow. Documented in Settings. |
| A-3 | High | Cache-first service worker plus version in two places causes stale-app risk. The browser only updates the SW when the bytes of `sw.js` change. | `sw.js` holds `const VERSION`, and `js/config.js` holds `APP_VERSION`. A unit test asserts they're equal **and** that the precache list exactly matches the files on disk under `js/ css/ assets/ data/` plus the root files (a missing entry breaks offline; a 404 entry breaks SW install). |
| A-4 | High | Re-rendering the whole view on each keystroke in the editor would lose focus and caret. | The editor renders once. Input events update the model plus only the preview container and error nodes. Row add, remove and reorder re-render the rows `<tbody>` and restore focus to the equivalent control. |
| A-5 | Med | Pulse step highlighting must not re-render the sheet (timing jitter, focus loss). | Keep the v1 approach: toggle classes on `.strum-beat` nodes. Pulse state lives in `pulse.js`, and the view's cleanup stops it. |
| A-6 | Med | IndexedDB can hang or throw (Firefox private mode, Safari quirks, blocked upgrades). | `idbDriver.open()` races a 3 s timeout. On error or timeout, fall back to `lsDriver` (probe write/read/delete), then `memDriver`. The banner reports which driver is in use when it isn't IDB. |
| A-7 | Med | Wake Lock is released when the tab is hidden. | `stage-mode.js` re-acquires it on `visibilitychange` → visible while stage mode is active. If the API is missing, it fails silently and shows the hint "Keep screen on isn't supported here". |
| A-8 | Med | Import is an untrusted input (size, shape, huge strings). | Reject files over 5 MB and wrong `format`. Every song goes through `validateSong`. Invalid songs are skipped and listed in the report. Setlist song IDs that don't resolve are dropped. Prefs are whitelisted per key. |
| A-9 | Med | Golden parity must use exactly what v1 rendered, including its `toSong` normalisation. | `tools/golden-v1.mjs` evaluates the legacy script's `RAW_SONGS`, `toSong`, `MusicTheoryEngine`, `easyScale` and `columnsFor` in `node:vm`, using source extracted by markers, not re-typed. |
| A-10 | Low | About 35 ES modules, so first load is a request waterfall. | Add `<link rel="modulepreload">` for `app.js` and core modules in `index.html`. Only the first visit is affected; after that the SW serves everything. |
| A-11 | Low | Protecting against unescaped `innerHTML` relies on discipline. | Static test: `innerHTML`, `insertAdjacentHTML` and `outerHTML` may only appear in `js/ui/html.js`. |
| A-12 | Low | Fonts are licensed (OFL). | Ship `assets/fonts/OFL.txt`. Use `font-display: swap`. Download latin and hebrew subsets only. |
| A-13 | Low | The print output follows dark theme or stage-mode styles. | `print.css` resets to light tokens and hides everything except `#printHost`. |
| A-14 | Low | The setlist play index is unbounded in the URL. | 1-based. Outside the range, or a setlist with no live songs, shows the Not-found view with a link to the setlist. |
| A-15 | Low | `html``` must handle arrays, null and false cleanly. | Arrays are joined, null/undefined/false render as empty, numbers are converted with String. Covered by unit tests. |

## B. Requirements gaps → raised with the Application Engineer
| # | Question | App Engineer answer (now in requirements v1.3) |
|---|----------|-----------------------------------------------|
| G-1 | FR-23: what does *permanent delete* do for a **built-in** song? It ships in `songs.json`, so it can't really be removed. | It becomes **permanently hidden**: a tombstone record is kept. Settings → Library → "Restore hidden built-in songs (N)" brings them back. User songs are truly removed. |
| G-2 | FR-22: if a later app version changes a built-in song that the user has edited, which version wins? | **The user's edit wins.** The sheet shows nothing extra. "Revert to original" in the editor restores the *current* shipped version. |
| G-3 | FR-52 merge: how are conflicts resolved for the same ID? | Songs and setlists: the record with the newer `updatedAt` wins (ties go to the local one). Favorites: union. Transpose: imported values only fill IDs not set locally. Trash/tombstones: union. Prefs: not changed in merge mode, replaced in replace mode. The preview shows counts: added / updated / skipped / invalid. |
| G-4 | FR-04: when a search is active and the user opens a song, what happens to prev/next? | Prev/next follow the **search results within that song's language** (same as v1). |

These clarify existing scope without adding features, so Manager re-approval isn't needed (per the 02 process note). They are recorded in the requirements changelog.

## C. Verdict
The design satisfies every Must/Should requirement (traceability spot-check: FR-01..64, NFR-01..12). After fixes A-1…A-15 and gaps G-1…G-4, it is **approved for implementation**.
