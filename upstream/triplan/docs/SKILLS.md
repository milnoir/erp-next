# Project skills

Project skills live in `.agents/skills/` and travel with the checked-out Git revision.
Open Codex inside the actual CRM checkout, not the parent wrapper directory. Codex
discovers repository skills there; use `$skill-name` to request one explicitly.
If a new skill does not appear, refresh/restart the session or read its `SKILL.md`
directly. See the [official skill discovery documentation](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills).

### Claude Code

Claude Code discovers project skills only in `.claude/skills/`. Each package therefore
has a small entry point at `.claude/skills/<name>/SKILL.md` with the same `name` and
`description`, whose body forwards to the canonical `.agents/skills/<name>/SKILL.md`.
There is one source of truth and no symlink (Windows checkouts use `core.symlinks=false`).
Open Claude Code in the CRM checkout; invoke a skill explicitly with `/<name>`.
`CLAUDE.md` imports AGENTS with `@AGENTS.md`, so the routing rules load automatically.
`.gitignore` tracks only `.claude/skills/triplan-*/`; personal skills placed there stay local.
The validator fails when an entry point is missing, has a stale name/description, or
remains after its package is removed. Setting up another computer: [NEW-MACHINE.md](NEW-MACHINE.md).

## Catalog

| Skill | Purpose | Runtime |
|---|---|---|
| [triplan-ui-ux-pro-max](../.agents/skills/triplan-ui-ux-pro-max/SKILL.md) | Public/CRM UI work, approved Triplan design and offline UI/UX research | Python 3.10+ for the bundled search; no third-party packages, network or credentials |
| [triplan-crm-ui](../.agents/skills/triplan-crm-ui/SKILL.md) | Required workflow for internal CRM UI: concise copy, density, responsive panels, motion and preserved behavior | Instructions only; uses existing project references and available browser tools |
| [triplan-skill-maintenance](../.agents/skills/triplan-skill-maintenance/SKILL.md) | Add, import, update or remove project skills using this workflow | Instructions only; Python and PyYAML for validation |
| [triplan-caveman](../.agents/skills/triplan-caveman/SKILL.md) | Concise, answer-first project chat | Instructions only |
| [triplan-i-have-adhd](../.agents/skills/triplan-i-have-adhd/SKILL.md) | Clear response structure, progress, and bounded next actions | Instructions only |
| [triplan-ponytail](../.agents/skills/triplan-ponytail/SKILL.md) | Smallest complete implementation with appropriate verification | Instructions only |
| [triplan-graphify](../.agents/skills/triplan-graphify/SKILL.md) | Optional code graph for architecture and cross-file discovery | External `graphifyy==0.9.107` CLI; source-search fallback |
| [triplan-emil-design-eng](../.agents/skills/triplan-emil-design-eng/SKILL.md) | Animation and motion design, implementation, and review | Instructions only; browser access for visual/performance verification |
| [triplan-task-followup](../.agents/skills/triplan-task-followup/SKILL.md) | Status, triage, pick-next and issue/board updates for development tasks on the GitHub board | `gh` signed in with repo access and the `project` scope; REST fallback for issues in cloud sessions |

The UI/UX skill uses a project-specific name so it is distinct from any personal
`ui-ux-pro-max` installation. For Triplan, use the repository version. Do not delete
or alter personal skills as a side effect of maintaining this project.

For internal CRM UI, AGENTS requires `triplan-crm-ui` alongside the existing
UI/UX research skill. Its rules live in [the UI evolution context](crm-ui-evolution/CONTEXT.md).
This routing applies to checkouts containing the change; a skill on an unmerged
branch is not automatically installed in other worktrees or deployed branches.
Instructions guide work; rendered verification and behavior checks still establish
whether a change complies. See [the external skill assessment](crm-ui-evolution/SKILL-ASSESSMENT.md)
for the dated research and current adoption status. The shared-skill packages were
integrated into this rework branch on 12 November; they are no longer merely recommendations.

The other imported skills also use project-specific names. Their `upstream/` folders
retain pinned guides and required references; `upstream/snapshot.json` records source
revisions and hashes. Each package includes its upstream license and applicable notices.
The project entry points define overrides without changing the imported source files.

## Cooperation and defaults

Caveman controls concise wording, I Have ADHD controls chat structure, Ponytail controls
implementation choices, and Graphify supports discovery. UI/UX Pro Max controls general
design and accessibility; the CRM-specific skill applies its product requirements
and parity workflow; Emil controls animation and motion. For motion-specific
disagreements, Emil wins subject to project requirements, accessibility, and the existing
150-220ms transition limit. The maintained public V5 and internal CRM design guides remain
authoritative. Read AGENTS for default routing and persistent per-chat stop controls.

Graphify's CLI is an environment dependency, not a bundled executable. For requested
setup, use `uv tool install graphifyy==0.9.107` and verify `graphify --version`. Both
PowerShell and POSIX build/query environment settings are documented in its skill.
Missing or incompatible tools fall back to direct searches; startup never installs them.
Indexes are built separately for each checkout under Git-ignored `graphify-out/`.
Only configuration travels through Git. An index from an old branch is not a map of
current `develop`, and opening a fresh checkout does not create an index automatically.
The default is code-only extraction without external models, hooks, watchers, or publishing.

These skills are source-controlled instructions and resources. Browser tools, plugins,
account connections, credentials, the separate shared-context checkout and a cloud
execution environment still need to be available where the task runs. This change does
not configure an issue-triggered agent or GitHub Actions automation.

## Ask for a future addition

For an existing skill:

> Use $triplan-skill-maintenance to add the skill from [repository URL and path] to this
> project. Include its required resources, validate it, and push a reviewable PR.

For a new skill:

> Use $triplan-skill-maintenance to create a project skill for [repeatable task]. It
> should apply when [example request] and produce [desired result].

## Contribution workflow

1. Work on a feature branch from the current `develop` revision. Check for an existing
   skill with the same responsibility before adding another one.
2. Add `.agents/skills/<lowercase-hyphenated-name>/SKILL.md`. Match the folder and
   frontmatter name; describe the actual task that should trigger it. Use a project
   prefix when it avoids ambiguity with a personal or bundled skill. Add the matching
   Claude Code entry point in `.claude/skills/<name>/SKILL.md` (copy an existing one and
   replace the name, description and links); remove it together with the package.
3. Include referenced scripts, data, templates and other required files as real files
   in the repository. Do not rely on links to a laptop directory. Check third-party
   attribution/license and record an upstream commit or an identified snapshot.
4. Inspect helper behavior and dependencies before running it. Keep secrets, caches,
   virtual environments and user-specific configuration out of the commit. State required
   runtimes and external tools; report missing dependencies rather than implying a tool
   exists because its name appears in a skill.
5. Keep task instructions in the skill; put large reference material behind links.
   Keep design rules, deployment policy and shared contracts in their existing canonical
   documents. Imported generic recommendations must not overwrite those decisions.
6. Validate the package and try a representative request. Exercise helper scripts from
   a clean copy without the personal installation. Confirm read-only commands do not
   write to project files. Test an unrelated request against the skill's trigger scope.
7. Update the catalog above and any affected AGENTS routing. Commit the complete change
   and push/open a PR. Merging to `develop` deploys staging under the existing
   [development workflow](DEVELOPMENT-WORKFLOW.md); publishing a skill does not itself
   authorize production changes or workflow-YAML edits.

Minimal entry point:

```markdown
---
name: triplan-example
description: Explain the concrete capability and when it applies.
---

# Triplan example

Describe the useful procedure and link required references relative to this directory.
```

Optional `agents/openai.yaml` supplies a display name, short description and default
prompt. Keep implicit invocation enabled by default. Do not invent MCP dependencies
for an instruction-only skill. The committed skills provide working examples.

## Validate and use

Use an existing suitable Python environment, or a disposable virtual environment.
Install the validation dependency there, then run these commands from the repository
root. The validator can also be invoked by absolute path from another directory:

```sh
python -m pip install -r scripts/requirements-skills.txt
python scripts/validate-project-skills.py
python -m unittest discover -s tests/skills
python .agents/skills/triplan-ui-ux-pro-max/scripts/search.py "keyboard focus forms" --domain ux --json
```

`python3` is equivalent where that is the installed command. The validator checks skill
metadata, unique names, local resource links, portable symlinks and optional agent metadata.
It does not prove good instructions, validate live integrations or execute imported helpers.
PyYAML is needed only for validation; the UI/UX search itself uses the standard library.

For an update, retain the same skill name unless the capability is intentionally renamed.
Review upstream changes and local Triplan adaptations together. Refresh provenance/hashes
and repeat the relevant smoke checks. Do not auto-sync skills from the Internet at startup.

## Distribution and rollback

A local or remote checkout needs the branch/commit containing these files. New skills
on an unmerged feature branch are not yet part of `develop` or `main`. Use the same
revision when comparing local and cloud behavior. Instruction changes are reviewed like
code and can be reverted through the normal branch/PR workflow.
