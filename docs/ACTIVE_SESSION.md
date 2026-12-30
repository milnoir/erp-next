# 2026-12-30 — Sync from Triplan a821cb8: the tests' current_time('mysql') is a date (PR #2037)

- Moved the pin from `709f028` to `a821cb8`, on top of `df10a53` (`origin/main`). Four changed files
  reach a project:
  - `tests/phpunit/crm-next-bootstrap.php`: `current_time('mysql')` returns « Y-m-d H:i:s » instead
    of a number; new stand-ins `_n()`, `wp_cache_get()` and `wp_using_ext_object_cache()`; four
    WordPress behaviours that a test must ask for;
  - `responsive-workspace.js` and its Jest suite: a « videos » block in Triplan's destinations;
  - `scripts/build-crm-next.py`: the names of Triplan's new files.
- The rest is Triplan's own: account deletions, customer videos, departure points.
- Compared file by file with `a821cb82`: 943 mirror files identical, none different.
- Nothing to adapt. In the core, the generic modules and the kit, only `HistoryRestore` asks for
  `current_time('mysql')`, to write `post_modified`; no test reads it. The kit's bootstrap declares
  none of the three new stand-ins. `kit/docs/TECHNICAL.md` and `kit/docs/ACTIVE_SESSION.md` were
  reconciled with no edit.
- Triplan's account deletion (#1751) has all its steps at `a821cb8`. It still cannot start: its
  switch is off by default, and three points are open in its code (`lawyer`, `accountant`,
  `office`). `BACKEND.md` and the ROADMAP stay right.
- Checks at `a821cb8`:
  - `check`, `sync:check --offline --ref a821cb82` and `test:demo` pass;
  - `test:starter` passes, with the same counts as at `709f028`. Every module: 64 suites (709 tests,
    2 skipped), 9 Python files, 99 PHPUnit tests. Core only: 28 suites (332 tests, 2 skipped), 3
    Python files, 64 PHPUnit tests.
  - The one-off erasure test on the starter's contacts passes again (SQLite: 10 tests, 80
    assertions, not kept in the repository).
  - The demo's dashboard, contacts and a contact's record open with no console error; the server
    only misses `favicon.ico`.
- Not looked at: a real MySQL database, WordPress, the demo on a phone, in dark mode or in English.
  The site online was not redeployed.
- Not pushed; the owner session asks the user.

# 2026-12-29 — Documents: Triplan now calls the history erasure (#1751, PR #1957)

- `BACKEND.md` and the ROADMAP said that nothing calls `HistoryErasure`. Since Triplan's
  `a69b253ce` (`develop`), its deletion of a customer account calls the three functions, inside
  `HistoryRecorder::unrecorded()`. It is behind `tp_account_deletion_enabled`, off by default.
- That deletion cannot run yet: its steps `goodbye`, `second_pass` and `stage_two` are not
  registered at `a69b253ce`, and it refuses to start while a step is missing.
- The core, the generic modules and the starter still never call it. The kit's `TECHNICAL.md`
  already said so and did not change.
- No sync: the pin stays at `709f028`. Between the two commits, nothing changed in the shared core,
  its assets, its portable tests or its guide. Three other mirror files did, all Triplan's own: its
  session note, its technical guide and the shop's preview data.
- Checks: `check`, and `sync:check --offline --ref 709f028f`. No starter or demo test: only these
  three documents changed.
- Not pushed; the owner session asks the user.

# 2026-12-28 — Sync from Triplan 709f028: a masked value is never restored (#1903, PR #1912)

- Moved the pin from `8ca6282` to `709f028`, on top of `3a38769` (not pushed yet). Shared core:
  `RestorePolicy.php` refuses a masked value before it asks the project's own policy; its line in
  `crm-next-core.md`; `HistoryRestoreTest.php` (new, 2 tests, run by every project); `caps` on the
  PHPUnit `WP_User`. The rest is Triplan's own.
- Compared file by file with `709f028f`: 930 mirror files identical, none different.
- `BACKEND.md`, the kit's `TECHNICAL.md` and the ROADMAP no longer ask a project to refuse masked
  values itself. That ROADMAP point is closed. `kit/docs/ACTIVE_SESSION.md` was reconciled with no
  edit.
- « Nothing calls the erasure yet » still holds at `709f028`: Triplan's account deletion (#1751)
  names a « history » step, not written, behind a switch that is off.
- Checks at `709f028`:
  - `check`, `sync:check --offline --ref 709f028f` and `test:demo` pass;
  - `test:starter` passes. Every module: 64 suites (709 tests, 2 skipped), 9 Python files, 99
    PHPUnit tests. Core only: 28 suites (332 tests, 2 skipped), 3 Python files, 64 PHPUnit tests.
- The one-off erasure test on the starter's contacts, run again: with a policy that accepts
  everything, a masked value is refused and the record is unchanged; a value kept by the mask still
  follows the policy (SQLite: 10 tests, 80 assertions, not kept in the repository).
- Not looked at: a real MySQL database, WordPress, the demo in a browser (no front-end file
  changed).
- Not pushed; the owner session asks the user.

# 2026-12-28 — Sync from Triplan 8ca6282: erasing a person's data from the history (#1903, PR #1905)

- Moved the pin from `9e73b26` to `8ca6282`, on top of `18c739d` (`origin/main`). Shared core:
  `HistoryErasure.php` (new), `HistoryRecorder::unrecorded()`, `ObjectSnapshot::MASKED`, a comment
  in `HistoryStore.php`, and a paragraph of `crm-next-core.md`. The PHPUnit bootstrap takes a fixed
  « now ».
- Triplan's own, in the mirror only: `campaigns-page.js`, two Jest files, its PHPUnit bootstrap and
  list, its technical guide and session note.
- Compared file by file with `8ca62829`: 929 mirror files identical, none different.
- Kit: `docs/TECHNICAL.md` has a section « Records and personal data ». `docs/BACKEND.md` has « The
  change history and personal data ». `kit/docs/ACTIVE_SESSION.md` was reconciled with no edit.
- Checks at `8ca6282`:
  - `check`, `sync:check --offline --ref 8ca62829` and `test:demo` pass;
  - `test:starter` passes. Every module: 64 suites (709 tests, 2 skipped), 9 Python files, 97
    PHPUnit tests. Core only: 28 suites (332 tests, 2 skipped), 3 Python files, 62 PHPUnit tests.
    **None of these runs the erasure**: both starters receive the file and its paragraph only.
  - The demo's dashboard and contacts open with no server error and no console error.
- The nine tests of Triplan were not copied: they need a database of their own and booking rules. A
  one-off version on the starter's contacts, with invented names, passes in `.starter/all-modules`
  (PHP 8.3, SQLite: 10 tests, 68 assertions). It is not kept in the repository.
- Found (ROADMAP, open points): a project's own `history.restore_policy` can let a masked value be
  restored; no portable test covers the erasure.
- Not looked at: a real MySQL database, WordPress. The site online was not redeployed.
- Not pushed; the owner session asks the user.

# 2026-12-25 — Sync from Triplan 9e73b26: rule U82, and the example's rows (#1780, PR #1795)

- Moved the pin from `915733b` to `9e73b26`, on top of `ad2240f` (not pushed yet). Shared files:
  `RULES.md` (U82, one style for a dashboard's numbers; copied into the kit),
  `crm_next_dashboard_fixtures.py` (`definitions()` passes `skeleton` as well as `link`) and its
  test. The rest is Triplan's session note.
- Compared file by file with `9e73b26a`: 928 mirror files identical, none different.
  `kit/docs/ACTIVE_SESSION.md` was reconciled with no edit.
- Kit: the example's « Activité » has 9 default rows instead of 6, in `includes/App/Modules.php` and
  `scripts/crm_next_application.py`.
- Checks at `9e73b26`:
  - `check`, `sync:check --offline --ref 9e73b26a` and `test:demo` pass;
  - `test:starter` passes, with U82 in both starters. Every module: 64 suites (709 tests, 2
    skipped), 9 Python files, 97 PHPUnit tests. Core only: 28 suites (332 tests, 2 skipped), 3
    Python files, 62 PHPUnit tests.
- In the demo, every answer delayed by half a second, at 320, 375, 768, 1024 and 1440 px, in French
  and in English:
  - « Activité » is 312 px high from the first frame (it was 240, then 312), and the top of the
    chart no longer moves. It moved by 72 px from 320 to 1024 px;
  - once loaded, the page is the same as before, pixel for pixel, at 375, 768 and 1440 px (French);
  - no server error, no console error.
- A definition with `skeleton` now comes out of `definitions()` with it (checked in Python).
- Found (ROADMAP, open points): the example's chart still grows by 36 px, 72 on a phone, once it is
  drawn. It is the last box, so nothing moves below it.
- Not looked at: a real phone, WordPress, dark mode (only a height changed). The site online is
  still an earlier build.
- Not pushed; the owner session asks the user.

# 2026-12-25 — Sync from Triplan 915733b: a loading box keeps its height (#1780, PR #1789)

- Moved the pin from `4842fc5` to `915733b`, on top of `908fa24` (not pushed yet). Shared code:
  `dashboards.js`, `dashboards.css`, two rows of `crm-next-core.md` and one test. The rest is
  Triplan's own.
- Compared file by file with `915733bf`: 928 mirror files identical, none different.
  `kit/docs/ACTIVE_SESSION.md` was reconciled with no edit.
- Kit: no change. The example has a flat list and a chart, no tiles, so it needs no `skeleton`.
- Checks at `915733b`:
  - `check`, `sync:check --offline --ref 915733bf` and `test:demo` pass;
  - `test:starter` passes. Every module: 64 suites (709 tests, 2 skipped), 9 Python files, 97
    PHPUnit tests. Core only: 28 suites (332 tests, 2 skipped), 3 Python files, 62 PHPUnit tests.
- In the demo, every answer delayed by half a second, at 375, 1024 and 1440 px:
  - the example's boxes keep their height when a filter changes;
  - with tiles put in the open page only, the box has its final height from the first frame with
    `skeleton` (996 px at 375, 564 px at 1024). Without it, it starts at 312 px and pushes the rest;
  - a long amount keeps its unit beside it from 375 to 1440 px, in French, and in English at 375 and
    1440 px. The dash of a missing share is 10 px above its detail.
  - No server error, no console error.
- Found (ROADMAP, open points): the preview's sample code does not pass `skeleton` to the page; a
  long amount at 320 px; the example's « Activité » has too few default rows.
- Not looked at: a real phone, WordPress. The site online is still an earlier build.
- Not pushed; the owner session asks the user.

# 2026-12-25 — Sync from Triplan 4842fc5: the dashboards' figures in tiles (#1780, PR #1783)

- Moved the pin from `e7b8472` to `4842fc5`, on top of `a6bb588` (not pushed yet). Shared code:
  `dashboards.js`, `dashboards.css`, `vendor/dashboard-layout.js`, `vendor/dashboard-motion.js`, one
  row of `crm-next-core.md`, three tests and the PHPUnit bootstrap. The rest is Triplan's own.
- All 928 mirror files match `4842fc55`. `kit/docs/ACTIVE_SESSION.md` was reconciled with no edit.
- Kit: the example's « Taux de clôture » is a share (bar, « 153 / 178 »); `includes/App/Modules.php`
  explains the two hints. The example reads well without them too.
- Checks at `4842fc5`:
  - `check`, `sync:check --offline --ref 4842fc55` and `test:demo` pass;
  - `test:starter` passes. Every module: 64 suites (708 tests, 2 skipped), 9 Python files, 97
    PHPUnit tests. Core only: 28 suites (332 tests, 2 skipped), 3 Python files, 62 PHPUnit tests.
- In the demo, with a separate headless Chrome where motion is allowed (this Mac reduces it):
  - the example at 375, 768, 1024 and 1440 px, light and dark, and in English at 375 and 1440 px:
    nothing cut, no sideways scroll. With its bar, « Activité » is 312 px high (240 px before);
  - figures put in the open page only (groups, amounts, a dash, a rate over 100 %), in French and
    English: right numbers above 1,000 at every step of the count, right units, exact amounts;
  - the tiles change columns at 500, 660 and 960 px of block width, with one height in each row;
  - the count: 0.7 s, 60 ms later in each column, from the old values after a filter; none on a
    refresh, with the keyboard or with reduced motion;
  - « Disposition automatique » leaves no gap with the tiles and « Annuler » restores the layout.
  - No server error, no console error.
- Found, minor (ROADMAP, open points): a long amount's unit on a second line in a narrow column, the
  empty place of a missing share, a link in `crm-next-core.md` that projects cannot follow.
- Not looked at: a real phone, a screen reader, WordPress. The site online is still an earlier
  build.
- Not pushed; the owner session asks the user.

# 2026-12-25 — Sync from Triplan e7b8472: the « Configurer » bar fits phones (#1772, PR #1776)

- Moved the pin from `6cb409a` to `e7b8472`, on top of `d55ce48` (not pushed yet). Only
  `dashboards.css` (two lines) and Triplan's session note changed. No JavaScript, text or test.
- All 928 mirror files match `e7b8472e`. The kit did not change; its session note was reconciled
  with no edit. The ROADMAP point about this bar is closed.
- `modules.json`, in its own commit: `dashboard-layout.js` and `dashboard-motion.js` now have their
  `vendor/` folder. Every other script or stylesheet named there exists.
- Checks at `e7b8472`:
  - `check`, `sync:check --offline --ref e7b8472e` and `test:demo` pass;
  - `test:starter` passes. Every module: 64 suites (704 tests, 2 skipped), 9 Python files, 97
    PHPUnit tests. Core only: 28 suites (332 tests, 2 skipped), 3 Python files, 62 PHPUnit tests.
- The bar in the demo, in French: two lines at 320, 360, 375 and 390 px, one line at 400, 414 and
  768 px. Every button is inside the bar and the page does not scroll sideways. Also seen in English
  and dark mode at 375 px. No server error.
- Found, minor (ROADMAP, open points): « Enregistrer » moves to a second line while saving at 400
  and 414 px (its longer label was put in by hand); the chart's dates touch each other at 414 px.
- Not looked at: a real phone, WordPress. The site online is still an earlier build.
- Not pushed; the owner session asks the user.

# 2026-12-25 — Sync from Triplan 6cb409a: « Disposition automatique » (#1772, PR #1774)

- Moved the pin from `e6a93cd` to `6cb409a`, on top of `6290bd9` (not pushed yet). Shared code:
  `dashboards.js`, `dashboards.css`, `vendor/dashboard-layout.js`, three English strings and two
  tests, described in the ROADMAP, « Current state ». The rest is Triplan's own app store notes.
- All 928 mirror files match `6cb409aa`. The kit did not change; its session note was reconciled
  with no edit.
- Checks at `6cb409a`:
  - `check`, `sync:check --offline --ref 6cb409aa` and `test:demo` pass;
  - `test:starter` passes. Every module: 64 suites (704 tests, 2 skipped), 9 Python files, 97
    PHPUnit tests. Core only: 28 suites (332 tests, 2 skipped), 3 Python files, 62 PHPUnit tests.
- In the demo, « Configurer » then « Disposition automatique »:
  - at 375, 768, 1024, 1440 and 1920 px: no empty cell, no overlap, no content cut. The default
    layout has 12 empty cells at 1440 px and more at 1024 and 768 px;
  - « Annuler » restores the layout, at 375 and 1440 px with the example's two boxes, and at 375,
    1024 and 1440 px with seven;
  - at 1440 px, « Enregistrer » then a reload keeps it, and « Disposition par défaut » goes back;
  - at 375 px, a box made too tall by hand gets its height back;
  - the seven boxes were made in the open page only: 130 empty cells before at 1440 px, none after.
  - Also seen: dark mode in English at 375 px. No server error.
- Found, not fixed (ROADMAP, open points): on phones of 375 px and narrower, in French, the
  « Configurer » bar goes past the left edge of the screen.
- Not looked at: a box that fails to load, a table or a pie chart in the automatic layout, a real
  phone, WordPress. The site online is still an earlier build.
- Not pushed; the owner session asks the user.

# 2026-12-25 — Sync from Triplan e6a93cd: rule U81 for dashboard boxes (#1759, PR #1771)

- Moved the pin from `e9ce553` to `e6a93cd`, on top of `5343b1b` (pushed since). Text only for ERP
  Next: `RULES.md` and Triplan's session note. The shared code is the same at both commits. The rest
  of the range is Triplan's own: two PHP files of its customer app and their test (PR #1766).
- U81, one header line for a dashboard box, is in the kit's `RULES.md`, copied by the sync. It
  needed no neutral wording. The ROADMAP point « projects did not receive the header's rule » is
  closed.
- The kit's session note was reconciled with no edit.
- Checks at `e6a93cd`:
  - `check` and `sync:check --offline --ref e6a93cd9` pass;
  - `test:starter` passes, with U81 in both starters. Every module: 64 suites (695 tests, 2
    skipped), 9 Python files, 97 PHPUnit tests. Core only: 28 suites (332 tests, 2 skipped), 3
    Python files, 62 PHPUnit tests.
- Not run: the demo and `test:demo`, as no code changed. The site online is still an earlier build.
- Not pushed; the owner session asks the user.

# 2026-12-25 — Sync from Triplan e9ce553: one header line for a dashboard box (#1759, PR #1762)

- Moved the pin from `083a851` to `e9ce553`, on top of `9a4e0a6` (pushed since). Shared code:
  `dashboards.js`, `dashboards.css` and their test only, described in the ROADMAP, « Current
  state ». The rest is Triplan's own: booking forms, the customer side of its app, server notes.
- All 928 mirror files match `e9ce5535`. No ERP Next or kit document had the 620 px rule.
- Kit: `kit/docs/TECHNICAL.md` now says that command-line PHP can write a public `error_log` in the
  web root, how to block it and how to check (from Triplan #1767). The kit's session note was
  reconciled with no edit.
- Checks at `e9ce553`:
  - `check`, `sync:check --offline --ref e9ce5535` and `test:demo` pass;
  - `test:starter` passes. Every module: 64 suites (695 tests, 2 skipped), 9 Python files, 97
    PHPUnit tests. Core only: 28 suites (332 tests, 2 skipped), 3 Python files, 62 PHPUnit tests.
- Example dashboard at 375, 768, 1024 and 1440 px: title, filters and tools on one line in each box,
  nothing cut, no overflow. At 375 px the dates under « Créés et terminés » wrap, as before.
  - At 1440 px « Créés et terminés » shows its dates beside the title: its header goes from 101 to
    56 px. All other headers show the filter button and keep their height.
  - Each box was also tried at every width from 278 to 898 px, by 2 px, with and without
    « Configurer »: always one line, and « Configurer » never changes the choice.
  - From 1440 to 1024 px and back, the box changes by itself and the chart is redrawn at its size.
  - Also seen: dark mode in English at 375 and 1440 px, and the filter popup. No new console error,
    no server error.
- The example has only dates and a chart type. Destinations, period, axis, month and year were added
  in the open demo page only: they follow the same rule, and a long destination ends with « … ».
- Not looked at: WordPress, a real project's dashboard, a real phone. The site online is still an
  earlier build.
- Not pushed; the owner session asks the user.

# 2026-12-25 — Sync from Triplan 083a851: the « Actions » column follows the zoom (PR #1745)

- Moved the pin from `fd6cd8d` to `083a851`, on top of `8384a15`. The range has this fix only:
  `styles.css`, its test, and Triplan's team evaluations page, which counts its buttons by rights.
- All 928 mirror files match `083a851e`. The kit's session note was reconciled with no edit. The
  kit did not change.
- Checks at `083a851`:
  - `check`, `sync:check --offline --ref 083a851e` and `test:demo` pass;
  - `test:starter` passes. Every module: 64 suites (693 tests, 2 skipped), 9 Python files, 97
    PHPUnit tests. Core only: 28 suites (332 tests, 2 skipped), 3 Python files, 62 PHPUnit tests.
- No page of the starter has the column, so a temporary one was added to the contacts list, in the
  open demo page only, at 1440 px. It had 1, 2 then 3 buttons, at 75, 100, 125 and 150 % zoom:
  - with the fix, the title and the buttons fit their cell every time. The buttons stay 32 px;
  - with the earlier rule put back, the title is too wide at 150 % with one button, and two or
    three buttons are too wide at 125 and 150 %.
- Tasks and users keep rows of 43 px. No new console error, no server error.
- Not looked at: a real « Actions » column in a project, WordPress. The site online is still an
  earlier build.
- Not pushed; the owner session asks the user.

# 2026-12-25 — Sync from Triplan fd6cd8d: one « Actions » column for tables (#1743, PR #1744)

- Moved the pin from `92ad3cf` to `fd6cd8d`, on top of `3447dab` (pushed since). For ERP Next the
  range has this change only: `styles.css` and one test, described in the ROADMAP, « Current
  state ». The rest is Triplan's own: its six lists that use the column, company emails (#1311),
  the alert for a badly rated trip (#991) and marketing notes.
- All 928 mirror files match `fd6cd8df`. The kit's session note was reconciled with no edit.
- No list of the starter has a row-actions column: their buttons open the record or copy its
  number. None was found in `../Aventura` either (searched, not changed). Nothing was restyled.
- Checks at `fd6cd8d`:
  - `check`, `sync:check --offline --ref fd6cd8df` and `test:demo` pass;
  - `test:starter` passes, with the new test in both. Every module: 64 suites (693 tests, 2
    skipped), 9 Python files, 97 PHPUnit tests. Core only: 28 suites (332 tests, 2 skipped), 3
    Python files, 62 PHPUnit tests.
- Opened in the demo (`npm start`) at 1440 px in light mode: contacts, tasks, task types, users and
  roles. Their rows load, no page overflows, and there is no console or server error.
- Not seen: the « Actions » column itself, since no page of the starter has one.
- Not looked at: WordPress. The site online is still an earlier build.
- Not pushed; the owner session asks the user.

# 2026-12-25 — Sync from Triplan 92ad3cf: « Se déconnecter » in red (#1735, PR #1736)

- Moved the pin from `ebd951c` to `92ad3cf`, on top of `a697e99` (pushed since). The range holds
  this change only: two lines of `styles.css`.
- All 928 mirror files match `92ad3cf3`. The kit's session note was reconciled with no edit. No kit
  or demo stylesheet sets `--danger` or `--danger-surface`, or styles the line, so the kit did not
  change.
- Checks at `92ad3cf`:
  - `check`, `sync:check --offline --ref 92ad3cf3` and `test:demo` pass;
  - `test:starter` passes. Every module: 64 suites (692 tests, 2 skipped), 9 Python files, 97
    PHPUnit tests. Core only: 28 suites (331 tests, 2 skipped), 3 Python files, 62 PHPUnit tests.
- Measured in the demo (`npm start`), account menu open, at 1440 and 375 px, text and icon alike:
  - light: `#9b342e`, contrast 7.18 at rest and 6.14 on hover;
  - dark: `#f5b2ac`, contrast 9.1 at rest and 7.06 on hover;
  - keyboard focus (down arrow, then End), at 1440 px only: the same values as on hover;
  - « Mon profil », « Mon calendrier » and « Mode sombre » have the colours they had before the
    sync, read at 1440 px in both themes.
- Not looked at: WordPress. The site online is still an earlier build.
- Not pushed; the owner session asks the user.

# 2026-12-24 — Sync from Triplan ebd951c: the copy button beside the number (#1732, PR #1734)

- Moved the pin from `7cea077` to `ebd951c`, on top of `b3c01a5` (pushed since). It closes the last
  point found with the record heading. The range also has `.quick-label` in the shared toolbar
  (#992); the rest of #992 is Triplan's lead score.
- All 928 mirror files match `ebd951c8`. The kit's session note was reconciled with no edit. No kit
  or demo stylesheet had a `.cell-copy-value` rule, so the kit did not change.
- Checks at `ebd951c`:
  - `check`, `sync:check --offline --ref ebd951c8` and `test:demo` pass;
  - `test:starter` passes. Every module: 64 suites (692 tests, 2 skipped), 9 Python files, 97
    PHPUnit tests. Core only: 28 suites (331 tests, 2 skipped), 3 Python files, 62 PHPUnit tests.
- Measured in the demo (`npm start`) at 1440, 1024 and 768 px, in light mode:
  - tasks: all 20 buttons are beside their number and the rows are 43 px tall. Before the sync none
    was, and the rows were 59.5 px;
  - users: the same as before, 20 of 20 and 43 px.
  - At 375 px both pages show cards without the number. No new console error, no server error.
- Not confirmed: the copied value. The button takes the click, but the preview browser refuses the
  clipboard, so the page says « Copie impossible ». The sync did not change that code.
- Not looked at: WordPress. The site online is still an earlier build.
- Not pushed; the owner session asks the user.

# 2026-12-24 — Sync from Triplan 7cea077: the heading follows a save (#1727, PR #1731)

- Moved the pin from `d77fc1b` to `7cea077`, on top of `d37e766`. It fixes four of the five points
  found in the last sync (ROADMAP, open points). The range also has PR #1730, Triplan's field app.
- All 927 mirror files match `7cea077a`. The kit's session note was reconciled with no edit. The kit
  itself did not change: its record example has no `mount()`, so no `onChange`.
- Checks at `7cea077`:
  - `check`, `sync:check --offline --ref 7cea077a` and `test:demo` pass;
  - `test:starter` passes, now with `crm-next-record-head.test.js`. Every module: 64 suites (691
    tests, 2 skipped), 9 Python files, 97 PHPUnit tests. Core only: 28 suites (330 tests, 2
    skipped), 3 Python files, 62 PHPUnit tests.
- Looked at, in the demo (`npm start`) at 1440 px, saved by a real click and nothing after it:
  - a contact renamed: the heading has the new name, and « … » opens at the first click;
  - a role created: it has its name, its identifier and « … », with « Supprimer » in it;
  - a task type renamed by a script: the heading follows at once. `task-host.js` still calls only
    `W.sync()`, and no redraw was left waiting;
  - a contact in the trash, in English: « bin » everywhere on the page, no « trash ».
  - No console or server error.
- Still open: the copy button under a task's number in the list. Triplan's session raises it.
- Not looked at: WordPress. The site online is still an earlier build.
- Not pushed; the owner session asks the user.

# 2026-12-24 — Sync from Triplan d77fc1b: one heading for every record (#1727)

- Moved the pin from `c61c78f` to `d77fc1b`, on top of `4a27dce` (pushed since). For ERP Next the
  range has #1729 (#1727), described in the ROADMAP, « Current state », and rule U80 in `RULES.md`.
  The rest is Triplan's own: lead links (#1697), the inbox request form (#994) and satisfaction
  (#995).
- All 927 mirror files match `d77fc1bc`. `docs/TECHNICAL.md` and the kit's session note were
  reconciled with no edit: only Triplan's own entries changed there.
- Kit, in a second commit: the record kind example of `app.js` shows `CrmNextRecords.head()`,
  `paintHead()` and `headerMenu`. No kit page wrote its own heading. The kit's preview has no
  `contact_projection`: its contacts come from the module's fixtures, which already say which ones
  are in the trash.
- Checks at `d77fc1b`:
  - `check`, `sync:check --offline --ref d77fc1bc` and `test:demo` pass;
  - `test:starter` passes. Every module: 63 suites (686 tests, 2 skipped), 9 Python files, 97
    PHPUnit tests. Core only: 27 suites (326 tests, 2 skipped), 3 Python files, 62 PHPUnit tests;
  - Triplan's `crm-next-record-head.test.js`, run by hand in the every-module starter: 4 pass;
  - `strip.py`, every module: 7 of the 10 menu pages, the agenda included, 48 measurements, 0
    problems. Core only: 1 page, 4 measurements, 0 problems.
- Looked at, in the demo (`npm start`):
  - a script read the headings of nine records (a contact, one in the trash, a task, an active and
    an archived task type, another user and one's own account, a custom and a system role) at 1440
    and 375 px in light and dark, and at 1024 and 768 px in light: nothing overflows, and every
    heading text has a contrast of at least 4.5;
  - seen on screen at 1440 px: contacts, a task, a task type, a user, a role and the agenda, in
    light; all but the task in dark too. At 375 px: a task, a user, a contact in the trash (in
    English), a role (in English) and the agenda in light; the task and the agenda in dark;
  - « Autres actions » opened by a real click on a contact, a task, a user and a role;
    « Actualiser la fiche » of a task run; a user renamed and a role created. Archiving and
    deleting were read in the menu, not run;
  - my profile keeps its own heading (rule U79). No console or server error.
- Visible in the starter: contacts now have their heading in a card like the other records; type
  and state are badges beside the name; the number stands in the grey line of a narrow record; a
  user's phone and address are written on their buttons; tasks, task types, users and
  custom roles have « … ».
- Found, not fixed (ROADMAP, open points):
  - new with #1727: a role just created gets « Autres actions » only after a click;
  - not new, seen the same on the version before this sync: a contact's heading keeps the old name
    after a save, until a click;
  - the heading's test, not portable; « Bin » beside « trash » in English; the copy button under a
    task's number in the list.
- Not looked at: WordPress. The site online is still an earlier build.
- Not pushed; the owner session asks the user.

# 2026-12-24 — Sync from Triplan c61c78f: one row above every table, closed records (#1714, #1713)

- Moved the pin from `75dbd7c` to `c61c78f`, on top of `9f3eded`. Two changes of the shared core:
  #1716 (#1714) and #1715 (#1713), described in the ROADMAP, « Current state ». The range also has
  #1706 (#1705): only its note on `presence.can_edit` concerns ERP Next. The rest is Triplan's own.
- All 924 mirror files match `c61c78f2`. The kit's session note was reconciled with no edit.
- Kit, in a second commit: comments in `app.js` under the page example (`opens`, `closed`,
  `.page-toolbar`) and the `strip.py` command in `docs/TECHNICAL.md`. `app.css` needed nothing.
- `strip.py` on the starter's own preview:
  - every module: 6 of the 10 menu pages, 44 measurements, 0 problems. Core only: 1 page, 4
    measurements, 0 problems;
  - the 4 others have no row the script knows. Read in the demo at 1440 px: my calendar, the
    profile and home have no toolbar. The agenda has one, not marked, with a 36 px button;
  - before, on the core of `75dbd7c` (scratch copy, script adapted): in a 300 px list the contacts'
    controls took two rows (74 px), and the table started 42 px below the record.
- Visible in the starter: one row above the tables of tasks, contacts, users and task types, level
  with the record; a « … » button when the list is narrow (« More tools » in English); « Créer »
  is 32 px high like its neighbours; the filters scroll sideways on a phone.
- Checks at `c61c78f`:
  - `check`, `sync:check --offline --ref c61c78f2` and `test:demo` pass;
  - `test:starter` passes. Every module: 63 suites (686 tests, 2 skipped), 9 Python files, 97
    PHPUnit tests. Core only: 27 suites (326 tests, 2 skipped), 3 Python files, 62 PHPUnit tests;
  - a height on `.page-toolbar` added to a starter's `app.css` makes the Jest suite fail, as meant.
- Looked at, in the demo (`npm start`):
  - a task, a contact, a task type, a user and a role opened from their address, then closed: the
    address and the skip link lose the record, and it stays closed after a reload. The task, a
    contact and the task type were closed by a real click, the others by a script. Closing a
    contact opened from a task leaves the task's address alone;
  - tasks at 1024 px with « … » open, at 1024 px in English and dark, and at 375 px; the menu editor
    and the dashboard at 1440 px. No console or server error.
- The built public demo, served locally with its `.htaccess` addresses, in headless Chrome: a
  contact, a task in English and a role close the same way. `locale=en` and `tab=roles` stay. The
  site online is still the earlier build.
- Found, not fixed (ROADMAP, open points): the agenda's toolbar; a contact's × ignored while its
  editor loads; rule U80, not yet in Triplan's `RULES.md`.
- Not looked at: WordPress.
- Not pushed; the owner session asks the user.

# 2026-12-24 — Sync from Triplan 75dbd7c: the open points of the core (#1301 to #1304, #1454…)

- Moved the pin from `8abec0d` to `75dbd7c`, on top of `143952d`. Six Triplan PRs for the shared
  core: #1695 (#1694), #1699 (#1454, #1299), #1700 (#1304), #1703 (#1301), #1701 (#1388) and
  #1702 (#1302, #1303). What each brings is in the ROADMAP, « Current state ». The rest of the
  range is Triplan's own (journeys, WhatsApp, staff alerts).
- `sync/triplan.json` now lists `scripts/crm-next-preview-pages.json`: no pattern took it, and the
  preview does not start without it. All 921 mirror files match `75dbd7c6`. The kit's session note
  was reconciled with no edit.
- Kit, in a second commit:
  - `Shell.php`: no route key left, since the starter has none of its own. The test that compared
    the two lists is gone;
  - `app.css`: `--crm-avatar-surface`, `--crm-avatar-ink`, `--crm-switch-on` and `--crm-tab-ring`
    in place of three rules. They point to the accent and the control border, so one block covers
    both themes. No label tone is set. Seen: the current tab's outline is now neutral, not teal;
  - `crm_next_application.py`: the example dashboard is the core's own sample, limited to the two
    blocks of `Modules.php`, and `server_t()` translates the « Créer » menu. The page titles stay:
    they repeat `Shell.php` (« Tableaux de bord », where the core's sample says « Tableau de
    bord »). The kit had no listen queue of its own;
  - `crm-next.mjs`: `composeShell()` follows `core-manifest.json`. On the new mirror, the script
    of `143952d` and this one give the same bytes for the 4,096 sets of modules. The shell with
    every module is also the one from before the sync. It refuses a line that `shell.html` lacks,
    a module missing from `shellOrder` and an ERP Next checkout older than #1700;
  - no dictionary of the kit or the demo has « nom@exemple.ma » or « Couleur scout ».
- Public demo: `build.py` packs the new preview file (the first `test:demo` failed on it) and
  gives page titles in the page's language. `test.mjs` checks one title in each.
- Checks at `75dbd7c`:
  - `check` (32 tests, 188 links), `sync:check --offline --ref 75dbd7c6` and `test:demo` pass;
  - `test:starter` passes. Every module: 62 suites (667 tests, 2 skipped), 9 Python files, 97
    PHPUnit tests. Core only: 26 suites (308 tests, 2 skipped), 3 Python files, 62 PHPUnit tests;
  - the preview module of `143952d` still runs on the new core, with the same titles, menu,
    « Créer » labels and dashboard blocks.
- Looked at, in the demo (`npm start`):
  - at 1440 px in French, light: the tasks page while it loads (no « Aucune tâche »), task 9101
    and its contact, the tasks of the three notifications, `/CRM/users?tab=roles`, the dashboard;
  - at 1440 px in English, dark: a task opened from its address;
  - in French, light: a task at 375 and 1024 px, the dashboard at 768 px. No sideways scroll;
  - no console error, and no Triplan word on the 14 addresses read in French;
  - the checked switch's colour was read in both themes with the switch set by a script.
- Not looked at: a tab being dragged (only its variable was read), the public demo in a browser
  (`test:demo` starts it and reads its pages), WordPress. Triplan's own preview tests and its
  golden comparison do not run here.
- Record leases, asked with Triplan PR #1706 (#1705, not in this pin): **the starter does not have
  the gap**, and no access rule changed.
  - `presence.roles` holds every CRM role, those created in the CRM included, since `init`.
  - The contacts' `presence.can_edit` asks for the permission of the page `contacts`, never for
    the request's action. In a scratch test, a role created in the CRM took a contact's lease, and
    a poll renewed it from 5 to 45 seconds. A role without that page got no lease or renewal. Same
    results with the rights in the access option and with the rights from a saved menu.
  - The starter reads the roles on every request; #1706 reads them only on the presence request.
  - Related: a record type that a project adds to `records.types` without its own
    `presence.can_edit` rule falls back to `edit_post`. Roles made in the CRM have only `read`, so
    the lease is refused (403) from the start.
  - No portable test covers a role created in the CRM: `crm-next-bootstrap.php` has no
    `get_role()`.
- Left for later:
  - the preview's dashboard picks the blocks `activity` and `trend` of the core's sample by name:
    if Triplan renames them, the demo's dashboard is empty with no error;
  - the dashboard charts keep Triplan's colours; the starter can now set `--crm-chart-1` to
    `--crm-chart-6`, a choice of palette for the owner;
  - in WordPress, the starter's page titles and menu labels stay French for an English user
    (ROADMAP, open points);
  - the rest of the light teal that `styles.css` writes by hand (ROADMAP, open points).
- Not pushed; the owner session asks the user.

# 2026-12-24 — Sync from Triplan 8abec0d: records that open together (#1687)

- Moved the pin from `506b8f7` to `8abec0d` (the merge of PR #1689), on top of `383bcfa`.
- Core changes, all from PR #1689:
  - `workspace-host.js`: a record kind may give `companions(record)`, the records that open with
    it in one named group of tabs. Closing the record on screen goes on with its group: the last
    loaded tab, else the closest one, which then loads;
  - `tab-groups.js`: `gather()`. Such a group is not saved, and does not count in the limit of
    20, until a person renames it, colours it or adds a tab;
  - `tabs.js`: the row shows a group from its name when the current tab fits beside it.
- The rest of the range is Triplan's own (journeys on WhatsApp, alerts of the staff app, lead
  companions, a text in its `app.js`). Nothing of it is copied into a project.
- All 917 mirror files match `8abec0d4` (one more: a test of Triplan's lead companions). No kit
  copy changed; the kit's session note was reconciled with no edit.
- ERP Next's own files: none stated the old closing rule, and no module needs `companions`. Only
  the ROADMAP and this note changed.
- Checks at `8abec0d`, run side by side:
  - `check` (32 tests, 188 links), `sync:check --offline --ref 8abec0d4` and `test:demo` pass;
  - `test:starter` passes. Every module: 61 suites (649 tests, 2 skipped), 9 Python files, 91
    PHPUnit tests. Core only: 26 suites (305 tests, 2 skipped), 3 Python files, 62 PHPUnit
    tests.
- Looked at, in the demo (`npm start`, 1440 px, `/CRM/tasks`):
  - a hand-made group of two tasks, then a reload. Only the first one is opened, then closed: the
    second one loads and stays in its group. The list no longer comes back;
  - the row starts at the group's name with its first tab on screen;
  - `companions` cannot be seen there, since no module gives it. The core's Jest tests cover it.
- Found for Triplan (ROADMAP, open points): why « Aucune tâche » shows for a moment on the tasks
  page. This explains what the sync at `5f78ff5` had seen once.
- Not pushed; the owner session asks the user.

# 2026-12-24 — Sync from Triplan 506b8f7: two fixes to the tab groups (#1677)

- Moved the pin from `5f78ff5` to `506b8f7` (the merge of PR #1682), on top of `2b72728`.
- Both fixes answer points found in the previous sync, now out of the ROADMAP's open list:
  - `TaskModule.php`: `tabs.names` also covers `task-type`, for people admitted to tasks;
  - `workspace-host.js`: « Agrandir la fiche » is disabled while no record is on screen.
- Still open there: the sample task #9101 links the contact 2001, which does not exist.
- All 916 mirror files match `506b8f75`. No kit copy changed; the kit's session note was
  reconciled with no edit.
- Checks at `506b8f7`, run side by side:
  - `check` (32 tests, 188 links), `sync:check --offline --ref 506b8f75` and `test:demo` pass;
  - `test:starter` passes. Every module: 61 suites (644 tests, 2 skipped), 9 Python files, 91
    PHPUnit tests (one more). Core only: 26 suites (302 tests, 2 skipped), 3 Python files, 62
    PHPUnit tests.
- Looked at, in the demo (`npm start`, 1440 px, `/CRM/task-types`): after a reload, with a saved
  group and no record chosen, the button is greyed out and a click changes nothing. Opening a
  record turns it back on, and it widens the record. The names of task types come from
  WordPress, so the demo cannot show them; `TaskTypesTest.php` covers them.
- Not pushed; the owner session asks the user.

# 2026-12-24 — Sync from Triplan 5f78ff5: groups of open tabs (#1677)

- Moved the pin from `92a180d` to `5f78ff5` (the merge of PR #1681), on top of `25bff16`.
- Core changes:
  - PR #1679 (#1677): `tab-groups.js` after `tabs.js`, `CrmNextTabGroups.php`, the reserved
    preference kind `tabs`, the config key `tabGroups` and the PHP hook `tabs.names`;
  - PR #1644 (#1634): `CrmLoginFlow::checkPassword()` and `checkCode()`, and the optional hook
    `users.devices` of the users module. PR #1647 adjusts its layout in `users.css`.
- The rest of the range is Triplan's own (inbox, waiting lists, departures, journeys, phones,
  leads). It touches three kinds of files that projects get:
  - `scripts/build-crm-next.py` (PR #1655, #1665, #1668, #1670): Triplan's own pages only. No
    assembled shell links them and no starter holds them;
  - `tests/phpunit/crm-next-bootstrap.php` (PR #1651, #1672): two WordPress stubs;
  - `AGENTS.md`, `NEW-MACHINE.md` and the crm-ui skill (PR #1640): wording on the mobile app.
- All 916 mirror files match `5f78ff59` byte for byte. One kit copy changed, the crm-ui entry
  point in `.claude/skills`; its derived twin in `.agents/skills` takes the same description.
  The five other derived files were reconciled with no edit.
- ERP Next's own files: no list of core scripts to update, since `crm-next.mjs` writes the
  shell from the core's; no record kind of its own, so no `tabs.names` to add. Added: a comment
  in the kit's `app.js`, the feature in the README, `modules.json`, the ROADMAP and the demo
  README, and two demo limits.
- Checks at `5f78ff5`, run side by side:
  - `check` (32 tests, 188 links), `sync:check --offline --ref 5f78ff59` and `test:demo` pass;
  - `test:starter` passes. Every module: 61 suites (644 tests, 2 skipped), 9 Python files, 90
    PHPUnit tests. Core only: 26 suites (302 tests, 2 skipped), 3 Python files, 62 PHPUnit
    tests. `tab-groups.js` follows `tabs.js` in the four assembled shells.
- Looked at, in the demo (`npm start`, 1440 px, `/CRM/tasks`):
  - one tab dropped on another makes a group and opens its menu; named « Départ Atlas », green;
  - the contact linked in task #9101 joins the group, beside its task. The sample's contact
    2001 does not exist, so the link's id was set in the page to an existing contact, then
    clicked. A task opened from the list stays outside the group;
  - folded, the group shows « 3 ». After a reload the page starts on its list, the group is
    folded behind « Revenir aux fiches ouvertes », the tabs read « Tâche 9101 » and « Contact
    970001 », the tabs outside a group are gone, and a record loads on its first click;
  - on `/CRM/task-types` in English and dark mode: the group follows, the tab's menu makes a
    second one, and the six colours give 6.1:1 or more for the name on its group in both
    themes (computed from the stylesheet);
  - at 375 px: no group, no overflow, and the saved groups are unchanged;
  - the only 404s are `/favicon.ico` and the contact 2001. No server error;
  - on the first visit, while the tests were running, « Mes tâches » briefly said « Aucune tâche »
    before its 29 tasks came. Seen once, not explained.
- Found for Triplan (ROADMAP, open points): no `tabs.names` for `task-type`; « Agrandir la
  fiche » without effect until a record is chosen; the sample contact 2001.
- Not pushed; the owner session asks the user.

# 2026-12-23 — Sync from Triplan 92a180d: « Réessayer » is a registered action (#1625)

- Moved the pin from `baa1eb1` to `92a180d` (the merge of PR #1627), on top of `d253310`.
- Generic change, PR #1627 (#1625):
  - the « Réessayer » buttons of the calendar, contact, dashboard, menu, personal, task and
    user hosts register with `CrmNextWorkspace.extend({actions: {'retry-…': handler}})` when
    their page mounts, no longer with a click listener on `document`. The workspace used to
    handle the same click too and say « Action en cours de raccordement »;
  - `shell.js`: « Effacer la recherche » stops its click;
  - new portable suite `crm-next-action-wiring.test.js`, listed in `crm-next-portable.json`.
    It reads every script of the project's `assets/crm-next/`, its own `app.js` included.
    `crm-next-generic-app.test.js` has 8 more cases; `crm-next-core.md` gives the contract
    (« Workspace part »).
- Also in the range, Triplan-only: campaign results and comparison (PR #1620, #1623, for
  #964), campaign actions (PR #1621, #1602), docs (PR #1622, #1624, #1626). PR #1621 changes
  one copied core file, `scripts/build-crm-next.py`: its new lines name only Triplan's
  `ad-costs-campaign-actions.js`, which no assembled shell links.
- All 902 mirror files match `92a180dd` byte for byte. No kit copy changed.
  `kit/docs/TECHNICAL.md` and `kit/docs/ACTIVE_SESSION.md` were reconciled with no edit: their
  Triplan changes are Triplan's campaign controls and its own log.
- ERP Next's own files (kit, demo, scripts, `ADOPTING.md`): none listens for a retry by hand.
  The one change outside the mirror is a comment in the kit's `app.js`, under the page
  example, on how a page registers its buttons. It matches none of the new suite's patterns.
- Projects already in use: the new suite reads their own scripts too. It fails a listener that
  reads an action by hand on `document`, or elsewhere without stopping the click, and a
  « Réessayer » with no handler. Such a page registers the action instead.
- Checks at `92a180d`, `test:starter` with `test:demo` and then `check` with
  `sync:check --ref 92a180dd` run in parallel:
  - `check` (32 tests, 188 links) and `sync:check` offline pass; `test:demo` passes;
  - `test:starter` passes. Every module: 60 suites (630 tests, 2 skipped; 11 more, the new
    suite's 3 and the generic app's 8), 9 Python files, 87 PHPUnit tests. Core only: 25 suites
    (290 tests, 2 skipped; the new suite's 3), 3 Python files, 59 PHPUnit tests;
  - the new suite is in `.starter/all-modules` and `.starter/core-only`. No assembled shell
    (`all-modules`, `core-only`, `demo`) links `ad-costs-campaign-actions.js`.
- Looked at, in the demo (`npm start`, French):
  - `/CRM/contacts` with `contact-data.js` moved out of `.starter/demo/` for the first load:
    « Contacts indisponibles », « Module indisponible. Réessayez. » and « Réessayer ». The
    console shows only that 404;
  - with the file back and a watcher on the page for « raccordement », one click on
    « Réessayer »: the list loads (6 rows) and no message appears. The server log shows
    config, counts and list once (11:36:25), a reload at the first heartbeat tick (:28,
    `heartbeat` starts at 0), then one every 30 s. A normal load does the same: 11:37:01, :16,
    then every 30 s;
  - control on the same page: a button with an unregistered `data-action` shows « Action en
    cours de raccordement. Aucune modification enregistrée. » and the watcher records it;
  - no other console error. The server's other 404s are `/favicon.ico` and my own probe.
- Not pushed; the owner session pushes after its check.

# 2026-12-22 — Sync from Triplan baa1eb1: generic task wording (#1618)

- Moved the pin from `261999e` to `baa1eb1` (the merge of PR #1619), on top of `860acc9`.
- Generic change, PR #1619 (#1618), all in the tasks module:
  - JS hook `taskItems` (`{column, count({resolved, total}), title}`), read by `task-page.js`
    and `tasks.js`. Triplan gives « Éditions » in its own `record-types.js`; ERP Next gives
    nothing, so the list has no « Éditions » column and the texts say « éléments »;
  - the « Demandes de capacité » button shows only when `tasks.config` gives
    `capacity_creators` (Triplan only);
  - `TaskModule::config()` returns `workflows`: the type editor and the types filter offer only
    those automations;
  - `scripts/crm_next_task_fixtures.py` defaults to `WORKFLOWS = []`: no capacity type, no
    tasks 9102, 9108 and 9109, no capacity setting. The kit's application module sets neither
    `WORKFLOWS` nor `taskItems`;
  - `crm-next-core.md`: the hook table, `tasks.config`, `tasks.workflows`, and the accent
    outline sentence corrected (the section buttons keep `--accent-ink` in dark mode too).
- Also in the range, Triplan-only: inbox absences (PR #1612, #981), campaign product titles
  (#1613), equipment prices (#1614), docs (#1615, #1616, #1617). None changes a file that a
  project gets: every changed file found in `.starter/` comes from PR #1619.
- All 898 mirror files match `baa1eb18` byte for byte. No kit copy changed.
  `kit/docs/ACTIVE_SESSION.md` was reconciled with no edit.
- Projects already in use: the shared table saves a column order by position, so removing the
  « Éditions » column can move a user's own order of the tasks list. Such a user may need to
  reorder it once.
- Docs: a ROADMAP current-state entry; the fixtures open point says the task fixtures lost the
  capacity type and that the remaining travel words are sample data (Triplan #1303); the
  focus-colour point says `crm-next-core.md` is now right. The demo README names #1303.
  Nothing in `demo/public` described the old wording.
- Checks at `baa1eb1`, `test:starter` with `test:demo` and then `check` with `sync:check` run in
  parallel:
  - `check` (32 tests) and `sync:check` offline pass; `test:demo` passes;
  - `test:starter` passes. Every module: 59 suites (619 tests, 2 skipped; 5 more, the tasks
    module's), 9 Python files, 87 PHPUnit tests. Core only: unchanged, 24 suites (287 tests,
    2 skipped), 3 Python files, 59 PHPUnit tests.
- Looked at, in the demo (`npm start`, dark theme):
  - `/CRM/tasks` at 1440 px: columns ID, Tâche, Type, Statut, Priorité, Assignés, Échéance,
    Modifiée (no « Éditions »); « Mes tâches » totals 29, without 9102, 9108 and 9109. The
    « Demandes de capacité » button is in the page but `hidden`;
  - at 375 px: 20 cards, no « édition », « élément » or capacity text, no overflow. Task #9101
    opens with six sections; its hidden items section is titled « Éléments »;
  - `/CRM/task-types`: four types, all « Aucune automatisation », no capacity type. The
    Automatisation column filter lists only « Aucune automatisation ». In « Tâche générale »,
    editing « Automatisation » offers only « Aucune automatisation »; Annuler restores it and
    the type stays at version 1;
  - the travel words left are sample data (#1303): « Contrôle qualité » links « Édition,
    Prestataire », and the bell shows « préparer le rooming de l’édition Test » and « vérifier
    le paiement N° 9001 »;
  - no console or server error.
- Not pushed; the owner session pushes after its check.

# 2026-12-22 — Sync from Triplan 261999e: the dark outline follows `--focus` (#1589)

- Moved the pin from `b38ff66` to `261999e` (the merge of PR #1609), on top of `268752d`.
- Generic change, PR #1609 (#1589): `styles.css` sets `--focus:var(--accent)` in the dark
  theme, `html[data-theme="dark"] :focus-visible` uses `var(--focus)`, and the dark rule for
  `.switch-field` is gone. `crm-next-core.test.js` checks both; `crm-next-core.md` says where
  the token applies.
- Also in the range, Triplan-only:
  - PR #1598 (#1587, HR equipment) and PR #1606 (#1601, campaign products). Neither changes
    a file of the core or a generic module. They change Triplan's own `app.js`, its
    `CrmNextApp` layer, `phpunit.xml`, its fixtures and tests. The one file a manifest names,
    `build-crm-next.py`, only adds the equipment files to its list of Triplan files. One
    file a project gets is touched: `scripts/crm_next_dashboard_fixtures.py`, copied byte
    for byte with the dashboards module, gains a `CAMPAIGNS` hook (#1601) that only a
    « campaigns » block kind calls. The kit's `crm_next_application.py` replaces the blocks
    and defines no such kind, so nothing changes for ERP Next;
  - PRs #1607 and #1611: Triplan's docs.
- All 898 mirror files match `261999e0` byte for byte. No kit copy changed.
  `kit/docs/TECHNICAL.md` and `kit/docs/ACTIVE_SESSION.md` were reconciled with no edit.
- Docs: the dark-mode sentences in `docs/BRANDING.md`, `kit/docs/VISUAL-IDENTITY.md` and the
  ROADMAP (current state and the open point, now resolved for dark mode).
  - Kept: a project that sets only a light `--focus` still gets it in dark mode. In the demo,
    with the kit's dark line removed, the dark outline became the light `#2b2f34`, hard to see
    on the dark surface. The kit's `html:root` in `app.css`, loaded after `styles.css`, outranks
    the core's dark block.
  - Corrected: a rule that outlines with `--accent-ink` or `--accent` and outranks the new
    dark rule (more specific, or as specific and later) keeps its colour in dark mode too.
    With those two tokens painted, the section expand and collapse buttons outlined with
    `--accent-ink` in dark mode; the button, table control and search took `--focus`. No
    `--accent` case was seen. Triplan's `crm-next-core.md` says « in the light theme ».
- Checks at `261999e`, `check` with `sync:check` and `test:starter` with `test:demo` run in
  parallel (they write different folders):
  - `check` (32 tests) and `sync:check` offline pass; `test:demo` passes;
  - `test:starter` passes with the same counts as at `b38ff66`. Every module: 59 suites (614
    tests, 2 skipped), 9 Python files, 87 PHPUnit tests. Core only: 24 suites (287 tests, 2
    skipped), 3 Python files, 59 PHPUnit tests. The #1609 checks extend an existing test of
    `crm-next-core.test.js`, copied unchanged into both projects.
- Looked at, in the demo (`npm start`), dark theme, 1440 px, keyboard focus in headless
  Chrome: « Créer une tâche », the « Statut » filter, « Configurer le tableau », « Rechercher
  dans le tableau », a row checkbox and the search box all outline with the kit's `#dfe2e5`.
  The kit's dark `--accent-ink` is `#dfe2e5` too: the painted run is what shows they follow
  `--focus`. No server error; the console showed only refused connections from before the
  server answered, and the server's one 404 is the browser's `/favicon.ico` (no tab icon in
  the plain starter).
- The 375 px click of the previous entry: the script's selector `[data-task-open="9101"]`
  matched the table's title button first. That button is in the hidden table (0 × 0 at the
  page's corner), so the click landed on the page. The card's own button is the top element at
  its centre, and a real click there opens the record, with or without touch emulation. Not a
  defect.
- Not pushed; the owner session pushes after its check.

# 2026-12-22 — Sync from Triplan b38ff66: section fullscreen, busy linked records (#1600, #1596)

- Moved the pin from `64d5308` to `b38ff66` (the merge of PR #1599), on top of `c50a391`, in two
  sync commits: `d023999` (PR #1603, #1600) first, then `b38ff66` once #1596 was merged.
- Generic change, PR #1603 (#1600):
  - `responsive-workspace.js` marks every element between a record's host and its section grid
    (`workspace-block-container`). `responsive-workspace.css` hides what is beside that path
    and names no wrapper. Before, expanding a section blanked every record whose wrapper was
    not one of three Triplan names. In ERP Next that meant tasks, task types, users and roles,
    and any record registered through `workspaceLayout`.
  - The saved scroll position is that of the `.record-scroll` holding the grid.
  - `personal-pages.js`: Escape restores an expanded section before it closes the calendar
    pane.
  - Tests and docs: `crm-next-responsive-workspace.test.js`, `crm-next-personal-pages.test.js`,
    `docs/crm-next-core.md`, `docs/DESIGN-CRM.md`; the ratchet's word count for
    `responsive-workspace.css` drops from 32 to 26.
- Generic change, PR #1599 (#1596): in `record-editor.js` `runAction`, a linked record (`ids`)
  that cannot be leased stops the action before anything is sent. The record being edited
  stays editable (status 422, the #645 rule). A linked record open read-only in the same page is
  asked for again instead of being reported as a draft; a lost connection still locks. Test
  `crm-next-record-editor.test.js`; docs `crm-next-core.md`. The lead wording in
  `record-types.js` is Triplan's.
- Also in the range:
  - PR #1597 (#1588): `dashboard-charts.js` gains generic chart options (stacked bars, values on
    bars, a dashed marker, wrapped axis labels, a colour per dataset) and exports its palette;
    PR #1604 keeps the tallest value clear of the marker. Neither adds Triplan wording: the
    marker's label comes from the caller. The Marketing dashboard's first-contact block is
    Triplan's: `first-contact-block.js` is outside the core manifest, so no ERP Next bundle
    carries it, and its `index.html`, `build-crm-next.py` and `bundle-manifest.json` entries
    are Triplan's shell and bundle;
  - PR #1595 (email campaigns, `campaigns-page.js`) and PR #1605 (docs): Triplan-only.
- All 890 mirror files match `b38ff66e` byte for byte. No kit copy changed.
  `kit/docs/TECHNICAL.md` and `kit/docs/ACTIVE_SESSION.md` were reconciled with no edit.
- ERP Next side: no change. No kit or module stylesheet worked around the old wrapper list. No
  kit or demo module passes `ids` to `runAction`: the demo's guarded actions are the workspace
  actions, which pass `{refresh}`. #1596 rests on the portable test (see Checks).
- Checks at `b38ff66`:
  - `check` passes, and `sync:check` passes offline;
  - `test:demo` passes;
  - `test:starter` passes:
    - every module: 59 suites (614 tests, 2 skipped), 9 Python files, 87 PHPUnit tests;
    - core only: 24 suites (287 tests, 2 skipped), 3 Python files, 59 PHPUnit tests.
  - Jest gains 13 tests with every module and 11 in the core-only project, mostly the
    responsive workspace's fullscreen cases. The #1596 case extends an existing record-editor
    test: the action is refused with « Une fiche liée est en cours de modification par un
    autre utilisateur. », nothing is sent and the record stays editable.
- Looked at, in the demo (`npm start`): task #9101, whose sections sit in its own
  `.task-workspace` wrapper. « Description » was expanded, restored with its button, expanded
  again and restored with Escape:
  - at 1440 px, in the pane and in headless Chrome (real clicks and keys). Expanded, the
    section fills the record pane (424 × 784, the scroller's size) and the other sections are
    hidden; the wrapper carries `workspace-block-container`;
  - at 375 px, in the pane with clicks under phone emulation, from the task card. The section
    fills the scroller (616 of 696 px; the rest is the 80 px kept for the phone's menu bar);
    no overflow. In headless Chrome a real click at this width did not reach the card (the
    script's selector matched the hidden table's button first; see the `261999e` entry), so
    the screenshots opened the record with a scripted click;
  - both ways of restoring bring back all six sections, the record stays open and focus
    returns to « Agrandir le bloc Description ». No server errors; the headless runs logged
    no console error, and the pane only two refused connections from an earlier load.
- Not pushed; the owner decides.

# 2026-12-22 — Sync from Triplan 64d5308: the focus colour, the two-step button on phones (#1589, #1590)

- Moved the pin from `0a0d3f5` to `64d5308` (the merge of PR #1593), on top of `21bc4af`.
- Generic change, PR #1593:
  - `styles.css` gains the `--focus` token (`#147782`) for the outline of the focused button
    or field. The core and module sheets use it; the vendor copies use
    `var(--focus, <earlier colour>)`. `crm-next-core.test.js` refuses fixed outline colours.
  - Below 600 px the two-step page's provider button and fields are 44 px tall
    (`--touch-height`). `RendererTest` checks it.
  - Docs: `docs/crm-next-core.md`.
- Everything else is Triplan-only: its own sheets' outlines (`editions-workspace.css`,
  `providers-workspace.css`, `room-map.css`), the lead payment transfer (#1574) and session
  notes. All 888 mirror files match `64d53085` byte for byte. No kit copy changed.
  `kit/docs/ACTIVE_SESSION.md` was reconciled with no edit.
- Kit:
  - `app.css` sets `--focus` for the neutral palette: `#2b2f34` light, `#dfe2e5` dark, 12:1 or
    more against surface and canvas.
  - `scripts/brand.mjs` takes an approved `focus` per theme and refuses one under 3:1 against
    that theme's surface and canvas (approved or the starter's). Without one, the accent
    outlines when it reaches 3:1, else the neutral outline stays. An approved surface or
    canvas the neutral outline does not reach 3:1 on needs its own `focus`. The kickoff
    decisions in `docs/VISUAL-IDENTITY.md` record which.
- Tests (interview tests): an approved focus, the accent as focus, an accent too light (a
  yellow with dark text), no identity, the starter's own outline in both themes. They refuse
  a focus under 3:1 and a surface the neutral outline cannot be seen on. The kickoff test
  checks both accents as outlines. Unit fixtures now use the kit's real `app.css`.
- Docs: `docs/BRANDING.md` gives the `focus` rule and what projects kicked off earlier add: a
  `--focus` line in each theme block of `app.css`. One line is not enough, since `html:root`
  outranks the core's dark rules. `ADOPTING.md` and the kit's `VISUAL-IDENTITY.md` follow;
  the ROADMAP's two-step button point is resolved.
- Checks:
  - `check` passes, and `sync:check` passes offline at `64d53085`;
  - `test:demo` passes;
  - `test:starter` passes:
    - every module: 59 suites (601 tests, 2 skipped), 9 Python files and 87 PHPUnit tests;
    - core only: 24 suites (276 tests, 2 skipped), 3 Python files and 59 PHPUnit tests.
    The new core outline test is in Jest; `RendererTest` adds two assertions.
- Looked at, focus moved with Tab or a click. Pages:
  - the plain starter: the demo's CRM pages and the every-module sign-in card;
  - a coloured project: the core-only starter (green accents) and its sign-in card;
  - CRM pages at 1440 px. Colours were read in the browser pane: the coloured CRM page in
    both themes, the plain one in dark, both sign-in cards. Every image is a headless Chrome
    screenshot, which also covers the plain CRM page in light: the pane takes none while the
    session is not open in a window. Dark mode came from the app's own switch and stored
    preference.
- Outlines, with contrast against surface and canvas:

  | Page | Light | Dark |
  |---|---|---|
  | Coloured CRM page | `#205746`, 8.4 and 7.5 | `#94D6B9`, 9.7 and 10.8 |
  | Plain CRM page, search box | `#2b2f34`, 13.5 and 12.0 | `#dfe2e5`, 12.4 and 13.8 |
  | Plain CRM page, buttons | `#2b2f34` | `#b9bec4`, the accent, 8.6 |
  | Sign-in cards (light only) | project's colour or `#2b2f34` | — |

  - The sign-in card has no dark mode.
  - The two-step page (stand-in provider markup) at 375 px: the provider's button and field
    are 44 px tall; no overflow. No console or server errors.
- Finding for Triplan (ROADMAP): the core does not use `--focus` everywhere yet:
  - in dark mode it outlines every focused element with `--accent`. An approved dark `focus`,
    or the neutral one kept for a weak dark accent, reaches only the search box. The kickoff
    line « Focus outline · Dark » can then name an outline the buttons do not show;
  - many controls use `--accent-ink`;
  - the new test accepts any token.
- Not pushed; the owner decides.

# 2026-12-22 — Sync from Triplan 0a0d3f5: sign-in colours and the preview's tab icon (#1583, #1584)

- Moved the pin from `e1449a1` to `0a0d3f5` (the merge of PR #1585), on top of `13afef4`.
- Generic change, PR #1585:
  - `renderer.brand` gains `letterMark`. With it, `stylesheet` only gives the colours and the
    sign-in card keeps the name's first letter; `stylesheet` alone still shows the mark.
  - The two-step page's provider button uses `--on-accent`.
  - The preview replaces the empty icon with its application's `icon`.
  - Tests: `RendererTest` and the portable preview test. Docs: `docs/crm-next-core.md`.
- Everything else is Triplan-only: its preview icon, the email outage alert and retries
  (with a `wp_mail` stub in the PHPUnit bootstrap), email destination names, HR docs. All 888
  mirror files match `0a0d3f5e` byte for byte. No kit copy changed.
  `kit/docs/ACTIVE_SESSION.md` was reconciled with no edit.
- Kit:
  - `includes/App/Shell.php` gives every project `'stylesheet' => 'app.css'`, and `HAS_LOGO`
    (false by default) in place of `MARK_STYLESHEET`, as `'letterMark' => !HAS_LOGO`. The
    card has the project's colours, the starter's neutral ones by default, and its logo or the
    letter. `scripts/brand.mjs` sets `HAS_LOGO` with a logo.
  - `scripts/crm_next_application.py` reads `TAB_ICON` from `Shell.php`, so the preview shows
    the same icon. It reads it only when the file exists: the public demo packs no PHP file
    (`demo/public/build.py`); the first `test:demo` run failed on that.
- Tests:
  - the kit's `StarterTest` checks `app.css` on the card and the logo or the letter.
    `core-only` covers the logo, `all-modules` the plain starter;
  - the interview tests check `HAS_LOGO` for a logo, colours alone and no identity;
  - a new kit Python test, `tests/python/test_preview_icon.py`, starts the project's preview
    and checks the icon against `TAB_ICON`. `core-only` covers an icon, `all-modules` none.
- Docs: `docs/BRANDING.md` says what projects kicked off earlier change in `Shell.php` and
  `crm_next_application.py`. `ADOPTING.md`, `docs/BACKEND.md` and the kit's
  `VISUAL-IDENTITY.md` follow. The ROADMAP's two open points are resolved.
- Checks:
  - `check` passes, and `sync:check` passes offline at `0a0d3f5e`;
  - `test:demo` passes;
  - `test:starter` passes:
    - every module: 59 suites (600 tests, 2 skipped), 9 Python files and 87 PHPUnit tests;
    - core only: 24 suites (275 tests, 2 skipped), 3 Python files and 59 PHPUnit tests.
- Served over HTTP, with the temporary PHP server of the last rounds. Its `.claude/launch.json`
  entry was removed afterwards. Three projects:
  - a copy of the every-module starter with a colours-only identity, applied by `brand.mjs`;
  - the plain every-module starter;
  - the core-only starter (logo) as a check.
- Results for the two projects without a logo, sign-in and two-step pages at 1440 and 375 px:
  - every page loads `app.css`;
  - colours only: the letter, and the green button with white text (contrast 8.4), the
    provider's button too;
  - plain starter: the letter and the neutral grey button (8.1). Triplan's teal is gone;
  - no overflow and no console errors.
- The logo project was only read by script, on the two-step page at 1440 px: the mark, the
  green provider button and its tab icon.
- Limits: the two-step page used stand-in provider markup; the letter's tile stays the
  starter's dark neutral, since the test identity approves accent colours only; dark mode and
  the password pages were not rendered.
- The server log had `/favicon.ico` 404s on several loads and none on a last plain load of
  the no-icon card. Their cause is not established.
- The demo (`npm start`) runs the new application module: its icon is `data:,`, with no failed
  resources and no server errors.
- The preview's icon: `core-only` shows `identity/icon-….png`, `all-modules` keeps `data:,`.
- Finding for Triplan (ROADMAP): the provider's button is 37 px tall on a phone.
- Pushed by the owner session (`origin/main` at `21bc4af`).

# 2026-12-22 — Sync from Triplan e1449a1: the browser tab's icon (#1571)

- Moved the pin from `fec9f1e` to `e1449a1` (the merge of PR #1572). The six earlier commits
  stay.
- Generic change, PR #1572: `renderer.brand` gains `icon`, a bundle file (default empty).
  - `CrmNext::iconLink()` writes it in place of the page's empty icon (`data:,`) and on the
    sign-in card. Without one the icon stays empty.
  - Test: `RendererTest`. Docs: `docs/crm-next-core.md`.
- Everything else is Triplan-only: its icon value and `triplan-icon.png`, and HR rule changes
  (#1568: payroll, payslips, leave, employees). All 888 mirror files match `e1449a18` byte for
  byte. No kit copy changed. `kit/docs/TECHNICAL.md` was reconciled with no edit. The
  starters still copy 341 and 169 files: Triplan's icon is not among them.
- Kit: `includes/App/Shell.php` gives `TAB_ICON`, empty by default, as the brand's `icon`.
  `scripts/brand.mjs` sets it at kickoff:
  - to the approved `icon`, which must be a square PNG of at least 32 px;
  - else to a PNG, JPEG or WebP `logo`, the file the kickoff already writes;
  - an SVG logo is only inlined in `app.css` and never served as a file, so it gives no icon.
    The kickoff decisions in `docs/VISUAL-IDENTITY.md` say so, and suggest a PNG icon.
- Tests:
  - the core-only test identity adds `tests/starter/icon.png`, the test mark drawn at 64 px;
  - the kit's new `StarterTest` runs the project's own `index.html` through the core. It
    checks the icon link and the file, or the empty icon. `core-only` covers the first,
    `all-modules` the second;
  - the interview tests cover an approved icon, a raster logo alone, an SVG logo alone and no
    identity. They refuse a wide, a 16 px and a JPEG icon.
- Docs:
  - `docs/BRANDING.md` says what a good icon is: a square PNG readable at 16 px on light and
    dark tabs, and its own file on a filled tile for a wide or thin mark;
  - it also says what projects kicked off earlier add: the file and `'icon' => ...`;
  - `ADOPTING.md`, `docs/BACKEND.md` and the kit's `VISUAL-IDENTITY.md` name the constant.
- Checks:
  - `check` passes, and `sync:check` passes offline at `e1449a18`;
  - `test:demo` passes;
  - `test:starter` passes:
    - every module: 59 suites (600 tests, 2 skipped) and 87 PHPUnit tests;
    - core only: 24 suites (275 tests, 2 skipped) and 59 PHPUnit tests.
- Served over HTTP: last round's temporary PHP server rendered each starter's CRM page and
  sign-in card with its test stubs. Its `.claude/launch.json` entry was removed afterwards.
  It is PHP's own server, so the kit's `.htaccess` was not applied.
  - `core-only`: both icon links answer 200 `image/png` with the test icon's bytes. The
    browser decodes it at 64×64.
  - `all-modules`: both keep `data:,`, and the card asks for no icon at all.
- Demo opened: no failed resources and no server errors. Its tab icon is `data:,`: the demo
  has no identity, and the preview never replaces that line (ROADMAP open point).
- The owner kept the SVG rule: an SVG logo without an `icon` gives no tab icon (ROADMAP).
  The preview's icon is an open point for Triplan.
- Pushed with the owner's OK.

# 2026-12-22 — Sync from Triplan fec9f1e: the brand mark on the sign-in card (#1565)

- Moved the pin from `e0719a2` to `fec9f1e` (the merge of PR #1567). The four #1535 commits stay.
- Generic change, PR #1567: `renderer.brand` gains `stylesheet`, the bundle file that draws
  `.brand-symbol` (default empty).
  - With one, the sign-in card (login, two-step verification, password pages) loads it after
    `styles.css` and shows the mark.
  - Without one, it keeps the name's first letter (`.next-auth-letter`).
  - Test: `RendererTest`. Docs: `docs/crm-next-core.md`.
- Everything else is Triplan-only: email campaigns part 5 (#975), leave rules docs, Meta
  production evidence. All 887 mirror files match `fec9f1e9` byte for byte. No kit copy changed.
  `kit/docs/ACTIVE_SESSION.md` was reconciled with no edit.
- The kit tells the two cases apart with one constant:
  - `includes/App/Shell.php` has `MARK_STYLESHEET`, empty, given as the brand's `stylesheet`;
  - `scripts/brand.mjs` sets it to `'app.css'` when it applies an approved `logo`. It refuses if
    `Shell.php` has no such line.
  - With a logo, the card shows the mark, and `app.css` also brings the project's colours.
  - Without one, the card keeps the letter: the starter's plain grey square looks worse there.
  - The letter case keeps the core's colours (navy letter, teal button): `app.css` can't load
    without turning the letter into `.brand-symbol`. This page looked like that before too.
- Tests:
  - `test:starter` now kicks the core-only project off with a test identity:
    `tests/starter/brand.json`, a green palette and the logo `tests/starter/mark.svg`;
  - the kit's `StarterTest` renders the card around the core's login form. It checks the mark
    and `app.css` when `app.css` draws a logo, and the letter otherwise. `core-only` covers the
    first case, `all-modules` the second;
  - the interview tests check that `brand.mjs` sets `app.css` with a logo and leaves `Shell.php`
    alone with colours only.
- Docs:
  - `docs/BRANDING.md` replaces « Sign-in … can use different templates » with what the
    kickoff does. It says projects kicked off before this sync keep the letter until they add
    `'stylesheet' => 'app.css'`;
  - `ADOPTING.md`, `docs/BACKEND.md` and the kit's `VISUAL-IDENTITY.md` name the constant.
- Checks:
  - `check` passes, and `sync:check` passes offline at `fec9f1e9`;
  - `test:demo` passes;
  - `test:starter` passes:
    - every module: 341 files, 59 suites (600 tests, 2 skipped) and 85 PHPUnit tests;
    - core only: 169 files, 24 suites (275 tests, 2 skipped) and 57 PHPUnit tests.
- Sign-in card served over HTTP:
  - a temporary PHP server rendered each starter's card with its test stubs. Its
    `.claude/launch.json` entry was removed afterwards;
  - at 1440 and 375 px:
    - `core-only` shows the green mark, 30×30 px and centred on the name, with the green
      button;
    - `all-modules` shows « L » with the core's colours;
  - no overflow and no console errors.
- Pushed with the owner's OK.

# 2026-12-22 — Sync from Triplan e0719a2: the menu shows even if a page fails (#1535)

- Moved the pin from `79b9fff` to `e0719a2` (the merge of PR #1555), at the owner session's
  request. The two #1535 commits stay as they were.
- Generic change, PR #1555. #1536 hid the menu until the whole page was ready, so a page that
  failed while being built left the menu hidden. The menu now has its own marker:
  - `shell.html` puts `data-nav-pending` on `#app`;
  - `workspace-host.js` removes it once the menu is drawn.
  - The preview's neutral menu now gives its submenus the ids `dashboards`, `relations`,
    `organisation` and `settings`. Those are the ids of the kit's workaround, which is removed.
  - Docs: « Navigation menu state » in `docs/crm-next-core.md`. Tests: in
    `crm-next-generic-app.test.js` and `test_crm_next_preview_portable.py`.
  - Also generic: Triplan's leave files added to `OWNED` in `build-crm-next.py`.
- Everything else is Triplan-only: leave (#1377), payslips (#1376), ad costs, employees, Payzone,
  transport feedback and docs.
- All 887 mirror files match `e0719a2b` byte for byte.
- Kit copies regenerated: `deploy.sh`, `server-test.sh` and `lib/server-env.sh`.
  - `deploy.sh` now sends the commit with the same Git push as `server-test.sh` (`server_push`,
    moved to `server-env.sh`). When the host's repository cannot take it, it sends the files
    themselves.
  - `server-env.sh` was a plain copy, so `server_push` came with Triplan's folder name
    (`~/.triplan-server-tests/repo.git`). A client project would push where `server-test.sh`
    never looks. `sync/triplan.json` now gives that file the « deploy » rules, which turn it into
    `~/.{{PROJECT_SLUG}}-server-tests/repo.git`.
- Derived kit files:
  - `DEVELOPMENT-WORKFLOW.md`: « Deployment » now describes that upload and the fallback,
    without Triplan's size and date;
  - `TECHNICAL.md`, `ACTIVE_SESSION.md` and `WORKING-TOGETHER.md` were reconciled with no edit.
  - All four were reconciled with `--offline --ref e0719a2…`.
- ROADMAP: the #1535 entry now covers #1555 and the uploads. The neutral-menu finding is
  resolved. The `triplan-next-` storage key finding stays for the owner to decide.
- Checks:
  - `check` passes, and `sync:check` passes offline at `e0719a2b`;
  - `test:demo` passes;
  - `test:starter` passes:
    - every module: 341 files, 59 suites (600 tests, 2 skipped) and 83 PHPUnit tests;
    - core only: 169 files, 24 suites (275 tests, 2 skipped) and 55 PHPUnit tests.
  - The assembled starter's scripts name only `~/.atelier-erp-server-tests`.
- Demo:
  - the four submenus carry their ids without kit code. No `pending` attribute is left on `#app`
    once the page is drawn;
  - 1440 px, light:
    - « Relations » stayed open after following « Contacts »;
    - the minimized menu stayed minimized after opening « Agenda » from its panel;
  - 1440 px, dark: the menu shows with « Relations » open;
  - 768 px, dark:
    - the drawer starts closed, with no overflow;
    - « Relations » and « Organisation » stayed open after following « Agenda »;
  - 1024 px, dark: minimized, then a new tab on « Contacts » opened minimized with both
    submenus open;
  - no console or server errors from these pages.
- Not pushed; the owner decides.

# 2026-12-22 — Sync from Triplan 79b9fff: menu state saved per account (#1535)

- Synced Triplan `develop` pinned at `79b9fff` (the merge of PR #1536), not the moving tip. The
  generic change: the account keeps the sidebar minimized and its submenus open, from page to
  page and in a new tab.
  - `CrmNextWorkspacePreferences` reserves the section kind `navigation` (`minimized`,
    `open.<submenu id>`), in the same user meta and AJAX action as the folded record sections.
    It keeps only true states, the latest 200. There is no migration.
  - `shell.js` and `workspace-host.js` read and save that state. `workspace-preferences.js`
    hands unsaved choices to the next page through `sessionStorage`. `shell.html` loads
    `workspace-preferences.js` before `shell.js` and minimizes the sidebar before the first
    paint.
  - Docs: « Navigation menu state » in `docs/crm-next-core.md`. Tests: the new
    `WorkspacePreferencesTest`, and additions to three portable suites.
  - Also generic: a `get_attached_file()` stub in `crm-next-bootstrap.php`, and Triplan's
    payroll files added to `OWNED` in `build-crm-next.py`.
- Everything else is Triplan-only: payroll (#1375), field app, email campaigns, transport
  feedback and docs.
- All 880 mirror files match `79b9fff4` byte for byte.
- Kit copies regenerated: `scripts/server-test.sh` and `scripts/lib/server-env.sh`. The upload
  is now a Git push to a bare repository on the server.
- Derived kit files:
  - `DEVELOPMENT-WORKFLOW.md` gains the generic part of Triplan's four new bullets on that
    upload (exit codes 255 and 4, `NOT RUN`, the 40-minute wait), without Triplan's sizes and
    dates;
  - `TECHNICAL.md`, `ACTIVE_SESSION.md` and `WORKING-TOGETHER.md` were reconciled with no edit.
- Pitfall: `--reconciled` without `--ref` (and `--repo`, `--offline`) records the source hashes
  at the moving `develop` tip, here `b8b5029`. Rerun at the pinned ref, it recorded `79b9fff`.
  Run it with the same options as the sync.
- The owner session's three checks:
  - submenu ids: the starter's default menus have them from the menus module (`relations`,
    `organisation`, `settings`). The preview's neutral menu has none, so the kit's demo
    application (`kit/scripts/crm_next_application.py`) adds them: `dashboards`, `relations`,
    `organisation`, `settings`;
  - entry pages: ERP Next has no shell of its own. `crm-next.mjs` composes `index.html` from
    `shell.html`. In both test projects it loads `workspace-preferences.js` just before
    `shell.js` and carries the inline script;
  - adopters: `ADOPTING.md` asks for submenu ids and reserves the kind `navigation`.
- ROADMAP: « Current state » has the change. « Risks and open points » has two findings for
  Triplan: the preview's neutral menu has no submenu ids, and the core's storage keys still
  start with `triplan-next-`.
- Checks:
  - `check` passes, and `sync:check` passes offline at `79b9fff4`;
  - `test:starter` passes:
    - every module: 341 files, 59 suites (599 tests, 2 skipped) and 83 PHPUnit tests;
    - core only: 169 files, 24 suites (275 tests, 2 skipped) and 55 PHPUnit tests;
  - `test:demo` passes.
- Demo, at 1024 px:
  - I opened « Relations », then followed « Contacts »: the submenu stayed open;
  - I minimized the menu, then opened « Agenda » from its panel: the menu stayed minimized, with
    « Relations » open;
  - a new tab on `/CRM/home` opened minimized with « Relations » open, from the saved state;
  - with `?locale=en` the four submenus keep the same ids;
  - at 375 px the saved « minimized » is ignored and the drawer starts closed. In the drawer
    the menu shows with « Relations » open; after « Organisation » was opened and « Contacts »
    followed, both stayed open;
  - no console or server errors.
- Also checked: a scratch PHPUnit test (not committed) in the assembled starter read the default
  menu's submenus: `relations`, `organisation` and `settings`, valid and unique. The kit
  registers no section kind, so none is named `navigation`.
- Not pushed; the owner decides.

# 2026-12-21 — Sync from Triplan 5b0012c: a press keeps its button (#1516)

- Synced Triplan `develop` at `5b0012c`. The generic change is Triplan PR #1518, in the core's
  `workspace-host.js`.
  - Pressing a button blurs the focused field. A re-render held while that field had focus used
    to show at that moment, take the pressed button off the page and lose the click.
  - A primary press now counts as interacting until its click, so the held re-render shows
    after it. A press with no click ends at `pointercancel`, `contextmenu`, the window's `blur`,
    1 s after `pointerup` or 10 s after the press.
  - A new portable Jest test in `crm-next-generic-app.test.js` covers it, and
    `docs/crm-next-core.md` explains it: modules need no `mousedown` guard of their own.
  - `crm-next-bootstrap.php`: the `WP_Query` stub's `wp_query_posts` may now be a closure, like
    `wp_query_found_posts` (Triplan commit `8ee2a8f`, from its email campaigns).
- Everything else is Triplan-only: `lead-trip-link.js` drops its own `mousedown` guard and Jest
  case, and email campaigns part 2 (#975).
- All 874 mirror files match `5b0012cf` byte for byte, and no kit copy changed.
  `kit/docs/ACTIVE_SESSION.md` was reconciled with no edit.
- Starter: no change. Neither the kit nor the docs had a `mousedown` guard to remove.
- ROADMAP: « Current state » has the fix. « Risks and open points » has a new finding: the
  preview registers no saveable sections for contacts, so collapsing one logs a 422.
- Checks:
  - `check` passes, and `sync:check` passes offline at `5b0012cf`;
  - `test:starter` passes:
    - every module: 340 files, 59 suites (593 tests, 2 skipped) and 79 PHPUnit tests;
    - core only: 168 files, 24 suites (271 tests, 2 skipped) and 51 PHPUnit tests. That project
      does not get the new test, whose suite needs seven modules;
  - with Triplan's previous `workspace-host.js` in the assembled starter, the new test fails;
    restored, the whole suite passes;
  - `test:demo` passes.
- Demo, at 1024 px: in a contact record, with « Prénom » focused and a re-render held by
  `CrmNextWorkspace.defer()`, a real click on the « Identité » section button collapsed it. The
  click reached the button before the re-render, which followed about 70 ms later. No server
  error. The only console errors were the contacts 422 above and a 404 from a URL I requested by
  hand.
- Also updated: the #1510 entry now says it was pushed.
- Pushed: `origin/main` had these commits when the #1535 sync started.

# 2026-12-21 — Sync from Triplan 2820a5f: plain sign-out link (#1510)

- Synced Triplan `develop` at `2820a5f`. The generic change is Triplan PR #1513: the new
  `CrmNext::logoutUrl()` returns the hook `navigation.logout_url`'s link, or `wp_logout_url()`,
  with `&amp;` turned back into `&`.
  - The page's configuration (`logoutUrl`) and the menus' logout action use it.
  - The portable `crm-next-bootstrap.php` gains a `wp_logout_url()` stub that escapes like
    WordPress. `RendererTest` and `MenusTest` gain a test each, and `docs/crm-next-core.md` the
    hook's new row.
  - `build-crm-next.py` only adds Triplan's `lead-trip-link.js` (#1442) to `OWNED`.
- Everything else is Triplan-only: the private trip linked to a destination (#1442), email
  campaigns 1a and 1b (#975), inbox notes and mentions (#981), edition counts (#1504) and the team
  dialog (#1464).
- All 874 mirror files match `2820a5fa` byte for byte, and no kit copy changed.
  `kit/docs/TECHNICAL.md` and `ACTIVE_SESSION.md` were reconciled with no edit.
- What this fixes in ERP Next: `Navigation` provides `wp_logout_url(home_url('/CRM/login'))`,
  which WordPress escapes, so « Se déconnecter » stopped on WordPress's confirmation page. The
  core now makes the link plain; `Navigation` needs no change.
- Starter tests: the kit's own `wp_logout_url()` stub returned an unescaped link, which hid this
  bug. It is removed: the generic bootstrap loads first and its stub escapes like WordPress. The
  new `testSignOutLinkIsPlainAndReturnsToTheCrmLogin` checks that the link comes out plain,
  carries the nonce and returns to `/CRM/login`.
- ROADMAP: « Current state » has the fix. « Risks and open points » has a new finding: the
  portable bootstrap's stubs use `https://triplan.ma`, so a project's sign-out link in tests
  names Triplan's domain.
- Checks:
  - `check` passes, and `sync:check` passes offline at `2820a5fa`;
  - `test:starter` passes:
    - every module: 340 files, 59 suites (592 tests, 2 skipped) and 79 PHPUnit tests;
    - core only: 168 files, 24 suites (271 tests, 2 skipped) and 51 PHPUnit tests;
  - with the core's `&amp;` fix removed from the assembled starter, the new starter test and
    the two core tests fail; restored, they pass;
  - `test:demo` passes.
- The demo's preview sets its own sign-out link and does not run this PHP, so the change was not
  checked there.
- Also updated: the #1470 entry now says it was pushed.
- Pushed: `origin/main` had these commits when the #1516 sync started.

# 2026-12-21 — Sync from Triplan 1ff6d15: application notices in the bell (#1470)

- Synced Triplan `develop` at `1ff6d15`. The generic change is Triplan PR #1461: the tasks
  module's bell reads the new hook `tasks.notice_links`.
  - Each entry maps an event type to a callable that receives the payload and returns a link.
  - A notification without a task shows when it is a comment mention (built in, checked first) or
    one of the listed types.
  - The callable runs as the reader and rechecks access. An exception or an empty link hides the
    row.
  - `docs/crm-next-core.md` has the hook's row. `build-crm-next.py` only adds Triplan's HR files
    to `OWNED`.
- Everything else is Triplan-only:
  - the HR availability pages and grid (#1432, #1433, #1434);
  - `CrmNextApp\Hr`, which registers Triplan's three notice types;
  - inbox and editions changes.
- All 872 mirror files match `1ff6d159` byte for byte, and no kit copy changed.
  `kit/docs/TECHNICAL.md` and `ACTIVE_SESSION.md` were reconciled with no edit.
- Starter: no change. It registers no notice type, so its bell shows task notifications and
  comment mentions, as before.
- ROADMAP « Current state » and `modules.json` (tasks): the hook, what a project with its own
  notices must add, and that the starter registers none. Under « Risks and open points », the
  coverage finding now includes this hook: only Triplan's own `AssignmentsTest` tests it.
- Checks:
  - `check` passes, and `sync:check` passes offline at `1ff6d159`;
  - `test:starter` passes:
    - every module: 340 files, 59 suites (592 tests, 2 skipped) and 76 PHPUnit tests;
    - core only: 168 files, 24 suites (271 tests, 2 skipped) and 48 PHPUnit tests;
  - `test:demo` passes.
- Scratch test: Triplan's notice scenario, with its fake database, ran under the assembled
  starter's PHPUnit bootstrap. It was not committed. Results:
  - with no registration, an application notice stays hidden;
  - with Triplan's registration, the listed type shows with its link;
  - a refusing callable and an empty link hide the row;
  - the `mention` override and the entry that is not a list are ignored.
- The demo's preview does not run this PHP change, and no generic front-end file changed.
- Also updated: the #1453 and #1305 entries now say they were pushed, and the #1453 checks name
  the ref `sync:check` was run at.
- Pushed: `origin/main` had these commits when the #1510 sync started.

# 2026-12-16 — Sync from Triplan d9d2824: comment mentions in the bell (#1453)

- Synced Triplan `develop` at `d9d2824`, which carries the CRM Next port of #1411 (PRs #1441,
  #1445 and #1448). These parts are generic:
  - core: `CrmAccess::explicitlyAllows($permission, ?WP_User $user)`, and the renderer's default
    route keys gain `comment_id`;
  - comments module: the hook `comments.created`, `ObjectComments::readableBy()` / `admits()` and
    `CrmCommentThreads::mentions()`. `comments.js` opens the thread on `comment_id` and marks the
    comment;
  - tasks module: `CommentMentions` (hook `tasks.mention_threads`) and the inbox links with
    `comment_id`. The bell is now « Notifications » (« Tâches et mentions »).
- Everything else in the sync is Triplan-only: HR pages, inbox, records, `CrmNextApp\Comments` and
  the additions to the `OWNED` list in `build-crm-next.py`. All 865 mirror files match
  `d9d2824a` byte for byte. No kit copy changed. `kit/docs/TECHNICAL.md` and `ACTIVE_SESSION.md`
  were reconciled with no edit.
- Starter: `includes/App/Shell.php` lists `comment_id` in `renderer.query_keys`. That list replaces
  the renderer's own keys. The starter's PHPUnit test now checks two things:
  - the project's route keys include every default key of the renderer;
  - with the tasks module, `CommentMentions::notify` listens to `comments.created`, and no
    thread is registered.
- ROADMAP « Current state »: ERP Next registers no thread for `tasks.mention_threads` for now.
  Task comments are the only thread in the generic modules, and they already notify their tagged
  participants. The note also says what a project's own thread needs. Two findings for Triplan are
  in « Risks and open points ».
- `modules.json`: the tasks and comments entries mention the bell's mentions and
  `comments.created`.
- Checks:
  - `check` passes, and `sync:check` passes offline at `d9d2824a`;
  - `test:starter` passes:
    - every module: 340 files, 59 suites (592 tests, 2 skipped) and 76 PHPUnit tests;
    - core only: 168 files, 24 suites (271 tests, 2 skipped) and 48 PHPUnit tests;
  - with `comment_id` removed from the starter's keys, the new route-key test fails;
  - `test:demo` passes.
- Demo: the bell reads « Notifications » (« Tâches et mentions »), and « Tasks and mentions » with
  `?locale=en`. A task opened with `comment_id`:
  - opens the thread, marks only that comment, focuses it and scrolls it into view;
  - drops `comment_id` from the address;
  - looks right at 375 px and in dark mode;
  - logs no console error.
- Not covered: neither the preview nor the portable tests run mention delivery on the server.
- Pushed: `origin/main` had these commits when the #1470 sync started.

# 2026-12-15 — Sync from Triplan a6293d4: generic modules use the neutral names (#1298)

- Synced Triplan `develop` at `a6293d4` (PRs #1358 to #1391). Every generic module script uses
  only `CrmNext*` names, `legacyNames.counts` is empty, and no module lists `legacy-names` in its
  `uses`. The workshop alias files `dashboard-layout.js` and `dashboard-motion.js` are gone from
  the mirror.
- `legacy-names` is Triplan's, and projects no longer copy it: `scripts/crm-next.mjs` copies a
  module only when it is chosen or used, and nothing uses it now. A project assembled from the
  previous ERP Next commit and then updated loses `legacy-names.js`, `dashboard-layout.js` and
  `dashboard-motion.js` (« 3 removed »), its shell has no line for them, and
  `crm-next.mjs check` passes. No copied script names an earlier global.
- `modules.json` no longer names `legacy-names` with the core. `npm run check` skips the
  compatibility module named by `core-manifest.json` (`legacyNames.module`) and refuses it in
  the catalog. The public demo's smoke test reads the page configuration by its neutral name
  only. The kit's `app.js`, the starter and its tests named no earlier global.
- ROADMAP: the « Neutral names » bullet is updated and the open point about the generic modules'
  earlier names is removed.
- Also brought in, Triplan-only: the « Rôles » page (#661), « Historique des fiches », « Docs »
  and « Tâches planifiées » (#668), the inbox's contact and lead link (#977) and the HR brief
  (#1367). `kit/docs/TECHNICAL.md` and `ACTIVE_SESSION.md` were reconciled with no edit.
- `check`, `sync:check`, `test:starter` (all modules: 59 suites, 591 tests; core only: 24
  suites, 271 tests; in each, the 2 `legacy-names` tests skip because the module is not copied)
  and `test:demo` pass. In the demo, every module page opens with no console error, the dashboard
  layout editor resizes a block from the keyboard and cancels, and the only earlier global is
  `TriplanNextConfig`, which the core's page bootstrap still sets.
- Pushed on the owner's OK: `origin/main` moved from `6d0100b` to `804ac65`.

# 2026-12-15 — Sync from Triplan 28e64ac: hook reference (#1297)

- Synced Triplan `develop` at `28e64ac`, which carries PR #1351: `docs/crm-next-core.md` has
  « Hooks (#1297) », the 15 hooks the core and the generic modules read, with their values
  (`dashboardRenderers` included). The point is removed from ROADMAP « Risks and open points »;
  the kit's `app.js` now points to that section for hooks. Triplan's `assets/crm-next/README.md`
  stays in the mirror only.
- The hook check is portable and reads the project's own `docs/crm-next-core.md`. In both
  assembled starters (every module; core only) the two Jest hook tests,
  `build-crm-next.py --check-core` and `test_every_hook_the_core_reads_is_in_the_hook_reference`
  pass. With the table removed in a scratch copy, `--check-core` fails (exit 1).
- Also brought in: steadier golden captures (#1342, portable) and the shared-context `v2` branch
  rule (#1347). The kit's `DEVELOPMENT-WORKFLOW.md` (« A version kept on staging ») and
  `CONTEXT.md` carry that rule in generic words.
- `check`, `sync:check`, `test:starter` (all modules: 59 suites, 591 tests; core only: 24
  suites, 271 tests) and `test:demo` pass.
- Pushed: `origin/main` had these commits when the #1298 sync started.

# 2026-12-15 — Sync from Triplan 24f62b0: library folders no longer ignored (#1305)

- Synced Triplan `develop` at `24f62b0`, which carries PR #1346: Triplan's `.gitignore` now
  re-includes `assets/crm-next/vendor/`, `assets/vendor/` and `assets/js/vendor/` after
  `vendor/`. The point is removed from ROADMAP « Risks and open points ».
- `.gitignore`:
  - projects use the kit's derived `.gitignore`, never Triplan's. It already re-included
    `assets/crm-next/vendor/`. That exception is kept, and the kit now has Triplan's three
    exceptions and comment;
  - checked in a Git copy of the assembled starter: its 34 CRM Next vendor files are tracked, new
    files in the three folders show in `git status`, and Composer's `vendor/` and `node_modules/`
    stay ignored;
  - the sync still stores Triplan's Git control files with a `.mirror` suffix. For `.gitignore`
    it is no longer needed: under Triplan's old rules 45 mirror files in `assets/crm-next/vendor/`
    would be hidden, under the new ones none. It is kept for the three `.gitattributes` files and
    any later Triplan ignore rule.
- Only the kit's own files and Triplan's `build-crm-next.py` (Triplan pages added to its list)
  reach projects. The queue monitor links commits and branches to GitHub: a new rule in the
  « queue-monitor » set maps its Triplan repository URL to `{{GITHUB_REPO}}`; `server-test.sh
  --web` gains `--no-open`. Everything else is Triplan-only: the data recovery and explicit
  sources pages (#635, #668), « Options Triplan » (#663), the field app's « Ne répond pas »
  counter (#1338) and scan button (#1284), campaign fixes (#967), the app review note (#979)
  and Triplan's notes.
- `check`, `sync:check`, `test:starter` (all modules: 59 suites, 589 tests; core only: 24
  suites, 269 tests) and `test:demo` pass.
- Pushed: `origin/main` had these commits when the #1453 sync started.

# 2026-12-15 — Sync from Triplan 2832777: no default creation request (#1296)

- Synced Triplan `develop` at `2832777`, which carries PR #1332: the core no longer sends
  `triplan_next_creation`. The application names its creation action with
  `CrmCreate.configure({action})`; without one, a form that needs the request says « Requête de
  création indisponible. » and sends nothing. The point is removed from ROADMAP « Risks and open
  points ».
- Starter choice: no action. Its server answers no creation request, and the two forms it
  registers (tasks, contacts) bring their own `load` and `create`. The `app.js` note now states
  the contract and when to call `configure`.
- Files reaching projects: `create-wizards.js`, the English core texts, `crm-next-core.md`,
  `build-crm-next.py` (Triplan's own pages added to its list) and the portable create-wizards
  test (one more case). The kit's `server-test.sh` gained `--web`, served from
  `scripts/lib/queue-monitor.html`; a new copy rule set (« queue-monitor ») replaces that page's
  Triplan repository name and checkout path. The kit workflow doc says so. Everything else is
  Triplan-only: WhatsApp carousel campaigns (#967), the finance page (#662), the tracking
  simulator (#667), the scanner toast (#1284), simulator test events (#1324) and Triplan's notes.
- Demo: « Créer un contact » and « Créer une tâche » open with their fields, no refusal, no failed
  request and no creation request; a throwaway form without `load` and `create` shows the
  refusal and sends nothing. `check`, `sync:check`, `test:starter` (all modules: 59 suites, 589
  tests; core only: 24 suites, 269 tests) and `test:demo` pass.
- Pushed with the owner's OK.

# 2026-12-15 — Sync from Triplan c1efb42: Contacts card ✓ click (#1300)

- Synced Triplan `develop` at `c1efb42`, which carries PR #1313: the « Contact » card now saves
  on the first ✓ click after typing in a phone or e-mail field. The point is removed from
  ROADMAP « Risks and open points ».
- Only `contact-channels.js` reaches projects. The other files are Triplan-only: the ticket PDF
  and field-app scanner (#1280–#1284, jsQR vendored), the last-ad lead filter (#1276) and
  Triplan's notes. The kit's `server-test.sh` gained `--json`; the kit workflow doc says so.
- The new Jest cases for #1300 are in the mirror, but `crm-next-contact-channels.test.js` is not
  in Triplan's portable list, so projects do not run them.
- Checked in the demo with real clicks: a phone, then an e-mail, then ✓ once; each time the
  field's change fired before the click, the click landed and the card closed with
  « Contact enregistré ». No console error. `check`, `sync:check`, `test:starter` (all modules
  and core only) and `test:demo` pass.
- Projects' copy of `scripts/build-crm-next.py` now names jsQR among its shared files. Harmless:
  a project runs only its check, which passes.
- After this sync, Triplan `develop` moved to `aabe324` (#1314, WhatsApp campaign carousels):
  Triplan-only files and Triplan's notes, not taken, so `sync:check` reports ERP Next behind.
- The public demo on Hostinger still has the old file until it is rebuilt and republished.
  Pushed with the owner's OK.

# 2026-12-15 — Sync from Triplan phase 7 (#1187, #1271)

- The owner asked for this sync. Synced Triplan `develop` at `87f2f8e`. Phase 7 ended at
  `49d6101`. After it, #1278 added the server-test queue view and #1285 changed Triplan's lead
  list only. Phase 7 is done in README and ROADMAP; see
  [Phase 7](../ROADMAP.md#phase-7-core-separation).
- `kit/scripts/crm-next.mjs` lost the `stamp` step and its stale-stamp check, because the
  renderer now computes the bundle version. It removes an old `{assetVersion}` manifest and no
  longer needs the `LocaleTest.php` exception.
- The starter's `app.js` uses `CrmNextConfig` and `CrmNextLayout` and shows the record-type
  contract. The public demo reads `CrmNextConfig`. The docs and the kickoff skill no longer
  mention stamping. `legacy-names` is catalogued with the core.
- Derived files reconciled: `DEVELOPMENT-WORKFLOW.md` and `WORKING-TOGETHER.md` describe the
  server-test queue (`--queue`, `--watch`), the docs-only skip, `--full` and the pinned staging
  merge. The new
  `~/.triplan-server-tests/` folder is renamed by the copy rule. `AGENTS.md`, `TECHNICAL.md` and
  `ACTIVE_SESSION.md` needed no generic change.
- Checks: `npm run check` (29 tests; 185 links, 45 documents, 14 scripts, 12 modules),
  `npm run sync:check`, `npm run test:starter` and `npm run test:demo` pass. All modules:
  59 Jest suites (588 tests), 8 Python files, PHPUnit 74 tests. Core only: 24 suites
  (268 tests), 2 Python files, PHPUnit 46 tests.
- Demo: every module page loads with no new console error. Checked a contact record edit, the
  « Créer un contact » form, a task record, and 375, 768, 1024 and 1440 px in light and dark,
  French and `?locale=en`, with no overflow and no Triplan name.
- New open points for Triplan are in ROADMAP « Found while syncing phase 7 ».
- Pushed with the owner's OK: `main` at `6699c72`, with the six earlier kickoff and demo
  commits. On this Mac, Git needs `-c http.sslbackend=secure-transport` for fetch and push,
  because the clone's config names Windows' `schannel`.

# 2026-12-14 — Client coordinator defaults

- The [kickoff](../.agents/skills/erp-next-kickoff/SKILL.md) estimates issue complexity.
  The [coordinator](../kit/docs/ORCHESTRATION.md) selects models and reasoning, fills all
  available slots and keeps correcting and retesting without a round limit. Agents handle
  technical recovery. The owner resolves unanswered business rules. Access rules still apply.
- Archive clean child sessions after independent verification. Keep failed reports and
  pending host archives in the journal. The CLI only targets IDs from its own launch events.
- All 29 checks, both starter builds, skill validation and the pinned sync check at
  `1ab9f10` passed. Triplan `9c632fd` remains ahead. Tests used simulated workers and
  archive operations with real local Git commits. Linked and direct CLI paths agree.
- Test live launches, archival, GitHub and staging during the first approved client run.
  No real client, thread, deployment or Triplan change. No push or sync.

# 2026-12-13 — Client session orchestration

- Kickoff now offers a separate client coordinator session when the owner starts work,
  or creation only. The [session loop](../kit/docs/ORCHESTRATION.md) waits for parallel
  workers, tests their combined commits independently, assigns only reported defects
  and retests the full group.
- The local journal under the common Git directory supports resume and blocks new claims
  until testing and staging verification. The coordinator keeps all deployment permissions.
  Native child sessions are the default. The optional Codex CLI runner uses isolated checkouts.
- All 22 checks passed with simulated session and GitHub responses, real local commits,
  merges and a stand-in CLI process. Both starter configurations passed validation. The
  pinned check at `1ab9f10` passed. Triplan `9c632fd` is ahead. No sync, push or client changes.
- Verify the actual client session handoff, live agent reports, GitHub and staging on the first
  approved kickoff. No development sessions were launched against a real client.

# 2026-12-13 — Client interview and visual identity

- Installed the [interview](../.agents/skills/erp-next-interview/SKILL.md) locally for Codex
  and Claude Code, plus the Claude kickoff shortcut. Run `npm run kickoff:install` on another
  computer. Each client has a resumable private draft under `~/.erp-next/interviews/`.
- Kickoff retains the interview requirement IDs. The [brand handoff](BRANDING.md) applies
  selected web assets, CRM tokens, typography and a client visual identity guide before
  bundle stamping. Other requested surfaces use separate acceptance issues.
- All 15 tests in `npm run check`, both starter builds, skill validation and the pinned
  sync check at `1ab9f10` passed. Triplan `9c632fd` still differs. No sync or push.
- A temporary sample project passed Chrome checks for the CRM mark, font, colours and width
  in both themes, French and English at 375, 768, 1024 and 1440 px, plus desktop collapse
  and mobile navigation. No real client, public demo or live board was changed.

# 2026-12-13 — Client kickoff and parallel development

- The [kickoff](../.agents/skills/erp-next-kickoff/SKILL.md) now takes a cahier des charges,
  previews dependencies and parallel groups, then provisions the approved client issues and board.
  See the [French brief](CAHIER-DES-CHARGES.md) and [sample plan](issue-plan.example.json).
- New client projects use [one coordinator](../kit/docs/ORCHESTRATION.md). “Start work” launches
  isolated workers where supported. “What's next?” only reads the board.
  The coordinator verifies staging before releasing dependents. Existing permissions still apply.
- All 10 orchestration tests passed with simulated GitHub responses. Both starter builds passed
  the preview, plugin and skill checks. GitHub schema and dependency query checked read-only.
  Verify board writes and live multi-agent dispatch at the first approved client kickoff.
- The pinned sync check at `1ab9f10` passed. The normal check reports changes at Triplan `9c632fd`.
  No sync, push, client changes or phase 7 work in this session.

# 2026-12-13 — Hostinger demo

- Created a dedicated site at `hearty-cyan-weasel-34.hostingersite.com` on the existing Cloud Professional plan.
  The owner approved publication. Hostinger deployed the static archive from `33fe57b` successfully.
  [Public demo](https://hearty-cyan-weasel-34.hostingersite.com/) · [English](https://hearty-cyan-weasel-34.hostingersite.com/?locale=en).
- The owner chose public access with isolated sample data. No WordPress install or admin account is needed.
  The public build uses the ERP Next starter from `a41e772` with all 12 modules and the browser-side Python preview.
  See [the demo guide](../demo/README.md#public-demo-on-hostinger). Host account metadata stays in ignored `.hostinger/site.json`.
- `npm run check`, `npm run test:starter`, `npm run test:demo` and the pinned offline sync check at `1ab9f10` passed.
  The normal sync check reports upstream changes at Triplan `9c632fd`. No sync was made.
- Local Chrome checks covered contacts at 375, 768, 1024 and 1440 px, French and English, light and dark,
  plus the dashboard and other module pages. A contact created in one browser session survived navigation,
  stayed out of another session and disappeared on reset. Apache routing and the local release file were checked.
- Live verification covered the release (`0a8851b388bd9414`), dashboard, English mobile contacts, tab isolation,
  navigation and reset with no browser errors. The application files match the build. Hostinger serves its own
  robots.txt on this temporary domain. The HTML responses include noindex and nofollow.
- Publication only. No GitHub push or automatic updates were enabled.

# Planning and workspace refinement — 2026-12-08

- Owner approved the small shared workspace extension, its Triplan staging merge, and the ERP Next sync/push in the DEC’ART chat.
- Synced the exact tested Triplan PR #1135 head `394ab8a8bda9ee9d2558c9030ed25787a11effba`, now merged into develop (`f766a5c`) and deployed on Triplan staging. The snapshot is pinned, not a claim that Triplan develop stops changing.
- Shared hook `workspaceLayout(kind)` enables application-owned record sections to use the existing accordion/fullscreen controller. No copied core file is edited in a consuming project.
- This sync also carries the merged phase 6 Calendar and partial Contacts extraction. Calendar is now available in the catalog, with application-owned permission/navigation; Contacts remains planned until its generic list/record/endpoint arrives. The channel engine is recorded in the catalog.
- Reviewed derived TECHNICAL and ACTIVE_SESSION: their changes are Triplan marketing, field-team, calendar and contact implementation notes. The generic kit documents remain unchanged and are marked reconciled. Module metadata and starter coverage include Calendar.
- Validation: catalog/document check passes (139 links, 40 documents, 7 scripts, 12 modules); pinned offline sync check passes. Starter all-modules: 46 Jest suites / 534 tests, 54 PHP tests / 270 assertions; core-only: 18 suites / 262 tests, 33 PHP tests / 140 assertions. Bundle, Python and PHP boundary checks pass. All-modules preview home and Agenda open without browser errors or failed preview requests; the generic shell retains its neutral brand. DEC’ART separately exercises the shared section extension at 375/768/1024/1440 px, including drafts, fullscreen and light/dark themes. No new full generic-demo theme/language matrix was run; the previous phase 5 matrix below is historical. No production Triplan change was made.

# Active session handoff

Short note on where ERP Next stands, for the next session. Update it at the end of each working
session; history belongs in Git and ROADMAP.md, not here.

## 2026-12-08: phase 6 done (calendar and contacts)

This supersedes the « Contacts remains planned » line above.

- Synced Triplan `develop` at `1ab9f10` (owner's OK: « Yes, sync it »), which adds #1136, the
  contacts module's list, record and request. `kit/docs/ACTIVE_SESSION.md` reviewed: the new
  Triplan handoff is Triplan-only, so it is marked reconciled with no change.
- Contacts is « available » in `modules.json`; phase 6 is done in README and ROADMAP.
- The starter now wires both phase 6 modules (`kit/includes/App/`). Calendar had been marked
  available without any wiring.
  - Pages and menus: a « Relations » section with « Contacts » (`relations.contacts`), and
    « Agenda » in « Organisation » (`organisation.agenda`).
  - Services: `ContactChannels` and `CrmNextContacts` boot before `RecordPresence`;
    `CrmNextCalendar` boots after the dashboards.
  - Access: each module's AJAX action maps to its page permission; contact posts get that
    permission, history and presence (`records.types`).
  - Leases: every CRM role is admitted to record leases (`presence.roles`, on `init`).
  - Modules: phone country codes (France, Maroc) and the « Créer » menu (`creationTypes`:
    contact, task). The task part fixes a phase 5 gap: the task page hid its create button
    because the starter gave no `creationTypes`.
  - Route keys: `contact_id` is added (`renderer.query_keys`); the renderer's default list
    lacks it.
- The preview's `crm_next_application.py` mirrors the « Créer » menu and the country codes.
  `StarterTest` covers the services, permissions, AJAX map, record permission, records, presence
  and creation menu.
- Checks:
  - `npm run check` passes (139 links, 40 documents, 7 scripts, 12 modules).
  - `npm run test:starter`, every module (now with contacts): 47 Jest suites (541 tests),
    8 Python files, bundle check, PHP boundary, PHP lint (88 files), PHPUnit 68 tests
    (370 assertions).
  - Core only: 18 suites (262 tests), 2 Python files, both checks, PHP lint (48 files), PHPUnit
    35 tests.
- Demo: contacts list and record at 375, 768, 1024 and 1440 px, light and dark, French and
  `?locale=en`, with no overflow, no Triplan name and no console error. Also checked: editing
  identity, notes and phones; creation at 1440 (French, light) and 375 (English, dark); trash
  and restore; the task form from « Créer une tâche »; Agenda in English and dark.
- Found, recorded in ROADMAP « Risks and open points » for Triplan:
  - in the channel card, the first click on ✓ after typing is lost;
  - the missing `contact_id` route key;
  - no guidance on `presence.roles`;
  - the « exemple.ma » e-mail placeholder;
  - one page load where the preview refused script requests.
- Not tried in a real WordPress. Not pushed: the owner's OK covered the sync only.

## 2026-12-08: DEC’ART kickoff sync

- The DEC’ART kickoff requested the sync, with its commit and push already authorized in the owner’s chat. Synced the inspected Triplan `origin/develop` snapshot `9a4593f` (19 mirror files).
- Reviewed the only stale derived file, `kit/docs/ACTIVE_SESSION.md`: the source adds Triplan destination, email-delivery and field-operation handoffs. None belongs in a generic new-project handoff; the kit text stays unchanged and is marked reconciled.
- No module status or shared runtime file changes in this sync. DEC’ART’s separately generated candidate uses core, menus, comments, rich editor, media, users, personal pages and dashboards; Contacts and Calendar remain unavailable.
- DEC’ART’s existing project files require reconciliation under the kickoff guide. Its current repository and WordPress environments are not replaced by this ERP Next sync.
- Checks passed: `npm run check` (139 links, 40 documents, 7 scripts, 12 catalog modules), `sync-from-triplan.mjs --check --offline --ref 9a4593f`, and `git diff --check`. The check is pinned to the remote snapshot fetched for this kickoff; it does not claim that Triplan stops evolving afterward. No kit runtime change requires another starter regression run.

## 2026-12-08: phase 5 done

### Done

- Synced from Triplan `e13a528` (owner's OK): #1094 (shell and record lifecycle in the core),
  #1095 (dashboards backend) and #1096 (portable preview and tests).
- The plugin starter now has:
  - the project's shell `assets/crm-next/index.html`, composed by `kit/scripts/crm-next.mjs` from
    the core's `shell.html` and the chosen modules' lines (placed as in Triplan's own shell), with
    the project's `app.js` (entry) and `app.css` (neutral brand);
  - the dashboards module with an example dashboard (`includes/App/Modules.php`, menu item
    `organisation.dashboard`);
  - Triplan's portable preview with the project's `scripts/crm_next_application.py` (name, page
    titles, neutral example dashboard data);
  - Triplan's portable Python and PHPUnit tests; the kit's PHPUnit bootstrap now loads Triplan's
    generic `crm-next-bootstrap.php` first; suite `crm-next` added, also inside `field`;
  - the PHP boundary check's class baseline, written by `crm-next.mjs` for the classes of
    modules a project did not copy.
- `npm run test:starter` passes: every module, 45 Jest suites (522 tests), 6 Python files, core
  bundle check, PHP boundary, 47 PHPUnit tests; core alone, 18 suites (260 tests), 2 Python
  files, both checks, 33 PHPUnit tests.
- `npm start` assembles the starter into `.starter/demo/` and serves its preview; `demo/serve.py`
  and `demo/neutral.css` were removed. Checked at 375, 768, 1024 and 1440 px, light and dark,
  French and `?locale=en`: no overflow, no Triplan colour or name, no console errors; tasks and
  users open in workspace tabs.
- `kit/docs/TECHNICAL.md` and `kit/docs/ACTIVE_SESSION.md` reconciled. README, ROADMAP,
  `docs/BACKEND.md`, ADOPTING, the kickoff skill, AGENTS and `modules.json` updated.
- Not tried in a real WordPress: the owner installs and checks it in the projects.
- Phase 5 is published at ERP Next `fa9840b`; the subsequent DEC’ART kickoff sync is tracked above.

### Open points for Triplan (ROADMAP, "Risks and open points")

- Hard-coded teal and navy in the core: the dashboard chart palette (not fixable from a project)
  and three `styles.css` rules (covered by the kit's `app.css`).
- The portable list does not say which modules each PHPUnit test needs (`LocaleTest.php` needs
  tasks); `crm-next.mjs` infers it.
- Module shell lines could be declared in the core manifest instead of read from Triplan's
  `index.html`.
- Page headings and the preview's default menu groups are not translated in English.
- Module fixtures still mention Triplan's leads and trip editions.

### Environment

- PHP 8.3 and Composer are portable in `C:\Users\ikissane\tools\php` (not on the `PATH`); see
  AGENTS.md, "Environment".
- npm hangs with the user-level `.npmrc`; add `--userconfig=/dev/null`.
- Triplan `develop` has moved past `e13a528` (Triplan-only marketing and docs changes):
  `npm run sync:check` reports it, which is normal between syncs.

## Related projects

- ERP Next lives in `C:\Users\ikissane\my_workspace\erp-next`. The sync reads Triplan from
  `C:\Users\ikissane\Triplan_workspace\Triplan-CRM\Triplan-CRM` (`localCandidates` in
  `sync/triplan.json`); Triplan stays read-only from ERP Next sessions.
- DEC’ART kickoff was prepared on 2026-12-04 in `C:\Users\ikissane\Documents\ChatGPT\DEC’ART`
  (modules: core, comments, rich-editor, media, users, personal, dashboards, contacts, calendar),
  waiting for the owner's setup approval. Since phase 6 (2026-12-08) the starter also carries
  contacts and calendar.
- Aventura (`my_workspace\Aventura`, `milnoir/aventura-erp`) copied the interim front end from
  ERP Next `ef38967`. Moving it to the plugin starter follows [ADOPTING.md](../ADOPTING.md), in
  an Aventura session with the owner.
