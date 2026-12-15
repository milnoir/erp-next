# {{PROJECT_NAME}} — project context

<!-- KICKOFF: one paragraph on the current state of the project: what is live, what is on
staging, and the main work in progress. Keep it short and dated; link details instead of
copying them. Update it whenever the overall state changes. -->

Created from ERP Next on {{KICKOFF_DATE}}. This is a navigation and scope guide, not proof
of the current deployed revision or environment settings.

## Product and repository

<!-- KICKOFF: from the owner's project context: the business, its customers and team, the
problem this ERP solves, the products or services it manages, and the language of the
interface. Two or three short paragraphs. -->

This repository is the {{PROJECT_NAME}} WordPress plugin (`{{GITHUB_REPO}}`), implemented in
PHP and JavaScript. Its internal interface is built on the ERP Next core (the Triplan CRM v2
interface and services); see `ERP-NEXT.md` for the modules in use.

<!-- KICKOFF: the main business entities (for example customers, orders, products,
projects), how they relate, and which ERP Next modules and project-specific modules
handle each one. -->

<!-- KICKOFF: roles and who uses what (administrator, staff roles, customers). -->

Production is `{{PRODUCTION_HOST}}`; staging is `{{STAGING_HOST}}`.
<!-- KICKOFF: any other host (public site, team host) and how routes differ between them. -->
A staging-only test login (`{{PROJECT_SLUG}}-staging-qa`) exists for browser checks; see
[the staging test account](DEVELOPMENT-WORKFLOW.md#staging-test-account).

## Start a task

1. Read [AGENTS.md](../AGENTS.md), then this page and [ACTIVE_SESSION.md](ACTIVE_SESSION.md).
2. Verify the actual checkout, branch and changes; session files are dated handoffs,
   not a live registry of every checkout or agent.
3. Read the relevant source below. Load historical notes only when needed.

| Topic | Maintained reference |
|---|---|
| Development task tracking (GitHub issues and project board) | [PROJECT-MANAGEMENT.md](PROJECT-MANAGEMENT.md) |
| How the owner and the agents work together | [WORKING-TOGETHER.md](WORKING-TOGETHER.md) |
| Code map, dependencies and validation | [TECHNICAL.md](TECHNICAL.md) |
| Repository skills and how to add one | [SKILLS.md](SKILLS.md) |
| Branches, permissions and deployment | [DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md) |
| Production preparation | [promotion-checklist.md](promotion-checklist.md) |
| Setting up another computer | [NEW-MACHINE.md](NEW-MACHINE.md) |
| Client visual identity and approved assets | [VISUAL-IDENTITY.md](VISUAL-IDENTITY.md) |
| CRM UI standing rules | [crm-ui-evolution/RULES.md](crm-ui-evolution/RULES.md) |
| ERP Next modules in use and how to update them | `ERP-NEXT.md` at the repository root |
| Dated implementation/deployment evidence | `releases/` |

<!-- KICKOFF: add one row per project topic document as it is created (data model, APIs,
payments, scheduled jobs, integrations…). -->

## Implemented versus enabled

<!-- KICKOFF: list the integrations and modules that exist in code and the flags or
settings that turn them on (payment providers, messaging, external APIs, scheduled
jobs). -->

These are code facts. Check environment options, installed plugins, credentials and
deployment evidence before claiming a feature is enabled or a release is live.
Do not treat dated feature notes as a current backlog.

## Shared context and portability

If the project gets a mobile app or another client of its API, create a shared-context
repository for the shared data model, the REST contract and cross-project conventions,
with a dated changelog. Each project then reads the relevant contract and recent changelog
entries before work that crosses that boundary, and records the other project's
acknowledgment of a contract change only after verifying it. Its `main` describes production;
while a version is kept on staging, that version's work reads and changes the contract on its
own branch (see [A version kept on staging](DEVELOPMENT-WORKFLOW.md#a-version-kept-on-staging)).
<!-- KICKOFF: if a shared-context repository exists, name it here and say how to locate its
checkout; otherwise leave this paragraph as is. -->

The project skills are committed under `.agents/skills/`; see [SKILLS.md](SKILLS.md).
Other laptop-installed skills, tools and credentials are not automatically included. A
remote setup must check out the revision containing these skills and supply the required
runtimes. Claude Code cloud sessions are prepared by a repository SessionStart hook; see
[NEW-MACHINE.md](NEW-MACHINE.md#working-from-a-phone-claude-code-cloud-sessions).

## Maintaining this context

Keep standing instructions in AGENTS and the workflow guide, technical details in the
topic reference, and only the latest handoff in ACTIVE_SESSION. Put completed task
evidence in a dated release note under `releases/`. Link to authoritative documents
instead of copying their policies or design tokens. When documentation and code disagree,
verify the intended behavior and record the discrepancy; do not change runtime contracts
simply to match an old note.
