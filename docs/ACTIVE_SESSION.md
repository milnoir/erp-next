# Active session handoff

Short note on where ERP Next stands, for the next session. Update it at the end of each working
session; history belongs in Git and ROADMAP.md, not here.

## 2026-12-07

- The phone dock floats over the page with a glass background, in the interim shell
  (`src/styles/shell.css`, `workspace.css`, `collection.js`) and, through the sync, in the mirrored
  CRM Next and the demo (Triplan #1053). Checked at 375, 768, 1024 and 1440 px, light and dark.
- Synced from Triplan `eb7f666`. The demo's page builder now asks the handler for its loopback
  origin (`base_url`, Triplan #1017); `demo/serve.py` gives its `Capture` stand-in the same method.
- Three local commits wait for the owner's OK to push.

## 2026-12-04

### Where things are

- ERP Next lives in `C:\Users\ikissane\my_workspace\erp-next`, next to the ERP projects started
  from it. The sync reads Triplan from `C:\Users\ikissane\Triplan_workspace\Triplan-CRM\Triplan-CRM`
  (`localCandidates` in `sync/triplan.json`).
- Phase 1 is done: kit, sync, `apply-kit`, kickoff skill (installed as a personal skill),
  module catalog. The kickoff's board automation has not run yet: check it on the first real
  kickoff.
- `npm start` runs the unbranded demo of the real CRM Next on <http://127.0.0.1:5190/>
  ([demo/README.md](../demo/README.md)). It was checked at 375, 768, 1024 and 1440 px in light
  and dark mode. It now hides Triplan's hard-coded menu and « Leads » heading while the page
  loads. It works at `localhost` too; if port 5190 is taken (for example by an older demo
  server), the browser pane starts it on 5191.
- The owner explicitly approved the sync, commit and push for the DEC’ART kickoff on
  2026-12-04. The mirror is now at Triplan `3b4c5d7`, including the host registry, task-type
  editor, field bilan, CRM home and newsletter pages. Triplan remains read-only from this session.
- Reviewed the changed Triplan handoff and technical guide: the additions describe Triplan
  deliveries and its newsletter bridge, so the generic `kit/docs/ACTIVE_SESSION.md` and
  `kit/docs/TECHNICAL.md` need no content changes; both reconciliations are recorded at
  `3b4c5d7`. `npm run check` passes. The refreshed synthetic demo renders its task types
  without browser console warnings/errors or server `demo: …` warnings. No demo styling
  was changed and the full responsive/theme matrix was not repeated.
- Triplan advanced during the kickoff. The live `npm run sync:check` identified `3b4c5d7`,
  which was then synced. The final check, `npm run sync:check -- --offline --ref 3b4c5d7`,
  passes against this exact snapshot without chasing concurrent work. This does not assert that
  Triplan's remote branch has stopped advancing.
- The mirror is stored byte for byte, and Git control files carry a `.mirror` suffix
  ([sync/README.md](../sync/README.md)). The earlier clean-clone check covered 349 files before
  this sync; use the lock and sync check for the current snapshot.

### In progress elsewhere

- Phase 2, splitting CRM Next's shared core, runs in Triplan (#1017) in a separate Claude
  session started from the Triplan repository: one small PR to `develop` per step. #1022
  (golden reference), #1026 (hooks and transport) and #1028 (host registry) are merged.
- Three findings from the demo were sent to that session: the menu editor's hard-coded brand,
  the preview's `127.0.0.1` base URL, and an `--on-accent` token. They are also listed in
  ROADMAP.md, "Current state". Check whether they landed before relying on them.
- A fourth finding, listed there too, has not been sent: `index.html` hard-codes Triplan's menu
  and « Leads » heading until `app.js` draws them.

### Related projects

- DEC’ART kickoff is being prepared in `C:\Users\ikissane\Documents\ChatGPT\DEC’ART`, using
  `DECART-Cahier-des-charges-ERP-v0.7.md`. The owner selected core, comments, rich-editor,
  media, users, personal, dashboards, contacts and calendar. Hosting/GitHub/bootstrap work
  awaits the owner's single setup-summary approval. No plugin starter is available yet;
  integration issues must wait for the selected modules (calendar is phase 6).
- Aventura (`my_workspace\Aventura`, `milnoir/aventura-erp`) copied the interim front end
  from ERP Next commit `ef38967` (its `ERP-NEXT.md`). Moving it to the real CRM Next core is
  phase 5 work. Do not change Aventura from an ERP Next session without the owner.

### Next

- Complete the DEC’ART kickoff in its own folder after setup approval. Further Triplan
  extraction work remains in its separate session. Do not turn this mirror into a hand-built
  starter or extend the interim front end to bypass roadmap phase 5.
