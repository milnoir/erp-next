# Source and maintenance

This package adapts the locally installed `ui-ux-pro-max` snapshot captured on
2026-09-28. Upstream: [Next Level Builder UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill).
The exact upstream revision of that installation was not recorded; do not describe
this as the latest upstream release. [snapshot.json](snapshot.json) identifies each
imported file with a SHA-256 digest after CRLF-to-LF normalization.

The original instructions are retained as [upstream-guide.md](upstream-guide.md).
The search scripts and CSV data are unchanged apart from line-ending normalization.
The data sync helper and generated Python caches were excluded: runtime search does
not use them. The upstream [MIT license](../LICENSE) is included.

{{PROJECT_NAME}} adaptations are the concise project entry point, repository-relative commands,
project-specific skill name and agent metadata. AGENTS and the existing design guides
take precedence over generic research. The large upstream guide and datasets are loaded
only when needed; they do not belong in every task's startup context.

For updates, follow [the project skill workflow](../../../../docs/SKILLS.md).
Review the source and license, record a pinned upstream revision when available, refresh
the snapshot manifest, and exercise the bundled search from a clean copy. Keep project
adaptations separate from the imported files so a routine update cannot replace the
approved {{PROJECT_NAME}} design system.
