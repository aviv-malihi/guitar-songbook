# 06 — SQA Test Plan: Songbook v2

Role: SQA · Traces to `01-requirements.md` v1.3 · Environment: Chrome (headless via Playwright), app served from a **sub-path** (`http://localhost:8765/sb/`) to mimic GitHub Pages. Viewports: 320, 375, 600, 900, 1440. Fresh profile per suite unless noted.

Global pass criteria for every case: **0 console errors, 0 CSP violations, 0 uncaught promise rejections**. No horizontal page scroll at any viewport. Every interactive element is reachable by Tab and shows a visible focus ring.

## 1. Automated (node --test)
| ID | Covers | Check |
|----|--------|-------|
| U-1 | AC-1, AC-2 | catalog-chart.test.js: all built-in songs × 23 offsets × 3 modes produce consistent chart column shapes |
| U-2 | NFR-10 | all unit suites green |
| U-3 | A-3, A-11, A-1 | static.test.js green |

## 2. Library & navigation
| ID | Req | Steps | Expected |
|----|-----|-------|----------|
| L-1 | FR-08 | Open `#/` fresh | Home shows the search hint, empty-state Favorites/Recent/Setlists with actions, and Hebrew 21 / English 26 cards |
| L-2 | FR-01/02 | Open `#/hebrew`, `#/english` | 21 and 26 songs. Each row shows name, artist and key. Badges appear where applicable |
| L-3 | FR-03 | Sort by name, key, BPM, recent | Order changes correctly. Hebrew uses he collation. The default is artist then name |
| L-4 | FR-04 | Search "davidi"/"דוידי", "fm", "C#", Hebrew with niqqud, two words | Results appear in both languages, grouped. AND semantics. Count shown |
| L-5 | FR-04 | Press `/` outside an input, then type `/` inside the search box, then Esc | First focuses search. Inside the box, `/` is typed literally. Esc clears and restores the previous view |
| L-6 | FR-04 | Search for a nonsense string | Empty state with a "Clear search" action |
| L-7 | FR-05 | Toggle ★, layout filter, Mine | The list filters. Combined filters work. The empty state offers to clear filters |
| L-8 | FR-06 | Open song → Back → Forward → reload on `#/song/<id>` | History works and reload restores the same song |
| L-9 | FR-06 | Open `#/song/does-not-exist`, `#/foo`, `#/setlist/x/play/99` | Not-found view with Home link. No blank page, no error |
| L-10 | FR-07, G-4 | In a song, press → / ← and the Next/Prev buttons. Repeat while a search is active | Moves through the category list, or through search results in that language. Disabled at the ends |
| L-11 | NFR-08 | 375 px: open the drawer with ☰, Tab cycles inside it, then Esc. Repeat with a backdrop click | Focus is trapped while open and returns to ☰ on close. Content behind is inert |

## 3. Song sheet
| ID | Req | Steps | Expected |
|----|-----|-------|----------|
| S-1 | FR-10 | Open `udi-davidi-reu-beori` | Title (dir auto), artist shown **once**, Active Key Fm, Standard, 130 BPM, 4/4 |
| S-2 | FR-11/12 | Switch Original / Easy / Both on an easy song and an alt song; Original only on an open song | Headers and cells match columnsFor for that mode. The mode is remembered globally after reload. Open songs show no toggle |
| S-3 | FR-13 | Transpose +2 on the Fm song | Key shows Gm. The first chord row is "D7 - Bb - Eb - Gm x2" and the pentatonic is "Gm \| Pos 1, 4 (Easy: Am)". The readout shows +2 |
| S-4 | FR-13 | Press + 12 times, and − 12 times | Clamped at +11 / −11. The buttons disable at the limits |
| S-5 | FR-13 | Easy mode on an easy-layout song | Transpose is disabled with a note explaining why. Easy chords are not changed |
| S-6 | FR-13 | Transpose, reload, then open another song | Transpose is per song and persisted |
| S-7 | FR-14 | Fm at 0 / Am / G songs | "Capo 1 → play Em shapes" / hidden / hidden. It updates when you transpose |
| S-8 | FR-15 | Pulse ▶, then navigate away, hide the tab, print | The beat highlight moves (enlarged + outline, not colour only). Pulse stops in all 3 cases. The Sound toggle mutes |
| S-9 | FR-15 | Practice tempo −/+ | 50–150 % in 10 % steps. Label "Practice 80 % · 104 BPM" |
| S-10 | FR-16 | Stage mode: A+/A−, auto-scroll ▶ at speed 5, Space, Esc | Font changes and persists. The page scrolls. Space pauses. Esc exits. No console error if Wake Lock is unavailable |
| S-11 | FR-17 | ★ on the sheet and in the list | Toggles. Appears in Home Favorites and survives reload |
| S-12 | NFR-08 | 320/375 px song sheet | Rows render as cards, no 2D scrolling, the top bar doesn't overflow, the title is readable |
| S-13 | NFR-07 | Hebrew song at 1440 | The title block is consistently aligned. Chords are LTR-isolated |

## 4. Editor, add & trash
| ID | Req | Steps | Expected |
|----|-----|-------|----------|
| E-1 | FR-20 | + Add → Manual. Fill an open-layout song with 2 rows. Save | The sheet opens. "Mine" badge. Listed in the right category in sort order |
| E-2 | FR-21 | Clear the key, set BPM 10, set time "x" | Inline field errors, an error summary, Save disabled. Fixing them re-enables Save |
| E-3 | FR-21 | Type a chord "Hxyz" | A warning, not an error. Save is allowed |
| E-4 | A-4 | Type continuously in the Artist field and a row cell | Focus and caret stay put. The preview updates |
| E-5 | FR-20 | Rows: add, move up/down, delete. Switch layout easy → alt → open | Fields show and hide correctly. Data in shared fields is kept |
| E-5a | FR-20 | Enter multiple chord phrases on separate lines in Original/Easy/Standard | Preview and song page show a new progression line for each newline, omit hyphen separators, and keep slash chords such as D/F# intact |
| E-6 | FR-20 | Paste chart: switch to text, edit a line, switch back | The rows reflect the text. A bad line shows a line-numbered error |
| E-7 | FR-22, G-2 | Edit a built-in (change a chord) → Save → "Edited" badge → Revert to original | The change shows, then reverts. The badge disappears |
| E-8 | FR-20 | Edit, then navigate away without saving | Discard confirm. Cancel stays with the edits intact |
| E-9 | FR-23 | Delete a user song → Undo toast. Delete again → Trash → Restore. Delete → Delete permanently | Undo restores. Restore works. Permanent delete removes it |
| E-10 | FR-23, G-1 | Delete a built-in → Trash → Delete permanently → Settings "Restore hidden built-ins (1)" | The song is hidden, then comes back |
| E-11 | FR-24 | Duplicate | A copy with a new id opens. The original is unchanged |

## 5. AI add (network mocked by Playwright `page.route`)
| ID | Req | Steps | Expected |
|----|-----|-------|----------|
| A-1 | FR-31, AC-4 | Fill the form → Generate | The consent dialog names the provider and the exact text from M-11. **No request is sent before Send** (route spy) |
| A-2 | FR-31 | Cancel in consent | No request. Message "cancelled before anything was sent" |
| A-3 | FR-33 | Mock Pollinations returning a valid chart | The editor opens pre-filled with the banner "Generated by Pollinations (…)" and the AI badge. Not saved until Save |
| A-4 | FR-32 | Mock Pollinations 500 | Error shown, plus the prompt "Try Puter next?". Declining stops. Nothing is sent to Puter |
| A-5 | FR-35 | Mock a slow provider. Press Cancel during progress | The request is aborted and the UI returns to the form. The elapsed counter stops |
| A-6 | FR-35 | Provider timeout (mock hang, shortened timeout) | Treated as a failure. The user is offered the next provider (not silently stopped) |
| A-7 | FR-31 | "Always allow" for Pollinations, then generate again | No consent dialog the second time. Revoke in Settings, and it asks again |
| A-8 | FR-34 | Copy prompt. Paste reply with a fenced JSON reply and with garbage | Valid → editor with "Manual (pasted)". Garbage → readable error |
| A-9 | FR-36 | Enter a Gemini key without Remember, then reload | The key is gone. With Remember it persists. "Forget key" clears it. The key is never in an export |
| A-10 | FR-33, M-10 | Save the AI song, then tick Verified | The AI badge disappears |

## 6. Setlists, print, backup, settings
| ID | Req | Steps | Expected |
|----|-----|-------|----------|
| P-1 | FR-40 | Create "Friday", add 3 songs (from the sheet More menu and from the setlist), reorder with buttons, rename | Order persists after reload |
| P-2 | FR-41 | ▶ Play | `#/setlist/<id>/play/1`. Shows "1 / 3". Next goes through setlist order. Stage mode works |
| P-3 | FR-40 | Trash a song that is in a setlist | It is skipped in play. The count is adjusted. No crash |
| P-4 | FR-50/51 | Print song, setlist, book (intercept `window.print`) | `#printHost` has the content. The book has a cover, a numbered TOC, 21 + 26 songs sorted by artist, and both modes. print.css light |
| P-5 | FR-52, AC-6 | Export → Reset all (type RESET) → Import (Replace) | The library is identical: custom songs, edits, favorites, setlists, transpose |
| P-6 | FR-52, G-3 | Import a file with a newer and an older version of a song, plus an invalid song | The preview counts are correct. Merge applies the newer version, skips the older one, and lists the invalid one |
| P-7 | FR-52 | Import a non-JSON file, the wrong format, and a file over 5 MB | A clear error. Nothing changes |
| P-8 | FR-60 | Theme system/light/dark | Applied and persisted. Dark contrast is OK |
| P-9 | FR-61/62 | Settings → Master prompt (copy), About | The prompt has "here]\n\n* Pentatonic" (glue bug fixed). Version 2.0.0, counts, storage kind |

## 7. Platform
| ID | Req | Steps | Expected |
|----|-----|-------|----------|
| X-1 | NFR-02, AC-5 | Load once, then go offline (`context.setOffline(true)`), reload, open a song | Fully works offline |
| X-2 | NFR-02 | Bump the version in a temp copy of sw.js and reload | The "New version available" banner appears. Reload activates it |
| X-3 | NFR-04, AC-3 | Seed v1 localStorage keys (custom song, removed id, transpose, theme dark, easy 1) then first load | All of it is reflected. The v1 keys still exist |
| X-4 | NFR-12 | Seed corrupt `songbook2:` / IDB records. Block IndexedDB | Banner shown. The app is usable on built-in data |
| X-5 | NFR-01 | Every request in the network log | All same-origin under `/sb/`. No requests to fonts.googleapis or a CDN |
| X-6 | NFR-06 | axe-core is not available offline, so manual checks: tab order on home, sheet, editor, dialogs. aria-current/aria-selected. Labels on icon buttons | All interactive elements are labelled and focus is visible |
| X-7 | NFR-05 | Measure DOMContentLoaded→first view on a cold load. Time search input → render with 47 songs | First view in under 1.5 s locally. Search in under 50 ms |
