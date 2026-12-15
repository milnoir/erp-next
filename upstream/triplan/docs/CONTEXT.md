# Triplan CRM — project context

**Current staging UI authority (2026-11-17):** every CRM document on the configured
`staging.triplan.ma` installation uses `CrmNext` and `assets/crm-next`, promoted
from the approved local workshop. Old CRM templates, theme assets and page
controllers are excluded. Production routing is unchanged. The initial replacement
connects Leads and contact details. The editing follow-up connects group-trip
reservation fields, lead status/notes/blacklist, contact identity and follow-up,
and the existing explicit seat-block workflow, with shared ownership/revision
checks. The workspace completion connects existing payment, comment and record-action
workflows, booking-only additional answers and the account theme menu; see the
[workspace release](releases/2026-11-17-crm-next-workspaces.md). The responsive follow-up
removes personal workspace configuration in favor of automatic container layouts,
adds guarded revision restoration and connects active-workspace heartbeat reads;
see [responsive workspaces](releases/2026-11-17-crm-next-responsive-workspaces.md). The table/tab follow-up adds production column schemas, date formats, Payzone dialogs,
contact-history search and race-safe animated tab loading; see
[table and tab parity](releases/2026-11-17-crm-next-table-tabs.md). The responsive
engine includes position-only inner-field resize motion with preserved editing state;
see [inner resize motion and verification](releases/2026-11-17-crm-next-inner-resize-motion.md)
for its delivery tracking and local performance evidence. This foundation is now
mandatory for future record-management UI: entity adapters supply content and
domain workflows, while shell, collections, tabs, controls and motion remain shared.
The Editions integration connects the workshop calendar/table and edition workspace
to real records, scoped editors and ownership guards; see
[Editions scope, verification and rollback](releases/2026-11-17-crm-next-editions.md).
The [18 November workspace continuation](releases/2026-11-18-crm-next-edition-destination-workspaces.md)
adds related Destination tabs, scoped destination edits, combined Edition pricing
and shared calendar/layout refinements, delivered through PR #476. PR #477 adds
shared single-column accordions and block fullscreen. The current channel and
preference continuation is tracked in
[ACTIVE_SESSION](ACTIVE_SESSION.md) and its
[release note](releases/2026-11-18-crm-next-contact-channels.md).
Other modules/actions show explicit new-system unavailable states while
rebuilt individually. See [editing scope](releases/2026-11-16-crm-next-editing.md),
[standing UI rules](crm-ui-evolution/RULES.md) and
[replacement release](releases/2026-11-16-crm-local-foundation.md).

The [19 November authoring refinements](releases/2026-11-19-crm-next-authoring-refinements.md)
define independent section drafts, header save/cancel controls and shared read-only
attribute cells. They also refine destination/program authoring, public form preview,
creation search and guarded media folder organization.

The [destination and media polish continuation](releases/2026-11-19-crm-next-destination-media-polish.md)
adds actual public card previews, destination-specific non-destructive framing,
child-folder browsing and whole-folder dragging, shared repeater insertion controls,
and a two-traveler form preview with literal device widths. Both runtime changes
and the height correction are verified as deployed on staging, with stable live
preview sizing confirmed across device modes. The release note records the
evidence and limitations.

The [23 November dashboard/evaluation continuation](releases/2026-11-23-crm-next-dashboards-evaluations.md)
connects all four dashboard pages to real analytics and adds the evaluation
collection, reports and guarded workspace. Media grid/list views share one
selection state and folder moves have pending and confirmed feedback. The release
record owns exact CI and staging verification; production remains isolated.

Reconciled against repository commit `0782bb8` on 2026-09-28. This is a navigation
and scope guide, not proof of the current deployed revision or environment settings.

## Product and repository

Triplan is a Moroccan travel business. This repository is its WordPress plugin,
implemented in PHP and JavaScript with a French UI. It covers public discovery and
booking, internal sales/operations, payments and customer communications.

Products include GroupTrip destinations and dated editions, Activité Express,
Shop Product leads, YouVIP and Business (some code retains `teambuilding` names).
Leads, contacts, editions and payments connect the public site to the CRM.
Roles include administrator, commercial, organisateur, accompagnateur and customer.

Public surfaces are `triplan.ma` and `business.triplan.ma`; `team.triplan.ma` serves
the internal CRM. Those production hosts share the WordPress installation.
Staging is `staging.triplan.ma`. The Team host uses clean CRM paths such as `/leads`;
staging and compatibility routes can retain `/CRM`. Check the host-aware routing code
before constructing URLs. A staging-only test login (`claude-staging-qa`) exists for
browser checks; see [the staging test account](DEVELOPMENT-WORKFLOW.md#staging-test-account).

## Start a task

1. Read [AGENTS.md](../AGENTS.md), then this page and [ACTIVE_SESSION.md](ACTIVE_SESSION.md).
2. Verify the actual checkout, branch and changes; session files are dated handoffs,
   not a live registry of every checkout or agent.
3. Read the relevant source below. Load historical notes only when needed.

| Topic | Maintained reference |
|---|---|
| Development task tracking (GitHub issues and project board) | [PROJECT-MANAGEMENT.md](PROJECT-MANAGEMENT.md) |
| Human tasks, assignments and capacity requests | [CRM-TASKS.md](CRM-TASKS.md) |
| Draft team planning and publication | [TEAM-PLANNING.md](TEAM-PLANNING.md) |
| Providers, applicability and team scores | [PRESTATAIRES.md](PRESTATAIRES.md), [TEAM-EVALUATIONS.md](TEAM-EVALUATIONS.md) |
| Bulk historical accommodation links | [EDITION-ACCOMMODATION-RECOVERY.md](EDITION-ACCOMMODATION-RECOVERY.md) |
| Participant blacklist requests | [BLACKLIST-REQUESTS.md](BLACKLIST-REQUESTS.md) |
| Accompagnateur customer-feedback access | [MY-EVALUATIONS.md](MY-EVALUATIONS.md) |
| Code map, dependencies and validation | [TECHNICAL.md](TECHNICAL.md) |
| Repository skills and how to add one | [SKILLS.md](SKILLS.md) |
| Branches, permissions and deployment | [DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md) |
| Production preparation | [promotion-checklist.md](promotion-checklist.md) |
| Public password recovery, WhatsApp phone proof and welcome bonus | [PUBLIC-ACCOUNT-SECURITY.md](PUBLIC-ACCOUNT-SECURITY.md) |
| Public design | [V5 master](../design-system/triplan-public-website/MASTER.md), then page overrides |
| CRM design | [DESIGN-CRM.md](DESIGN-CRM.md) |
| CRM UI evolution, standing rules and design decisions | [Dedicated project context](crm-ui-evolution/CONTEXT.md) |
| CRM design-system investigation and Leads-first migration plan (2026-11-11) | [Audit and plan](design-system-rework/README.md) |
| Reusable rich text, images and team mentions | [CRM-RICH-EDITOR.md](CRM-RICH-EDITOR.md) |
| Reusable comments across CRM objects | [CRM-COMMENTS.md](CRM-COMMENTS.md) |
| Booking and payment behavior | [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md) |
| Storage and querying | [data-model.md](data-model.md), [database.md](database.md) |
| APIs and module boundaries | [api.md](api.md), [field-module.md](field-module.md) |
| Native Shop and rollout gates | [native-commerce.md](native-commerce.md) |
| Scheduled work | [SCHEDULED-JOBS.md](SCHEDULED-JOBS.md) |
| Server PHP version, support dates and upgrade checklist | [PHP-RUNTIME.md](PHP-RUNTIME.md) |
| Imported-lead inconsistencies and exclusion from statistics | [IMPORTED-LEAD-CONSISTENCY.md](IMPORTED-LEAD-CONSISTENCY.md) |
| Meta credentials and historical imports | [META-MARKETING.md](META-MARKETING.md) |
| GA4 credentials, daily imports and visitor totals | [GA4-MARKETING.md](GA4-MARKETING.md) |
| Loyalty accounts, point expiry and coupon reversals | [LOYALTY.md](LOYALTY.md) |
| Internal tables and history | [ADMIN-DATATABLES.md](ADMIN-DATATABLES.md), [OBJECT-HISTORY.md](OBJECT-HISTORY.md) |
| Contact type pages | [CONTACTS.md](CONTACTS.md) |
| Dated implementation/deployment evidence | [releases/](releases/) |
| Superseded context and old session notes | [context archive](archive/context-2026-09-28/README.md) |

## Implemented versus enabled

Payzone, Google Sheets, Meta/TikTok tracking and WhatsApp integrations already exist.
The field REST API is implemented under `triplan/v1`, behind `tp_field_module_enabled`.
The separate office notification API uses `triplan-crm/v1`.
Native commerce is implemented with its own migration/readiness and rollout gates;
WooCommerce absence alone does not enable the public native catalog/cart.
Action Scheduler is an explicit Composer dependency independent of WooCommerce activation.

These are code facts. Check environment options, installed plugins, credentials and
deployment evidence before claiming a feature is enabled or a release is live.
Do not treat dated feature notes as a current backlog.

## Shared context and portability

[milnoir/triplan-shared-context](https://github.com/milnoir/triplan-shared-context)
holds the CRM/mobile field model, REST contract and cross-project conventions.
Its README routes to files `01`–`06`; read the relevant contract and recent changelog
entries when the task crosses that boundary. Its `main` describes production; v2 work reads
and changes the contract on its branch `v2` (see
[v2 stays on staging](DEVELOPMENT-WORKFLOW.md#v2-stays-on-staging)). It is not a complete specification of
all public website, legacy CRM or commerce behavior.

In the original Windows layout the CRM checkout is nested under a wrapper, so
`../../triplan-shared-context/` from the repository root finds the shared checkout.
Worktrees and cloud checkouts may be elsewhere: locate and verify the separate repository
instead of hardcoding that path. If unavailable, continue independent CRM work and report
the missing contract dependency before completing work that depends on it. Do not silently
copy an outdated contract into this repository.

The UI/UX and skill-maintenance workflows are committed under `.agents/skills/`;
see [SKILLS.md](SKILLS.md). Other laptop-installed skills, tools and credentials are
not automatically included. A remote setup must check out the revision containing
these skills and supply the shared context and required runtimes. Claude Code cloud
sessions (phone or browser) are prepared by a repository SessionStart hook; the
environment and repository access are configured per account, as described in
[NEW-MACHINE.md](NEW-MACHINE.md#working-from-a-phone-claude-code-cloud-sessions).
An issue-driven agent workflow is not configured.

## Maintaining this context

Keep standing instructions in AGENTS and the workflow guide, technical details in the
topic reference, and only the latest handoff in ACTIVE_SESSION. Put completed task
evidence in a dated release note. Link to authoritative documents instead of copying
their policies or design tokens. When documentation and code disagree, verify the
intended behavior and record the discrepancy; do not change runtime contracts simply
to match an old note.

The field-team directory and Content creator assignment rules are documented in
[ACCOMPAGNATEURS.md](ACCOMPAGNATEURS.md).

Reusable CRM conversations: [CRM-COMMENTS.md](CRM-COMMENTS.md).

Current CRM Next authoring continuation: [responsive authoring evidence](releases/2026-11-19-crm-next-responsive-authoring.md) (19 November 2026).

Current destination collection and four-layer booking form authoring: [CRM-BOOKING-FORMS](CRM-BOOKING-FORMS.md).
