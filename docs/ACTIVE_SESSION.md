# Active session handoff

Short note on where ERP Next stands, for the next session. Update it at the end of each working
session; history belongs in Git and ROADMAP.md, not here.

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
- The mirror is at Triplan `69a3e72`. Triplan's `develop` has moved on (`21dd57f`: #1028, phase 2
  step 3, and #1029, the task-type editor). A sync was started and stopped at the owner's request
  on 2026-12-04, and rolled back. Sync only when the owner asks ("sync ERP Next"), then open the
  demo and read the server output for `demo: …` warnings.
- The mirror is stored byte for byte, and Git control files carry a `.mirror` suffix
  ([sync/README.md](../sync/README.md)). A fresh clone was checked against Triplan: all 349
  mirrored files match.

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

- Aventura (`my_workspace\Aventura`, `milnoir/aventura-erp`) copied the interim front end
  from ERP Next commit `ef38967` (its `ERP-NEXT.md`). Moving it to the real CRM Next core is
  phase 5 work. Do not change Aventura from an ERP Next session without the owner.

### Next

- Wait for the owner's request. Likely candidates: a sync once more phase 2 steps land;
  the phase 3 translation layer, after phase 2; or a first real kickoff.
