---
name: {{PROJECT_SLUG}}-graphify
description: Use a checkout-local code graph for {{PROJECT_NAME}} architecture questions, relationship tracing, and cross-file changes when it helps. Prefer direct source searches for small known changes; verify graph findings in current source.
---

# {{PROJECT_NAME}} code graph

This entry point overrides the generic defaults in the bundled
[upstream guide](upstream/guide.md). Read its references only for a relevant command;
do not run its full pipeline automatically. Graphify supports discovery; Ponytail
governs implementation. Honor `stop graphify` for the current chat until re-enabled.

## Scope and runtime

Confirm the actual checkout with `git rev-parse --show-toplevel`. Never index the
parent workspace that groups checkouts or reuse another branch/worktree's graph.
Store each index in that checkout's `graphify-out/`, which stays local and Git-ignored.
Respect the repository's `.graphifyignore`.

The supported CLI is `graphifyy==0.9.107`. The repository bundles instructions and
references, not the Python runtime or package. Verify `graphify --version`; if it
is missing or incompatible, report that and continue with `rg` and source reads.
For requested environment setup, install the pinned CLI with
`uv tool install graphifyy==0.9.107`; do not upgrade or install automatically at chat startup.

## Build, refresh, and query

Use a fresh existing graph when useful. Refresh a stale or uncertain graph before
relying on it; build a missing graph only when repeated or cross-file exploration
justifies it. If the operation fails or costs more than the lookup warrants, use
source searches. Refresh after edits only when the graph will be used again.

Before every Graphify command, disable external backends and automatic refresh in
the same process. From the selected checkout root, the default build/refresh is:

```powershell
$env:GRAPHIFY_BACKEND = 'none'
$env:GRAPHIFY_NO_AUTO_REFRESH = '1'
graphify extract . --code-only --no-cluster --no-dedup --max-workers 4
```

On POSIX shells:

```sh
GRAPHIFY_BACKEND=none GRAPHIFY_NO_AUTO_REFRESH=1 graphify extract . --code-only --no-cluster --no-dedup --max-workers 4
```

Apply the same environment settings to queries, for example
`graphify query "BookingIntentStore" --budget 1500`. Query narrowly; narrow further
or increase the budget if output is truncated. The code-only scope is authorized;
do not stop solely because the checkout contains more than 500 files.

Verify important findings in source and tests. Missing edges do not prove unused
code, especially with WordPress hooks, shortcodes, and dynamic AJAX callbacks.
Report unsupported files and coverage limitations. A graph is not evidence of
deployment state, correctness, or test success.

## Explicitly optional features

Do not enable semantic/document/media extraction, external model backends, hooks,
watchers, automatic answer persistence, publishing, HTML export, or graph services
unless requested. Do not impose graph-only reading restrictions or run a scan on
every edit. The upstream references describe optional capabilities, not additional
authorization. See [AGENTS.md](../../../AGENTS.md) for project boundaries.

Pinned sources and hashes: [snapshot](upstream/snapshot.json). See [LICENSE](LICENSE),
[LICENSE-MIT](LICENSE-MIT), and [NOTICE](NOTICE).
