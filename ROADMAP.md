# ERP Next roadmap

ERP Next becomes the starting point for every new ERP project. Each project gets two things:

- Triplan's way of working: agent rules, skills, Git and deployment workflow, issue management,
  and how the owner and Claude work together.
- The exact components and behaviors of Triplan CRM v2 ("CRM Next"), including its reusable
  modules.

Triplan CRM stays the main project. When its stack or workflow improves, ERP Next picks up the
change.

## Decisions (owner, 2026-12-04)

| Topic | Decision |
|---|---|
| Stack of new projects | **Same as Triplan**: WordPress plugin, PHP, ACF where needed, Hostinger, deployment and tests over SSH. ERP Next carries the real PHP services, not only the front end. |
| Component parity | **Split a shared core out of Triplan first, then copy it byte for byte.** No re-implementation: the first, rewritten front end behaved differently in another project. |
| Languages | **French and English.** A translation layer is added to CRM Next in Triplan, so both projects get it. |
| Sync | **At each new-project kickoff and on demand** ("sync ERP Next"). Triplan's own rules are unchanged. |
| New projects | Start with the owner's project context and technical specifications. The kickoff asks which ERP Next modules to use, then sets up the repository, documents, issues and board. |

## Current state

- Phase 1 delivered on 2026-12-04:
  - the kit;
  - the sync (first run from Triplan `develop` at `cbc1b18`);
  - `apply-kit`;
  - the kickoff skill and its personal installer;
  - the module catalog.
  A resumable client interview prepares the brief and records the charte graphique.
  Kickoff applies approved visual assets to the client workspace and supplies a guide for agents.
  The kickoff previews dependencies and provisions issues for parallel sessions.
  The coordinator uses available worker slots, chooses models and reasoning by complexity,
  collects reports, tests independently and archives clean sessions. It repeats corrections
  and testing before verified staging. Tests simulate GitHub and session responses.
  Verify live board setup and agent launches in the first approved client kickoff.
- Phases 2, 3 and 4 are done in Triplan (#1017), each in small PRs to `develop`:
  - phase 2, the shared front-end core: golden reference (#1022), hooks and transport (#1026),
    host registry (#1028), then the core manifest and isolation check;
  - phase 3, French and English (#1047);
  - phase 4, the PHP core services (#1048).
- Phase 5 is done (2026-12-08). The kit carries a WordPress plugin starter:
  - the main file, `includes/autoloader.php` and the project's registrations in `includes/App/`
    (brand, languages, roles, access map, menu sections, the modules' hooks, the `/CRM/` route);
  - `kit/scripts/crm-next.mjs`, which copies the core and the chosen modules (front end and PHP)
    byte for byte from the mirror, with the Jest suites for those files, and writes the project's
    `crm-next.lock.json` (it also stamped the bundle version until phase 7);
  - a PHPUnit test of the starter with WordPress stubs, Composer and npm files with their
    lockfiles, an `.htaccess` allow-list and the deployment list;
  - after the sync of Triplan `e13a528` (#1094, #1095, #1096): the project's shell composed from
    the core's `shell.html`, its entry `app.js` and brand `app.css`, the dashboards module with an
    example dashboard, the portable preview with the project's application module, and Triplan's
    portable Python and PHPUnit tests;
  - `npm run test:starter`, which builds two test projects and checks them: with every module,
    45 Jest suites (522 tests), 6 Python test files, the core bundle and PHP boundary checks and
    47 PHPUnit tests pass; with the core alone, 18 suites (260 tests), 2 Python files, both checks
    and 33 PHPUnit tests pass.
  The interim front end (`index.html`, `src/`, `modules/` and their documents) was removed; it is
  still in Git history up to `4704bbc`, and Aventura copied it from `ef38967`. The starter has not
  been installed in a real WordPress from ERP Next: each project checks it on its own staging site.
- Phase 7 is done (2026-12-15): Triplan finished separating the CRM Next core from its own code
  (#1187) and computes the bundle version on the server (#1271); synced at Triplan `87f2f8e`
  ([Phase 7](#phase-7-core-separation)).
- Comment mentions in the bell (#1453): Triplan ported its production fix #1411 to CRM Next
  (PRs #1441, #1445 and #1448), synced at `d9d2824`. A team member tagged with « @ » in a comment
  gets a bell notification whose link opens the record on that comment (`comment_id`). The bell is
  now « Notifications » (« Tâches et mentions »). The tasks module delivers mentions for the
  comment threads listed in the hook `tasks.mention_threads`, and task comments notify their own
  tagged participants.
  - **Thread registrations:** ERP Next registers no thread for now. Task comments are the only
    comment thread in the generic modules: `TaskComments` is the only `ObjectComments` adapter.
    Triplan registers its lead, contact, edition and provider threads in its own
    `CrmNextApp\Comments`, which is not copied.
  - **What a project must add:** a project that adds a comment thread registers it in its
    `includes/App/`. The thread needs a `tasks.mention_threads` entry whose `readable` is the
    adapter's `readableBy`. Its `type` also needs a path in `tasks.record_paths`; without that path
    the bell leaves the notification out.
  - **Starter change:** the starter lists `comment_id` in its route keys.
- Application notices in the bell (#1470): Triplan PR #1461, synced at `1ff6d15`, added the hook
  `tasks.notice_links`. It lets an application show its own notifications that have no task:
  - **How it works:** each entry maps an event type to a callable that receives the event's
    payload and returns the notification's link. The callable runs as the reader and rechecks
    access itself; an empty link or an exception hides the row. Comment mentions stay built in.
    Triplan registers its three HR availability notices in its own `CrmNextApp\Hr`, which is not
    copied.
  - **Starter:** it registers no type and needs no change. Its bell shows task notifications and
    comment mentions, as before.
  - **What a project must add:** a project with its own notices writes them to the tasks module's
    tables with task id 0, as `CommentMentions` does, and registers their event types in its
    `includes/App/`.
- Plain sign-out link (#1510): Triplan PR #1513, synced at `2820a5f`, added
  `CrmNext::logoutUrl()`. The page's configuration and the menus' logout action both use it.
  WordPress's `wp_logout_url()` escapes `&` as `&amp;` for HTML, but the page reads the link from
  JSON. The nonce then arrived under the wrong name, and « Se déconnecter » stopped on WordPress's
  confirmation page. The core now turns `&amp;` back into `&`, whatever the hook
  `navigation.logout_url` returns.
  - **Starter:** `Navigation` still provides `wp_logout_url(home_url('/CRM/login'))` unchanged.
    Its own unescaped test stub is gone: the tests now use the generic bootstrap's stub, which
    escapes like WordPress. A starter test checks that the link comes out plain, carries the
    nonce and returns to `/CRM/login`.
- Lost click in the record view (#1516): Triplan PR #1518, synced at `5b0012c`, fixed the core's
  `workspace-host.js`. Pressing a button blurs the focused field. A re-render held while that field
  had focus used to show at that moment, take the pressed button off the page and lose the click.
  A primary press now counts as interacting until its click, so the held re-render shows after
  it.
  - **Releases:** a press with no click ends at `pointercancel`, `contextmenu`, the window's
    `blur`, 1 s after `pointerup` or 10 s after the press.
  - **Modules:** they need no `mousedown` guard of their own. The kit and the starter have none,
    and need no change.
  - **Test:** a new portable Jest test in `crm-next-generic-app.test.js` covers it. That suite
    runs in a project that copies the tasks, users, personal-pages, dashboards, calendar,
    contacts and menus modules.
- Menu state per account (#1535): Triplan PRs #1536 and #1555, synced at `e0719a2`. The account
  now keeps the sidebar minimized and its submenus open, from page to page and in a new tab. The
  state is saved under the core's reserved section kind `navigation`, in the same user meta and
  AJAX action as the folded record sections; there is no migration. Before, only the minimized
  state was kept, for the browser session only.
  - **Submenu ids:** a submenu is remembered by its `id` (letters, digits, `_`, `-`, unique in
    the menu); one without an id opens but is not remembered. The starter's default menus have
    ids from the menus module (`relations`, `organisation`, `settings`). Since #1555 the
    preview's neutral menu, which the demo uses, has ids too: `dashboards`, `relations`,
    `organisation`, `settings`.
  - **Shell:** `shell.html` loads `workspace-preferences.js` before `shell.js` and minimizes the
    sidebar before the first paint. The menu stays hidden only while `#app` has
    `data-nav-pending`, which `workspace-host.js` removes once the menu is drawn (#1555), so a
    page that fails to open leaves the menu usable. The starter has no shell of its own:
    `crm-next.mjs` composes its `index.html` from `shell.html`.
  - **Adopters:** `ADOPTING.md` asks for submenu ids and reserves the kind `navigation`.
  - **Uploads (same range):** `server-test.sh` and now `deploy.sh` send a commit as a Git push to
    the host's repository (`server_push` in `scripts/lib/server-env.sh`); `deploy.sh` sends the
    files themselves when that repository cannot take it. `server-env.sh` now gets the « deploy »
    copy rules, which name that repository after the project.
- Brand mark on the sign-in card (#1565): Triplan PR #1567, synced at `fec9f1e`. `renderer.brand`
  gains `stylesheet`, the bundle file that draws `.brand-symbol`. With one, the sign-in card
  (login, two-step verification, password pages) loads it and shows the mark. Without one it
  keeps the name's first letter.
  - **Kit:** `includes/App/Shell.php` gives `MARK_STYLESHEET`, empty by default. A kickoff with
    an approved logo sets it to `app.css` (`scripts/brand.mjs`), so the card shows the logo in
    the project's colours. Without a logo the card keeps the letter: the starter's plain grey
    square looks worse there. `HAS_LOGO` replaced it with #1583 (below).
  - **Tests:** `test:starter` now kicks the core-only project off with a test logo
    (`tests/starter/brand.json`). Its `StarterTest` renders the card and checks the mark or the
    letter against what `app.css` draws. The interview tests check what `brand.mjs` writes.
  - **Existing projects:** they keep the letter until they set the key themselves
    (`docs/BRANDING.md`, `ADOPTING.md`).
- Tab icon (#1571): Triplan PR #1572, synced at `e1449a1`. `renderer.brand` gains `icon`, a
  bundle file. `CrmNext::iconLink()` writes it in place of the page's empty icon and on the
  sign-in card; without one the icon stays empty.
  - **Kit:** `includes/App/Shell.php` gives `TAB_ICON`, empty by default. At kickoff
    `scripts/brand.mjs` sets it to the approved `icon`, a square PNG of at least 32 px. Without
    one it uses a PNG, JPEG or WebP `logo`. An SVG logo is never served as a file, so it gives
    no icon. `docs/BRANDING.md` says what a good icon is.
  - **Tests:** the core-only test identity adds `tests/starter/icon.png`. The kit's
    `StarterTest` runs the project's own `index.html` through the core and checks the icon link
    or the empty icon. The interview tests cover an approved icon, a raster logo alone, an SVG
    logo alone and no identity, and refuse icons that are not square PNGs.
  - **Existing projects:** they keep an empty icon until they add the file and the key
    (`docs/BRANDING.md`, `ADOPTING.md`).
- Sign-in colours and the preview's tab icon (#1583, #1584): Triplan PR #1585, synced at
  `0a0d3f5`. `renderer.brand` gains `letterMark`: with it, `stylesheet` only gives the colours
  and the sign-in card keeps the letter. The two-step page's provider button uses `--on-accent`.
  The preview shows `APPLICATION['brand']['icon']`.
  - **Kit:** `includes/App/Shell.php` gives `'stylesheet' => 'app.css'` to every project and
    `HAS_LOGO` (false by default, set by a kickoff with a logo) in place of
    `MARK_STYLESHEET`. The card has the project's colours, the starter's neutral ones by
    default, and its logo or the name's letter. `scripts/crm_next_application.py` reads
    `TAB_ICON` from `Shell.php`, so the preview shows the same icon.
  - **Tests:** the kit's `StarterTest` checks `app.css` on the card and the logo or the letter
    (`core-only`: logo; `all-modules`: the plain starter). The interview tests check
    `HAS_LOGO` for a logo, colours alone and no identity. A new kit Python test starts the
    project's preview and checks the icon against `TAB_ICON` (`core-only`: icon;
    `all-modules`: empty).
  - **Existing projects:** they change `Shell.php` and `crm_next_application.py` themselves
    (`docs/BRANDING.md`).
- Focus colour and the two-step button on phones (#1589, #1590): Triplan PR #1593, synced at
  `64d5308`. The `--focus` token (`#147782` in `styles.css`) outlines the focused button or
  field in the core, module and vendor sheets; a core test refuses fixed outline colours. Below
  600 px the security provider's button and fields on the two-step page are 44 px tall.
  - **Kit:** `app.css` sets `--focus` for the neutral palette, `#2b2f34` light and `#dfe2e5`
    dark (12:1 or more against surface and canvas). `scripts/brand.mjs` takes an approved
    `focus` per theme, refused under 3:1 against that theme's surface and canvas. Without one
    it uses the accent when it reaches 3:1, else keeps the neutral outline, and records which.
    Triplan PR #1609, synced at `261999e`, makes the dark theme use the token too. Some
    controls still outline with `--accent-ink` or `--accent`, in the light theme and a few in
    dark mode (open points).
  - **Tests:** the interview tests cover an approved focus, the accent as focus, an accent
    too light, no identity, the starter's own outline in both themes, and refuse a focus
    under 3:1 or a surface the neutral outline does not reach 3:1 on.
  - **Existing projects:** they add one `--focus` line to each theme block of their `app.css`
    (`docs/BRANDING.md`).
- Generic task wording (#1618): Triplan PR #1619, synced at `baa1eb1`. The tasks module asks
  the application what the items of its automated tasks are called (JS hook `taskItems`).
  Without it, as in ERP Next, the list has no « Éditions » column and the texts say
  « éléments ». The « Demandes de capacité » button needs `capacity_creators` in
  `tasks.config`, and the type editor and the types filter offer only the automations of
  `tasks.workflows`. The preview's task fixtures default to `WORKFLOWS = []`: no capacity
  type, tasks or setting.
  - **Kit:** no change. Its application module sets neither `taskItems` nor `WORKFLOWS`.
  - **Existing projects:** the shared table saves a column order by position, so a user's
    own order of the tasks list can move once the column is gone (`docs/ACTIVE_SESSION.md`).
- « Réessayer » is a registered action (#1625): Triplan PR #1627, synced at `92a180d`. The
  workspace handles every `[data-action]` click and says « Action en cours de raccordement »
  for a name nobody registered. The modules' « Réessayer » buttons now register with
  `CrmNextWorkspace.extend({actions})` when their page mounts, so a retry no longer shows that
  message, and « Effacer la recherche » stops its click. The portable suite
  `crm-next-action-wiring.test.js` reads every script of a project's `assets/crm-next/`,
  the project's own included (« Workspace part » in `crm-next-core.md`).
  - **Kit:** a comment in `app.js`, under the page example, says how a page registers its own
    buttons. No other change: no ERP Next file listens for a retry by hand.
  - **Existing projects:** the new suite reads their own scripts too. It fails a listener that
    reads an action by hand on `document`, or elsewhere without stopping the click, and a
    « Réessayer » with no handler. Such a page registers the action instead.
- Groups of open tabs (#1677): Triplan PR #1679, synced at `5f78ff5`, and PR #1682, synced at
  `506b8f7`. Open records can be grouped under a name and one of six colours, folded, and are
  saved to the account (`tab-groups.js`, `CrmNextTabGroups`; « Groups of open tabs » in
  `crm-next-core.md`). A record opened from a grouped one joins its group. PR #1682 names task
  types after a reload and disables « Agrandir la fiche » while no record is on screen.
  - **Kit:** a comment in `app.js`, under the record kinds example, says how the project's PHP
    gives the names of its own kinds (hook `tabs.names`). The starter registers no kind of its
    own; the tasks, users and contacts modules give theirs.
  - **Existing projects:** they add `tabs.names` for their own kinds, or a saved tab shows its
    kind and number after a reload. `CrmNextWorkspace.opened()` now lists loaded records only,
    and the preference kind `tabs` is reserved.
- Records that open together (#1687): Triplan PR #1689, synced at `8abec0d`. A record kind may
  give `companions(record)`: its records then open in one named group of tabs, not loaded before
  their first click and not saved until a person changes the group (« Opened together » in
  `crm-next-core.md`). Closing the record on screen now goes on with its group for every group:
  the last loaded tab, else the closest one, which then loads.
  - **Kit:** no change. No module gives `companions`, and the kit's `app.js` points to the kind
    spec in `crm-next-core.md`.
  - **Existing projects:** nothing to do. A project's own test that expects the list after closing
    the last loaded record of a group follows the new rule.
- Open points of this roadmap that Triplan settled together, synced at `75dbd7c`:
  - **Route keys (#1454, #1299, PR #1699).** The core adds a project's `renderer.query_keys` to
    its own, and `contact_id` is a core key. A portable test covers comment mentions.
  - **Shell lines (#1304, PR #1700).** `core-manifest.json` lists the files each module's shell
    loads and the line they follow. `crm-next.mjs` composes a project's shell from it, without
    Triplan's `index.html`.
  - **Theme colours (#1301, PR #1703).** Chart, account initials, switch, tab outline and status
    label colours are `--crm-…` variables (« Theme colours » in `crm-next-core.md`).
  - **Users and roles pages (#1388, PR #1701).** Title and address follow the tab shown; a closed
    user or role leaves the address.
  - **Preview (#1302, #1303, PR #1702).** Neutral samples, page titles and menu in English.
  - **Tasks page (#1694, PR #1695).** No « Aucune tâche » before the tasks arrive or after a
    failed load.
  - **Kit:** `Shell.php` gives no route key of its own and `StarterTest` no longer compares the
    two lists. `app.css` sets four variables in place of three rules; the current tab's outline,
    teal until now, takes the neutral control border like the dragged one. The preview module
    uses the core's sample dashboard and its translation of labels. The public demo packs
    `crm-next-preview-pages.json` and has English page titles.
  - **Existing projects:** their earlier files keep working. They can make the same changes in
    `Shell.php`, `StarterTest.php`, `app.css` and `scripts/crm_next_application.py`, and take the
    new `scripts/crm-next.mjs`. A project dictionary renames « nom@exemple.ma » to
    « nom@exemple.com » and « Couleur scout » to « Couleur du repérage ».
- One row above every table (#1714) and closed records (#1713): Triplan PRs #1716 and #1715,
  synced at `c61c78f`.
  - **One row.** The controls above a table, the tabs and a full-width page's own toolbar have one
    height, so the table starts level with the record. What does not fit goes behind « … »
    (« Autres outils »); then the quick filters scroll sideways. `strip.py` measures this in a
    browser.
  - **Closed records.** The record the address names leaves it when it closes, so a reload no
    longer opens it again. It works for every kind whose page declares `opens(query)`.
  - **Kit:** comments under the page example of `app.js` (`opens`, `closed`, `.page-toolbar`) and
    the `strip.py` command in `docs/TECHNICAL.md`. The kit's `app.css` never touched these rows.
  - **Existing projects:** a page that opens a linked record declares `opens`. Their stylesheets
    drop any height, padding, gap or wrapping set on `.collection-toolbar`, `.page-toolbar`,
    `…-list-header` or `…-collection-tools`: the Jest suite refuses it, by these names only. A
    full-width page adds `page-toolbar` to its toolbar; `strip.py` skips a toolbar without it.
- One heading for every record (#1727): Triplan PR #1729, synced at `d77fc1b`.
  - **Heading.** `CrmNextRecords.head()` draws the avatar, the name with its type and state badges,
    one line of facts, the number to copy, « Autres actions », the buttons and the figures.
    `paintHead()` redraws it after a change. Contacts, tasks, task types, users and roles use it.
  - **Moved to « Autres actions »:** archiving a user, deleting a role, refreshing a task or a task
    type. `headerMenu` can be a function of the record: a system role has no menu.
  - **Contacts** in the trash show a « Corbeille » badge. The agenda's toolbar is now
    `.page-toolbar`, so « Nouvel événement » has the height of its neighbours.
  - **Kit:** the record kind example of `app.js` shows the heading. The starter had no heading of
    its own, and its preview has no `contact_projection` to change.
  - **Existing projects:** a record that writes its own `identity-top` moves to
    `CrmNextRecords.head()`. The core no longer has the classes `task-glyph`, `task-kicker`,
    `task-summary` and `task-type-glyph`, nor the styles of `.user-identity`. In a kind's
    `mount()`, a module's `onChange` calls `W.sync()` then `W.idle()` (PR #1731, synced at
    `7cea077`), or the heading waits for a click after a save.
- A number and its copy button in a table (#1732): Triplan PR #1734, synced at `ebd951c`.
  - `styles.css` styles `.cell-copy-value` once, so the button stays beside the number in the tasks
    list as in users, and the rows of both lists have the same height.
  - The same sync brings `.quick-label` (#992): in a tight row above a table, a quick button that
    marks its words with it becomes a square icon. No page of the starter uses it yet.
  - **Kit:** no change. None of its stylesheets had a rule for these cells.
  - **Existing projects:** a page that has its own `.cell-copy-value` rule can drop it.
- « Se déconnecter » in red in the account menu (#1735): Triplan PR #1736, synced at `92ad3cf`.
  - Its text and icon use `--danger`; its background on hover or keyboard focus `--danger-surface`.
  - **Kit:** no change. The kit keeps the core's two reds. On its neutral surfaces the contrast is
    7.18 in light and 9.1 in dark, and 6.14 and 7.06 on hover or focus.
  - **Existing projects:** nothing to do, unless their stylesheet sets `--danger`,
    `--danger-surface` or `--surface`: then they check that the line stays readable (4.5).
- One « Actions » column for tables (#1743): Triplan PRs #1744 and #1745, synced at `fd6cd8d` and
  `083a851`.
  - `styles.css` gives a table's row actions one look, that of the buttons in the bar above it, and
    one width for the header and the cells. How to use it:
    [DESIGN-CRM.md](upstream/triplan/docs/DESIGN-CRM.md), « Row actions in tables ».
  - The column has `className:'table-actions-cell table-actions-N'`, where N is the most buttons a
    row can show (1 to 3), and no `width`. Its cells hold a `<div class="table-actions">`. The
    action that deletes, archives or cancels comes last, with `.is-danger`. An action the person
    may never do is not counted in N.
  - The column follows the table's zoom (PR #1745): its title grows, its buttons do not. Before, at
    150 % the title was cut and three buttons left their cell.
  - `crm-next-collection-table.test.js`, which projects run, refuses a `fixedRight:true` column
    without these classes.
  - **Kit:** no change. No list of the starter has row actions, so nothing there shows the column.
  - **Existing projects:** a page of theirs with a `fixedRight:true` column takes these classes, or
    the test fails. It reads line by line: `className` goes on the same line as `fixedRight:true`.
    N may be computed: `className:'table-actions-cell table-actions-'+N`.
- One header line for a dashboard box (#1759): Triplan PRs #1762 and #1771, synced at `e9ce553` and
  `e6a93cd`. The rule is U81 in `RULES.md`, which every new project receives.
  - A header holds the title, the filters, then the box's own tools (link, chart type). Filters
    show there when everything fits on the line; otherwise the filter button opens them in a popup.
    There is no fixed width for this choice and no second row.
  - `headerWidth()` in `dashboards.js` measures a hidden copy of the header
    (`header.is-measured`), with the drag handle: « Configurer » does not move the filters.
  - In a header, each select has a fixed width (120 px) and cuts a long value with « … ».
  - **Kit:** no change. The example dashboard's « Créés et terminés » shows its dates beside the
    title from a box width of 534 px, « Activité » from 394 px.
  - **Existing projects:** nothing to change in the pages. The filters now come before the tools in
    the HTML. In jsdom `offsetWidth` is 0, so a test that expects filters in the header gives the
    measured copy a width, as `beforeEach` does in `crm-next-dashboards-live.test.js`.
- « Disposition automatique » for dashboards (#1772): Triplan PRs #1774 and #1776, synced at
  `6cb409a` and `e7b8472`.
  - The button is in the « Configurer » bar. It sizes every box for the current screen and its
    content, in the same order and without gaps: boxes of one height side by side, or one tall box
    beside a stack of shorter ones. On a phone every box has the full width: only heights change.
  - The result is a draft of the selected device: « Enregistrer » keeps it, « Annuler » restores the
    saved layout. It is not computed again later for another screen or new data.
  - The button waits until every box has its data. A box that failed to load keeps its size.
  - On a screen narrower than 400 px the « Configurer » bar takes two lines (PR #1776): the device
    switch and the two layout buttons, then « Annuler » and « Enregistrer » at equal width.
  - `arrange()` in `vendor/dashboard-layout.js` chooses the sizes; `comfort()` in `dashboards.js`
    says which widths suit each kind of box. A box drawn by the project (`dashboardRenderers`)
    counts as fine from 320 px, with no widest size.
  - **Kit:** no change. **Existing projects:** nothing to change; their dashboards get the button.
- The dashboards' figures in tiles, with a count-up (#1780): Triplan PRs #1783, #1789 and #1795,
  synced at `4842fc5`, `915733b` and `9e73b26`. The rule is U82 in `RULES.md`, which every new
  project receives.
  - A column is one big number, then its lines, then the bar of a share. A group is a tile, or a
    double one with two columns. Tiles side by side have one height: up to four columns, by the
    block's width. A flat list gives each figure its own big number.
  - Two optional hints on a metric: `lead` starts a column, `share` marks a part of a whole (a bar,
    with the metric's `detail` under it). Without them a group's first metric leads and nothing has
    a bar.
  - Only the display is rounded: an amount from 100 leaves out its cents, and the exact one is its
    title and what a screen reader says. A missing value is a dash. An amount of more than ten
    characters with its unit is written smaller in a narrow column (PR #1789).
  - A loading box keeps the height it had (PR #1789). The first time, the optional
    `skeleton: {tiles: [columns of each tile], note: bool}` of its definition gives it the shape of
    its tiles, so the boxes below do not move. The preview passes it to the page too (PR #1795).
  - The figures count for 0.7 s when a box appears or when a filter changes them, never on an
    automatic refresh, with the keyboard or with reduced motion.
  - **Kit:** the example's « Taux de clôture » has the `share` hint
    (`kit/scripts/crm_next_application.py`), and `includes/App/Modules.php` explains both hints.
    « Activité » is 9 rows high, so the chart below no longer moves the first time the page loads.
  - **Existing projects:** their figures get the new look without a change; add `share` to the rates
    and `lead` where a group has two columns, and `skeleton` to a box of tiles, with enough default
    rows for them. A project's own block (`dashboardRenderers`) that
    counted with `data-final-value` alone, or used the styles of `.dashboard-metrics` inside
    `.dashboard-performance`, must follow `figure()` in `dashboards.js`. A browser test must wait
    for the end of the count, or ask for reduced motion: a hidden tab shows 0 until it is seen.
- Erasing a person's data from the change history (#1903): Triplan PRs #1905 and #1912,
  synced at `8ca6282` and `709f028`.
  - This is the one exception to « history is never deleted ». `HistoryErasure` deletes the versions
    of a record, masks them except named values, or replaces an author's name;
    `HistoryRecorder::unrecorded()` runs that work without recording it.
  - It is server code, without a screen or an access check. The core, the generic modules and the
    starter never call it. Triplan's deletion of a customer account does (#1751, PR #1957), behind a
    switch that is off. Names in tasks, comments and groups of tabs are not covered.
  - A masked value is never restored: `RestorePolicy` refuses it before it asks the project's own
    `history.restore_policy` (PR #1912). `HistoryRestoreTest`, which projects run, checks it.
  - **Kit:** `docs/TECHNICAL.md` has a section « Records and personal data », with this rule and
    that of private record types (Triplan #1862; the generic modules already follow it).
  - **Existing projects:** nothing to change.
- The tests' `current_time('mysql')` (Triplan PR #2037, synced at `a821cb8`): the stand-in of
  `tests/phpunit/crm-next-bootstrap.php` returns « Y-m-d H:i:s », as WordPress does. It returned a
  bare number, which `strtotime()` reads as a date on some days only.
  - **Existing projects:** a test that expected the number must expect a date. A project whose own
    `tests/phpunit/bootstrap.php` declares `_n()`, `wp_cache_get()` or
    `wp_using_ext_object_cache()` puts it behind `function_exists()`: the shared file now has them.
- Sign-in from an application's own form (#1634): Triplan PR #1644, synced at `5f78ff5`.
  `CrmLoginFlow::checkPassword()` and `checkCode()` give the sign-in page's decisions without
  a page or a cookie. The users module shows a person's connected phones when the application
  provides the hook `users.devices`; the starter does not, so the line stays hidden.
- `npm start` now assembles the starter like a kickoff (`.starter/demo/`) and serves it with its
  own preview: the demo shows exactly what a new project gets. The earlier demo server
  (`demo/serve.py`, which restyled Triplan's preview on the way out) was removed; it is in Git
  history up to `9c7ca23`.

## Phases

| # | Phase | Repository | Depends on | Status |
|---|---|---|---|---|
| 1 | Project kit, Triplan sync, kickoff skill, module catalog | erp-next | — | Done 2026-12-04 |
| 2 | Split CRM Next's shared core (front end) | triplan-crm `develop` | — | Done (#1022, #1026, #1028) |
| 3 | French/English translation layer for the core and generic modules | triplan-crm `develop` | 2 | Done (#1047) |
| 4 | Split the PHP services behind the core and generic modules | triplan-crm `develop` | 2 (boundary) | Done (#1048) |
| 5 | Assemble the ERP Next plugin starter from the synced core | erp-next | 2, 3, 4 | Done 2026-12-08 |
| 6 | New generic modules: calendar and contacts | triplan-crm, then erp-next | 2 | Done 2026-12-08 |
| 7 | Separate the core from Triplan's code: neutral names, one transport, record types, styles; server-computed bundle version | triplan-crm `develop`, then erp-next | 2, 5, 6 | Done 2026-12-15 (#1187, #1271) |

All Triplan-side work is v2 work: it stays on `develop` (staging) like the rest of CRM Next and
follows Triplan's rules (issues, PRs, server tests, staging verification).

### Phase 1: project kit, sync and kickoff (erp-next)

- `kit/`: the generic project files copied into each new project at kickoff:
  - agent rules (`AGENTS.md`, `CLAUDE.md`) and the project skills;
  - context, workflow, project management, skills, new-machine and session-handoff documents;
  - issue forms;
  - SSH deployment and test scripts;
  - credentials template and `.gitignore`.
  Placeholders such as `{{PROJECT_NAME}}` are filled at kickoff.
- `upstream/triplan/`: a verbatim mirror of the Triplan files the kit derives from, refreshed by
  the sync. Its Git history in this repository shows exactly what changed in Triplan.
- `sync/triplan.json` and `scripts/sync-from-triplan.mjs`:
  - read Triplan's `origin/develop`;
  - refresh the mirror;
  - regenerate kit files that are pure copies with placeholder replacements;
  - list hand-adapted kit files whose Triplan source changed since they were last reconciled;
  - record the Triplan commit in `sync/triplan.lock.json`.
- `modules.json`: the catalog of ERP Next modules, with status, dependencies and parity state.
- The `erp-next-kickoff` skill:
  1. collects the project context and technical specifications
  2. reads this README and the catalog
  3. runs the sync check
  4. asks which modules to use
  5. maps the cahier des charges to a validated plan and previews parallel work for approval
  6. creates the repository from the kit and writes the approved plan and context
  7. provisions milestones, board cards, issues and dependency links
  8. hands off to the [client coordinator](kit/docs/ORCHESTRATION.md) for parallel development.

  It is installed as a personal skill so it works from an empty folder.

### Phase 2: CRM Next shared core (triplan-crm)

Behavior-preserving refactors, verified by the existing tests and on staging:

1. **Golden reference first.** Run `scripts/preview-crm-next.py` on the unmodified bundle and
   record DOM snapshots and screenshots per page. They are the parity oracle for every later
   step and for ERP Next.
2. **Split `app.js`** into a generic host (registry for record kinds and pages: notify, modal,
   `openRecord`, `guardedAction`, `mountModules`, navigation) and Triplan registrations (leads,
   payments, seats, WhatsApp, editions).
3. **Move transport out of `live-data.js`** (`read()`, `presence()`, the `admin-ajax` envelope)
   into a generic transport file; `evaluation-data.js` and others stop borrowing
   `TriplanNextData.presence`.
4. **Remove calls from core files to Triplan files:**
   - inject colour tones instead of calling `PrototypeLeadDetails`;
   - add hooks for loyalty (`records.js`), destination photos (`media-crop.js`), and the edition
     palette and holidays (`personal-pages.js`).
5. **Split `styles.css`** into a core stylesheet and a Triplan stylesheet.
6. **Take brand and environment from configuration.**
7. **Add a core manifest and an isolation check** (like `build-crm-next.py --check`) so a core file
   can never reference a Triplan-specific global again.

### Phase 3: translation layer (triplan-crm)

- Add `t()` with French as the source language and English translations, starting with the core.
- Set the locale per user.
- Format money and dates through the locale and a configurable currency (today `fr-MA` and MAD
  are hard-coded).
- Make holidays a configurable dataset.
- Triplan-specific modules may stay French-only.

### Phase 4: PHP core services (triplan-crm)

Split the services behind the core and generic modules so they can be copied verbatim:

- record presence, leases and revisions;
- object history and restore;
- table and workspace preferences;
- tasks (`triplan_assignments`) and the task center;
- comments, rich-editor members and images;
- media library;
- users, roles, access and menus;
- personal pages;
- the CRM Next page renderer and its sign-in pages.

The core should not depend on Triplan entities. Record the protocol (`admin-ajax` action,
operation, nonce, `{success, data}` envelope, uncertain-outcome rule) as a contract document.

### Phase 5: ERP Next plugin starter (erp-next)

- A WordPress plugin skeleton: bootstrap, access, CRM Next renderer.
- The synced core (JS, CSS and PHP) and the generic modules chosen at kickoff.
- The preview server and fixtures for the generic modules.
- The portable Jest, Python and PHPUnit tests.
- Remove the interim front end; rewrite README, ADOPTING and the backend documents.
- Synced files are never edited in ERP Next or in projects: changes go to Triplan first.

Done on 2026-12-08, in two parts:

- the skeleton, the copy of the core and modules, the Jest suites that already ran outside
  Triplan, a PHPUnit test of the starter, the removal of the interim front end and the rewritten
  documents ([README](README.md), [ADOPTING.md](ADOPTING.md), [docs/BACKEND.md](docs/BACKEND.md));
- after Triplan #1094 (shell and record lifecycle in the core, PR #1106), #1095 (dashboards
  backend, PR #1098) and #1096 (portable preview and tests, PR #1102), synced at `e13a528`: the
  project's shell, `app.js` and `app.css`, the dashboards module with an example dashboard, the
  preview with the project's application module, the portable Python and PHPUnit tests, `npm
  start` on the assembled starter, and the UI checks (375, 768, 1024 and 1440 px, light and dark,
  French and English).

What phase 5 left to Triplan is in [Risks and open points](#risks-and-open-points).

### Phase 6: new generic modules

Done on 2026-12-08. Triplan built two generic modules in its core, on `develop` and staging
(#1116: PRs #1125 and #1129; #1117: PRs #1130 and #1136), synced into ERP Next at `1ab9f10`:

- **Calendar**: the « Agenda » page with the module's own versioned events (one dialog to edit
  them) and read-only sources; the tasks module adds the tasks due. FullCalendar is now a core
  vendor folder.
- **Contacts**: the « Contacts » list, a contact record (identity, phones and e-mail addresses,
  notes) edited under the record's lease, statuses, trash and restore, and a creation form, over
  the module's own post type `crm_next_contact`. Triplan keeps its own contact model and replaces
  the module's kind and page.

The starter wires both (`includes/App/`): the « Agenda » item in « Organisation » and a
« Relations » section with « Contacts » (their page permissions), the modules' AJAX actions, the
contacts' record permission, history and presence, every CRM role admitted to record leases, the
phone country codes, the « Créer » menu (contact and task) and the `contact_id` route key. The
optional `workspaceLayout` hook lets a project's record kinds reuse the core's section controls.

### Phase 7: core separation

Done on 2026-12-15. Triplan's #1187 finished separating the CRM Next core from Triplan's code, on
`develop` and staging, and #1271 moved the bundle version to the server. Both were synced into
ERP Next at `87f2f8e` (phase 7 ends at `49d6101`; the next two merges are Triplan's
server-test queue view and lead list):

- **Neutral names.** Core globals are named `CrmNext*` (`CrmNextConfig`, `CrmNextLayout`,
  `CrmNextSkeleton`…), and the page sets the configuration under both names. The earlier
  `Triplan*` and `Prototype*` names live only in the module `legacy-names`, which is Triplan's.
  Since Triplan #1298 (synced at `a6293d4`) the generic modules use the neutral names too, and
  none lists `legacy-names` in its `uses`, so projects no longer copy it.
  `build-crm-next.py --check-core` refuses an earlier name in the core or a module, and a module
  that lists `legacy-names`.
- **Requests.** Every core and module script talks to the server through
  `CrmNextTransport.read()`; the check refuses a direct `fetch`, `$.ajax`, `XMLHttpRequest` or
  `sendBeacon`.
- **Record types.** Three registries describe what the core draws or runs for a kind: the
  loading skeleton (`CrmNextSkeleton.shapes`), the fields a record lease edits (hook
  `recordEditor:<kind>`) and the « Créer » form (`CrmCreate.register(kind, form)`). Triplan's own
  are in its `record-types.js`, which is not copied.
- **Tables.** Columns give their filter choices (`filterConfig.options`); the table copy lost the
  lead helpers. New optional hooks: `mobileTable`, `tableDecorator`, `recordPanels`,
  `departureCalendar` and, for dashboards, `dashboardRenderers`.
- **Styles.** Rules for Triplan-only markup moved from `styles.css` to `triplan.css`, whose place a
  project's `app.css` takes.
- **Tests.** The host and i18n Jest suites and the dashboards module's PHPUnit test are portable;
  a PHPUnit test needs only the modules whose classes it names.
- **Bundle version (#1271).** The renderer hashes the bundle's files on the server and caches the
  result; `bundle-manifest.json` no longer carries it.

In ERP Next:

- `kit/scripts/crm-next.mjs` no longer has the `stamp` command, the stale-stamp check or the
  lock's `assetVersion`. It removes the `{assetVersion}` manifest that earlier versions wrote, and
  it no longer needs its `LocaleTest.php` exception.
- The starter's `app.js` uses the neutral names and shows the record-type contract. The public
  demo reads `CrmNextConfig`. The docs and the kickoff skill no longer mention a stamp step.
- `modules.json` listed `legacy-names` with the core until #1298; the catalog no longer names
  it, and `npm run check` refuses it there.
- The copy rule for `scripts/server-test.sh` also renames its new queue folder.
- The workflow documents describe the server-test queue and the pinned staging merge.

## Module catalog (candidates)

From the 2026-12-04 map of `assets/crm-next` (about 130 files):

| Module | Content | Notes |
|---|---|---|
| Core (always included) | Shell, layout, tabs, collection table, record editor, record actions, controls, confirmations, creation wizards, segments, preferences, account menu, history and revisions, presence | `app.js` and `styles.css` must be split first (phase 2) |
| Tasks | Task management and task center (bell, inbox) | Uses `triplan_assignments`; no lease |
| Comments | Threads on any record | Needs the rich editor |
| Rich editor | Rich text, images, team mentions | TinyMCE 4.9 (LGPL-2.1, end of life): to review |
| Media library | Folders, upload, crop, Google Drive | Crop calls destination photos today |
| Users and roles | Users, roles, avatars, invitations | |
| Menus | Navigation editor | |
| Personal pages | Profile, personal calendar | Calendar shows editions today |
| Dashboards | Dashboard canvas and charts (Chart.js) | KPIs come from the server per project |
| Contacts | Generic contacts | Available (phase 6) |
| Calendar | Events, tasks, assignments | Available (phase 6) |

Triplan-specific (never in ERP Next):

- leads, payments and loyalty;
- editions, destinations, activities and booking forms;
- providers, prestataires and the transport grid;
- wishlists, trip and team evaluations;
- the field app.

## Risks and open points

- `vendor/table-core.js` (7,650 lines) is Triplan's classic table engine. Phase 7 removed its
  lead pipeline and payment helpers, named option sources and lead trash. 116 Triplan words
  remain: per-type preference keys, the related-lead table state, lead date helpers and the leads
  workspace markup.
- The build's string-replacement patches are brittle.
- The bundle weighs 7.3 MB, including a 1.8 MB export library.
- TinyMCE 4 is LGPL and end of life.
- The label tones have neutral names since Triplan #1301, but the core modules still write some of
  Triplan's status names, kept as aliases (`confirmed`, `past_trip`).
- `develop` is busy, and other sessions are working on CRM Next (for example task editing).
  Coordinate before large refactors. Since #1271 the bundle version no longer conflicts;
  `bundle-manifest.json` still lists the runtime files.
- There is no generic CRM design contract yet: Triplan's `docs/DESIGN-CRM.md` mixes the CRM Next
  foundation with Triplan's records and brand. The kit says a generic version is still to come;
  the owner decides whether Triplan splits it (like `crm-next-core.md`) or ERP Next derives one.
- Found while finishing phase 5 (2026-12-08), to raise in Triplan. Rechecked at phase 7
  (`87f2f8e`):
  - partly resolved by #1301 (synced at `75dbd7c`): `styles.css` still writes a few colours by
    hand. Light teal: the current tab (`#cfecef`) and a selected table row (`#d3edf0`) under the
    pointer, an open row (`#f4fafb`) and the text selection (`#bde7eb`). Also the unchecked switch
    (`#7b8e9c`) and the labels of `.crm-provider-status`;
  - **resolved by phase 7** (#1187 part 4): `tests/crm-next-portable.json` now states the
    PHPUnit rule: a test needs the modules whose classes it names. `LocaleTest.php` uses core
    entries only, so `crm-next.mjs` dropped its exception and the core-only starter runs it;
  - resolved in the preview by #1302 (synced at `75dbd7c`), still open in WordPress: the renderer
    sends the menu labels and `renderer.titles` as the application gives them. The starter offers
    English but gives both in French only (`Shell.php`, `Navigation.php`), so an English user
    reads French page titles, except « Contacts » and « Agenda », which their modules translate.
- Found while syncing the plain sign-out link (#1510, 2026-12-21), to raise in Triplan:
  - the portable PHPUnit bootstrap (`crm-next-bootstrap.php`) uses `https://triplan.ma` in
    several stubs, and has since before this sync: `site_url()`, `admin_url()`,
    `plugin_dir_url()` and the fallback of `home_url()`. `site_url()` also ignores
    `$GLOBALS['_wp_stubs']['home_url']`. The new `wp_logout_url()` stub builds on `site_url()`, so a
    project's sign-out link in tests names Triplan's domain. Tests only; the starter test checks
    the path and query, not the host.
- Found while syncing the press fix (#1516, 2026-12-21), to raise in Triplan:
  - the preview (`preview-crm-next.py`) registers no workspace sections for contacts:
    `register_records(ids=CONTACTS_FIXTURE.IDS)` gives no `sections`. Collapsing a section of a
    contact record in the demo therefore logs a 422 « section ou état de préférence invalide ».
    The section still collapses, but the preview does not keep it. Preview only; the file did not
    change in this sync.
- Found while syncing the menu state (#1535, 2026-12-22), to raise in Triplan:
  - resolved by Triplan PR #1555, synced at `e0719a2`: the preview's neutral menu
    (`default_navigation()`) now gives its submenus ids, and the kit's demo no longer adds them;
  - the core still names browser storage keys after Triplan: `triplan-next-layouts`
    (`layout.js`) and now `triplan-next-sections-<account>` (`workspace-preferences.js`). Each
    site has its own storage, so projects do not clash, but a project's browser storage shows
    Triplan's name. The vocabulary ratchet in `core-manifest.json` does not count them.
- Found while syncing the sign-in mark (#1565, 2026-12-22), to raise in Triplan:
  - resolved by Triplan PR #1585 (#1583), synced at `0a0d3f5`: `letterMark` lets every
    project load `app.css` on the sign-in card for its colours and keep the letter without a
    logo.
- Found while syncing the tab icon (#1571, 2026-12-22):
  - decided by the owner (2026-12-22): with an SVG `logo` and no `icon`, a kickoff gives no
    tab icon. `scripts/brand.mjs` keeps inlining SVG in `app.css` and never serves it as a
    file; the kickoff decisions ask for a square PNG `icon` instead;
  - resolved by Triplan PR #1585 (#1584), synced at `0a0d3f5`: the preview shows its
    application's `icon`, which the kit's `crm_next_application.py` reads from `TAB_ICON`.
- Found while syncing the sign-in colours (#1583, 2026-12-22):
  - resolved by Triplan PR #1593 (#1590), synced at `64d5308`: on a phone the security
    provider's button on the two-step page was 37 px tall; below 600 px it and the provider's
    fields are now 44 px, like the card's own buttons.
- Found while syncing the focus colour (#1589, 2026-12-22):
  - resolved by Triplan PR #1609, synced at `261999e`: in dark mode `styles.css` set
    `html[data-theme="dark"] :focus-visible` (and `.switch-field:focus-within`) to the
    accent, so a dark `--focus` had no effect. The dark block now sets
    `--focus: var(--accent)`, that rule uses `var(--focus)`, and `crm-next-core.test.js`
    checks both;
  - kept as they are in Triplan PR #1609: many focus rules in core and module sheets outline
    with `--accent-ink`, a few with `--accent`, both project colours. In `styles.css`:
    the table controls (they outrank the vendor rule), filter search and the rich editor; also
    the accordion, actions, comments, menu editor, tasks, users and section expand sheets.
    Those more specific than the dark rule, or as specific and later, keep their colour in
    dark mode: the section expand and collapse buttons outline with `--accent-ink` in both
    themes. Triplan PR #1619, synced at `baa1eb1`, corrected `crm-next-core.md` to say so.
- Found while syncing the row above the tables (#1714, 2026-12-24), to raise in Triplan:
  - resolved by Triplan PR #1729, synced at `d77fc1b`: the agenda's own toolbar is marked
    `page-toolbar`, `strip.py` measures it, and « Nouvel événement » is 32 px like the views;
  - not new: a click on a contact's × does nothing and says nothing while its editor loads. The
    editor is `busy` from the lease request until the fresh record is read (`load()` in
    `record-editor.js`), and `closeRecord()` in `workspace-host.js` returns. The next click works;
  - resolved at `d77fc1b`: rule U80 is in Triplan's `RULES.md` and in the kit's copy.
- Found while syncing the record heading (#1727, 2026-12-24):
  - resolved by Triplan PR #1731, synced at `7cea077`:
    - a saved contact's heading kept its old name, status and city until a click, and a role just
      created had no « Autres actions ». `contact-host.js` and `user-host.js` now call `W.idle()`
      after `W.sync()`, so the redraw held during the save runs when it ends;
    - `crm-next-record-head.test.js` is in `tests/crm-next-portable.json`: projects run it;
    - English says « bin » everywhere, where the badge said « Bin » and the messages « trash »;
  - resolved by Triplan PR #1734, synced at `ebd951c`: in the tasks list the copy button stood under
    the number. `styles.css` now has the rule for every page.
- Found while syncing the dashboard header (#1759, 2026-12-25):
  - resolved at `e6a93cd`: projects did not receive the header's rule. It is U81 in the kit's
    `RULES.md`. The module's guide, `docs/CRM-NEXT-DASHBOARDS.md`, stays in Triplan, like the guides
    of the other modules.
- Found while syncing the automatic layout (#1772, 2026-12-25):
  - resolved by Triplan PR #1776, synced at `e7b8472`: in French the « Configurer » bar was too wide
    for a phone of 375 px or less, and « Ordinateur / Mobile » was cut on the left;
  - minor, to raise in Triplan: from 400 px to at least 414 px, « Enregistrer » moves to a second
    line while its label is « Enregistrement… », then comes back;
  - minor, to raise in Triplan: at 414 px the dates under the example's line chart touch each other
    (`2026-12-01`, one label every 63 px). At 375 px they have room.
- Found while syncing the figures (#1780, 2026-12-25):
  - resolved by Triplan PR #1789, synced at `915733b`: the unit of a long amount under its number,
    the empty place of a missing share, the hints explained only by a page projects do not receive;
  - resolved by Triplan PR #1795, synced at `9e73b26`: the preview did not pass `skeleton` to the
    page;
  - resolved in the kit on 2026-12-25: the example's « Activité » had too few default rows;
  - minor, to raise in Triplan: at 320 px, in a flat list, the unit of an amount of seven digits
    still goes under its number (a column of 125 px). At 375 px it stays beside;
  - minor, to raise in Triplan: the preview's sample could carry the `share` hint; the kit would
    then no longer add it;
  - minor, in the kit: the example's chart has 9 rows and grows to 10, or 11 on a phone, once it is
    drawn. It is the last box, so nothing moves below it.
- Found while syncing the history erasure (#1903, 2026-12-28):
  - resolved by Triplan PR #1912, synced at `709f028`: a project's own `history.restore_policy`
    could let a masked value be written back into a record;
  - left as is by Triplan for now: no portable test covers the erasure itself. Its nine tests stay
    in `tests/phpunit/History/`, on bookings and an SQLite database of their own. In
    `tests/phpunit/CrmNext/` every project would run them.
- The public demo starts each page from the settings of its build, so groups of open tabs do not
  last from one page to the next (`demo/README.md`, « Limits »).
- Vendored licences to carry along:
  - FullCalendar 6.1.8, Chart.js 4.4.5, DataTables 2.3.2, jQuery, moment and daterangepicker:
    MIT;
  - JSZip 3.10.2: MIT or GPLv3;
  - TinyMCE 4.9.11: LGPL-2.1;
  - Font Awesome Free 6.7.2: CC BY 4.0, OFL and MIT.
