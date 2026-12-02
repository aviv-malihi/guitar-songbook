# 02 — Requirements Review (Application & Marketing Manager)

Reviewed: `01-requirements.md` v1.0 · Verdict: **Approved with changes** (applied in v1.1)

## Overall
Strong, well-traced document. It keeps everything v1 does well (theory engine, layouts, RTL, a11y) and fixes the real pains: data that is locked in or lost, silent AI fallbacks, and no offline use. The constraints from the owner (single user, GitHub Pages, consented AI, manual edit) are all covered.

The main risk is **scope creep for a one-person tool**. Cutting to a sharp MVP gets a better result sooner.

## Findings
| # | Area | Finding | Decision |
|---|------|---------|----------|
| M-1 | Scope | FR-42 (per-setlist-entry transpose) adds data complexity for little value. The per-song transpose already covers it. | **Defer** to v2.1 |
| M-2 | Scope | FR-14 capo helper is nice but needs careful music logic. Risk of wrong advice. | **Keep, simple form**: for the active key, show at most one suggestion "Capo N → play in <open key>" using the open keys C, G, D, A, E, Am, Em, Dm. Hide it when the key is already open. |
| M-3 | Scope | FR-16 auto-scroll: keep it, it matters on stage. Speed 1–10 with Space to pause. | Keep |
| M-4 | Scope | FR-03 "recently added" sort is meaningless for the 47 built-ins with no date. | Built-ins get `createdAt: 0`, so they sort last under "recently added". Keep. |
| M-5 | Scope | FR-53 single-song import/export: low value for a single user. FR-52 covers backup. | **Defer** to v2.1 |
| M-6 | UX | The first screen matters. v1 opened on a list with no context. | The landing view (no song selected) shows: quick search, ★ Favorites row, Recently opened (last 6), and setlists. Then the language tabs. **Add FR-08 Home view.** |
| M-7 | UX | Too many top-bar buttons on mobile. | Mobile top bar: ☰, title, search icon, ⚙ only. Theme lives in Settings plus a quick toggle in the drawer. |
| M-8 | UX | Editor rows are tedious on a phone. | Add **"Paste chart" bulk entry** in the editor: one row per line, `Section: chords | easy | pentatonic`. **Add to FR-20.** |
| M-9 | Branding | The name and identity are good. Keep "SONGBOOK \| AVIV MALIHI" and the forest and gold palette. | Keep. Add a favicon/app icon (gold "S" monogram on forest), OG/Twitter meta tags so the GitHub Pages link previews nicely, and a `README.md` with a screenshot and live link. **Add FR-63.** |
| M-10 | Trust | AI charts can be wrong, and the owner must know which ones came from AI. | Songs keep a permanent "AI" badge until the user marks them "Verified" in the editor. **Add to FR-02 / FR-33.** |
| M-11 | Privacy | Consent wording must be plain. | Text: "This sends the artist, song name and your notes to <Provider> to generate chords. Nothing else is sent." Approved. |
| M-12 | Launch | Deploying to GitHub Pages must be trivial. | Add **FR-64**: README section "Publish on GitHub Pages" (push, then Settings → Pages → Deploy from branch `main` / root). The app works without any configuration. |
| M-13 | Quality | AC-1 and AC-2 (parity with v1) were the main safeguards during the rewrite. | Historical recommendation superseded by the single-source catalogue: exact v1 parity tooling was removed; current chart invariants are covered by `tests/catalog-chart.test.js`. |

## Priorities (MoSCoW)
- **Must**: FR-01..08, 10..13, 15, 17, 20..23, 30..36, 40..41, 50..52, 60..64; NFR-01..11
- **Should**: FR-14 (simple), 16, 24
- **Deferred (v2.1)**: FR-42, FR-53

Approved for design once v1.1 includes the changes above.
