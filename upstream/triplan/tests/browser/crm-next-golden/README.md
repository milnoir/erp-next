# CRM Next golden reference

Parity oracle for behavior-preserving CRM Next refactors (#1017, splitting the shared core
out of Triplan code) and for ERP Next, which copies that core. It records every CRM Next
page and the key record states from the local synthetic preview
(`scripts/preview-crm-next.py`) and compares later code against them.

Needs Python 3 with Pillow and a local Chrome or Edge (or `CRM_NEXT_GOLDEN_BROWSER` set to
the executable). No Node package, no network, no WordPress.

```powershell
# Compare a change with its base branch: records the base in a temporary worktree first.
python tests/browser/crm-next-golden/capture.py --baseline origin/develop

# Compare with the committed reference (valid while assets/crm-next and scripts/ match
# the commit named in reference/index.json).
python tests/browser/crm-next-golden/capture.py

# A few scenarios only (substring match on the names in capture.py).
python tests/browser/crm-next-golden/capture.py --baseline origin/develop --only lead-conflict,editions

# Rewrite the committed reference after an intended change.
python tests/browser/crm-next-golden/capture.py --record

# Compare two capture directories without capturing (for example ERP Next against Triplan).
python tests/browser/crm-next-golden/capture.py --compare <reference-dir> <current-dir>

# Record every scenario in English for review (?locale=en, browser locale en-GB). Never compared:
# French stays the reference (#1047).
python tests/browser/crm-next-golden/capture.py --locale en --out <dir>

# Another CRM Next application (#1096): record the generic modules' scenarios (tasks, users, roles,
# profile, calendar in the light and dark themes, agenda, contacts, menu builder, dashboard) on its own preview, then compare two such captures.
# The module's own contacts (contacts-module) are recorded only there: Triplan replaces them.
python tests/browser/crm-next-golden/capture.py --generic --server <preview.py> --server-arg=--bundle=<dir> --ready /CRM/ --record --out <dir>
```

`--server` runs another preview script (default: this checkout's `scripts/preview-crm-next.py`, which loads
Triplan's application module); each `--server-arg` is passed to it, and `--ready` is the page that answers
once it is up (default `/CRM/leads/`). Outside a Git checkout the commit fields of `index.json` stay empty.

One recording takes about five minutes, so `--baseline` takes about ten. The comparison prints `DIFF` lines and writes
`report.md` (unified diffs) and `<capture>.diff.png` (changed pixels in red) in its output
directory. It exits with 1 on any difference or warning.

## What is compared

Each capture stores three files:

- `<name>.dom.txt.gz`: one line per element or text node, with attributes and live state
  (input values, checked, selected, open dialogs, focus, scroll offsets). The contents of
  `<script>` and `<style>` elements are replaced by a hash.
- `<name>.styles.txt.gz`: for each rendered element, its box and a hash of every computed
  style property (and of `::before`/`::after` when they render). This catches a stylesheet
  split that changes the cascade on one element even when the screenshot looks the same.
- `<name>.webp`: the viewport screenshot, lossless.

`index.json` lists the captures with their URL, title, whether the page settled, page
errors, and the last commit that changed `assets/crm-next` or `scripts/` when they were recorded (references
recorded before #1271 also carry the bundle's `assetVersion`, which the renderer now computes on the server).

The `<script>`, `<link>` and `<style>` tags are compared separately and only reported as a
`NOTE`: splitting a file changes them on purpose. Everything else must be identical, except
screenshot noise: a screenshot passes when at most 16 pixels (`PIXEL_ALLOWANCE`) differ by
more than 8 levels per colour channel (`PIXEL_TOLERANCE`). Software rasterisation moves a few
anti-aliased edge pixels between runs; a real style change already shows exactly in the
computed-style digest, and a changed image, icon or font moves far more pixels.

## The strip above the tables

`strip.py` measures, instead of comparing captures: on every page of the preview's menu, the controls above the table
have one height, stay on one row and leave the table level with the record (rule U80). It opens the lists at several
widths, on tablet and on phone, and takes about a minute. Run it after any change to `arrangeToolbar`, the
`.collection-toolbar` block of `styles.css`, or a page's own controls. It takes the same `--server`, `--server-arg`
and `--ready` options.

```powershell
python tests/browser/crm-next-golden/strip.py
python tests/browser/crm-next-golden/strip.py --only tasks,users --verbose
```

## Determinism

- Each scenario starts its own preview server (`frozen_preview.py`), so leases, drafts and
  saves never leak between scenarios. The server's clock is frozen at 2026-12-04 09:00 UTC,
  and its listen backlog is raised so Windows never refuses the page's burst
  of parallel asset requests.
- Each tab gets its own browser context, a frozen `Date` origin, seeded `Math.random` and
  `crypto` values (`page-init.js`), the UTC time zone (a Casablanca zone would depend on each
  browser's tzdata release), the `fr-FR` locale, reduced motion and a hidden caret.
- A capture waits until the network and the DOM have both been quiet for 0.7 s and no toast
  is on screen (its message stays in `#toast`, so the DOM still records it). If the page
  changes between the DOM dump and the screenshot, the capture is taken again.
- Computed properties are hashed in sorted order (Chrome lists custom properties in a
  different order on each run).
- The page is laid out afresh before each capture. After a partial relayout Chrome reports
  stale used values: once the task center's 30 s poll rewrites its badge, the header's
  `margin-left: auto` reads 0px while the box stays put. An adopted style sheet briefly sets
  the inherited `tab-size` to 8.001 (no DOM mutation, nothing visible moves).
- Under a loading skeleton the record is inert, but the rich editor notices only at its next
  relevant change (the 15 s lease heartbeat re-renders the comments). `loading-records` calls
  `CrmNextRichEditor.init()` after each skeleton and waits for the read-only toolbar, so no
  capture depends on when the heartbeat falls.
- Ids numbered by a module counter on every mount (`lead-choice-N`, `workspace-block-N`, …;
  the list is `COUNTED` in `snapshot.js`) are renumbered in document order, because the
  count depends on how often a control remounted while data arrived.
- Page errors are recorded with the preview's address normalised.
- Each preview server binds its own free port, so several runs can share a machine.
- Presence steps wait for the visible state they need (`until(...)`), never a fixed delay.

## Adding a scenario

Add an entry to `SCENARIOS` in `capture.py`: a name, a preview path, a viewport (`desktop`
1440×900, `laptop` 1024×768, `tablet` 768×1024, `mobile` 375×812), a theme and steps. Steps
run in the page through the helpers in `page-init.js` (`__golden.click`, `.type`, `.press`,
`.context`, `.find`) and public entry points such as `TriplanNextApp.openRecord`. Record the
new scenario on the base commit first (`--record --only <name>`), then commit it with the
reference files.
