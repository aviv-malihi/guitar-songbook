# Songbook v2 SQA report

**Plan:** `docs/06-test-plan.md` (unchanged)  
**Runs:** `node --test tests/`; `node tools/e2e/run.mjs`  
**Result:** Unit tests **84/84 passed**; E2E **67/67 logged cases passed**, 0 failed. The two viewport screenshot runs and extra English-sheet screenshot are logged separately. Each E2E case also checked browser console errors, CSP violations, uncaught rejections, and horizontal overflow at 320, 375, 600, 900, and 1440 px.

## Case results

| ID | Result | Evidence / notes |
|---|---|---|
| U-1, U-2, U-3 | PASS | `node --test tests/` passed during the E2E run. |
| L-1–L-11 | PASS | Home, library navigation/search/filtering, routing, and responsive checks. |
| S-1–S-13 | PASS | Sheet controls, transpose bounds, layout modes, navigation, print/pulse, stage mode, persistence, and Hebrew alignment. Hebrew title and artist computed RTL with start alignment. |
| E-1–E-11 | PASS | Editor validation, live preview, drafts, save/revert, trash/restore/permanent delete, and duplicate flows. |
| A-1–A-10 | PASS | Consent-before-request, provider mocks/fallback/timeout/cancel, manual AI route, generated draft review, and consent revoke. |
| P-1–P-9 | PASS | Setlist CRUD/play/reorder, print, backup replace/merge, reset/restore, dark theme, clipboard, and import/export. |
| X-1–X-7 | PASS | Offline navigation after service-worker control, update banner, v1 migration, corrupt/local-storage fallback, sub-path request containment, focus/labels, and performance budgets. |

## Defects found and fixes

| Finding | Case(s) | Root cause | Fix |
|---|---|---|---|
| R-1 | L-1, L-2 | Brand text lacked contrast and could crowd the narrow top bar. | Applied legible theme-aware styling and compact-width brand behavior. |
| R-2 | L-1, L-11 | Theme toggle exposed an ambiguous glyph and did not consistently name the selected theme. | Replaced the glyph with sun/moon icons, a visible drawer label, and a theme-specific accessible name. |
| R-3 | L-1, L-11 | Sidebar content did not fill the viewport and its utility actions scrolled away. | Made the desktop sidebar viewport-height with an independently scrolling list and pinned actions. |
| R-4 | S-13 | Artist appeared twice and title/artist direction was inconsistent for Hebrew. | Rendered the artist once and applied `dir="auto"`/start alignment to each title line. |
| R-5 | S-1–S-5 | Transpose readout/limits and narrow-screen layout needed parity and accessibility corrections. | Added the label, Original/signed readout, polite key announcement, limits, and wrapping controls. |
| R-6 | A-6 | Provider timeout was indistinguishable from user cancellation, stopping fallback. | Added explicit cancellation state; timeout now follows provider-failure fallback. |
| R-7 | A-1–A-10 | AI parsing was dynamically imported in repeated paths. | Consolidated to one static import. |
| R-8 | U-3 | Bootstrap owned view-specific actions and exceeded the maintainability target. | Moved action wiring and cross-cutting flows into view/UI modules; `js/app.js` is 241 lines. |
| SQA-1 | L-8, S-10 | Transpose controls exceeded the available width at 320 px. | Allowed the control group to wrap and reduced its narrow-screen minimum width. |
| SQA-2 | E-5 | An incomplete alternate-layout editor draft could call `.match()` on an absent header. | Made column derivation tolerate an empty draft header. |
| SQA-3 | A-7 | Revoking provider consent deep-merged the old `true` value back into preferences. | Persisted explicit `false` on revoke and added a repository test. |
| SQA-4 | P-2 | Setlist playback rendered the song sheet under setlist routing, but the setlist view lacked song-sheet action handlers. | Merged shared and song-view actions into the setlist view. |
| SQA-5 | All cases | When service workers were blocked, registration returned `undefined` and `.waiting` caused a banner with raw JS error details. | Return silently for a falsy registration and show only the generic offline-unavailable message for actual failures. Added a global visible-banner assertion, with X-2/X-4 as explicit exceptions. |
| SQA-6 | X-1, X-2 | X-1 registered its worker directly in the test, bypassing application registration. | Both offline/update scenarios now wait for the worker registered by the app; X-1 then switches the controlled page offline. |
| SQA-7 | L-1, L-11 | The top-bar brand inherited link underlining. | Removed the underline and retained a visible focus ring. |
| SQA-8 | A-1 | AI progress/timer started before provider consent, implying a request had begun. | Added an approval-wait state without timer or request Cancel; elapsed time starts only after consent. |
| SQA-9 | P-8 | The sound toggle and some dark-theme text did not meet contrast requirements. | Updated active-toggle and active-tab colors; P-8 now computes WCAG contrast against effective ancestor backgrounds in both themes. |
| SQA-10 | P-9 | Settings linked to the generic GitHub homepage. | Added empty `REPO_URL` configuration; About hides the link until the owner sets it. Documented the setting in README. |
| SQA-11 | L-1, L-11, S-12, S-13, E-1, A-1, P-8, S-10 | Full-page captures distorted the sticky sidebar, and mobile home was captured during the drawer transition. | Re-captured key evidence at viewport size after 400 ms settling and asserted that the closed mobile drawer is fully off-canvas and hidden. |
| SQA-12 | X-2 | The update test changed `sw.js` in the same one-second bucket used by Python's `SimpleHTTPRequestHandler` `Last-Modified` header. The browser's update check received `304 Not Modified`; instrumented lifecycle showed only the original activated worker, with no `updatefound`, installing, or waiting worker, so the app never received an update event. | Set the temporary worker mtime beyond the prior HTTP timestamp, verify the served copy contains the bumped version, use a unique temp directory and ephemeral port with startup validation, and clean up the child/server directory. Hardened app detection to recheck waiting/installed/active state on updatefound, controllerchange, visibility, and focus. |

## Manual review and screenshots

- **S-13 alignment:** checked Hebrew title and artist computed direction/alignment and captured the sheet.
- **X-6 accessibility:** checked visible controls have accessible labels, Tab reaches a visible focus indicator, and captured focus states.
- **P-8 contrast:** measured real WCAG ratios for body/muted text, regular/primary/danger buttons, selected/unselected tabs, badge, chord cell, capo hint, banner, and toggle On/Off in light and dark themes. Every sample met the applicable 4.5:1 (or large-text 3:1) threshold.
- **X-1/X-2:** used the app's service-worker registration; X-2 used a temporary copy with a bumped version, leaving the real `sw.js` version unchanged. Instrumentation recorded the worker transition from `updatefound` through `installed` to `controllerchange`, with HTTP 200 for the changed script.
- **X-2 stability:** **10/10** consecutive isolated runs passed. Before the fix, the failing trace showed `GET /sb/sw.js` → `304` and no update lifecycle events; each passing trace showed `GET /sb/sw.js` → `200` and `updatefound` → `installed` → `controllerchange`. Logs: `/tmp/sb-qa/x2-stability-1.log` through `x2-stability-10.log`.

Screenshots are in `/tmp/sb-qa/`:

- Home: `home-1440.png`, `home-375.png`, `drawer-375-open.png`
- Hebrew sheet: `song-he-1440.png`, `song-he-375.png`
- English sheet: `song-en-1440.png`, `song-en-375.png`
- Editor: `editor-1440.png`
- AI consent: `ai-consent-1440.png`
- Dark theme: `dark-song-1440.png`, `dark-settings-1440.png`
- Stage mode: `stage-mode-1440.png`
- Focus evidence: `focus-editor.png`, `focus-song.png`
- Machine-readable case log: `results.json`; full console log: `e2e-final.log`

### P-8 contrast results

All ratios are at least 4.5:1; none required the large-text exception.

| Element | Dark | Light |
|---|---:|---:|
| Body text | 15.32:1 | 14.56:1 |
| Muted text | 6.77:1 | 4.75:1 |
| Button | 13.66:1 | 16.28:1 |
| Primary button | 6.28:1 | 12.83:1 |
| Danger button | 6.49:1 | 6.49:1 |
| Selected tab | 13.66:1 | 12.71:1 |
| Unselected tab | 8.75:1 | 6.88:1 |
| Badge | 7.62:1 | 5.62:1 |
| Chord cell | 13.66:1 | 16.28:1 |
| Capo hint | 10.25:1 | 14.34:1 |
| Banner | 7.47:1 | 5.49:1 |
| Toggle On | 7.27:1 | 10.09:1 |
| Toggle Off | 13.66:1 | 16.28:1 |

## Open items

None.

## Lead review addendum (final)
- SQA-13: the service worker called `skipWaiting()` on install, so a new version activated and deleted the old cache while an older page was still open. That deviates from design §9. Fix: removed the auto `skipWaiting()`. The update now waits until the user presses "Reload to update" (which sends SKIP_WAITING). X-1 passed 1/1 and X-2 passed 3/3 after the change.
- Lead CSS fixes: `.capo-hint` contrast in dark theme; sticky editor preview at ≥900 px.
- Final gate: `node --test tests/` 84/84; `node tools/e2e/run.mjs` 67/67 PASS (`/tmp/sb-qa/e2e-final2.log`).
