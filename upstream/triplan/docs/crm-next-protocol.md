# CRM Next protocol (contract)

The contract between CRM Next's front end (`assets/crm-next`) and its PHP services (#1048). ERP Next copies
the shared core of both sides byte for byte (`assets/crm-next/core-manifest.json`, `includes/CrmNext/`), so
both projects speak exactly this protocol. It describes the current behaviour; changing any rule below changes
both projects and needs the owner's decision.

Related: [crm-next-core.md](crm-next-core.md) (the core boundary), `assets/crm-next/transport.js`
(`CrmNextTransport`, the client side of this contract).

## Transport

- Every call is a request to WordPress `admin-ajax.php`, at `CrmNextConfig.ajaxUrl`. The client refuses
  any URL whose origin differs from the page's (`same-origin` credentials, `cache: no-store`).
- Method: `POST` with a form body (`application/x-www-form-urlencoded`, or `multipart/form-data` when the caller
  passes a `FormData`, for files; a `URLSearchParams` is sent as a form-encoded copy, its repeated keys kept). The
  action and nonce are set on either. Writes are always `POST`;
  `CrmNextTransport.read()` can send a read as `GET` only to a service that reads its fields from the query
  string.
- Fields:
  - `action`: the WordPress AJAX action (`wp_ajax_<action>`), see [Services](#services);
  - `nonce`: the nonce of that service (see [Nonces](#nonces));
  - `operation`: the operation inside the action, when the service has several;
  - the operation's own fields. Lists and objects are sent as JSON text in one field
    (for example `ids=[12,15]`); `undefined` and `null` values are not sent.
- Only logged-in users reach these actions (`wp_ajax_` only; none is registered for visitors).

## Nonces

The page receives every nonce in `window.CrmNextConfig` (also set as `window.TriplanNextConfig`, its earlier name),
built by the renderer (`CrmNext\Core\Renderer\CrmNext::config()`); the server checks it with `check_ajax_referer(<nonce action>, 'nonce')`.

| Config key | Nonce action | Used by |
|---|---|---|
| `nonce` | `triplan_nonce` | every service unless listed below |
| `presenceNonce` | `triplan_record_presence` | record presence |
| `richNonce` | `triplan-rich-editor` | rich-editor members, profile cards and images |
| `historyNonce` | `triplan_object_history` | object history and restore |

A failed nonce check answers `403`: the JSON envelope with a « Session expirée » message, or WordPress's bare
`-1` where the handler lets `check_ajax_referer` stop the request. The client treats both as an expired
session (for a write, a non-JSON answer is also uncertain, see below).

## Envelope

Every response is WordPress's JSON envelope (`wp_send_json_success` / `wp_send_json_error`):

```json
{"success": true, "data": {}}
{"success": false, "data": {"message": "…", "code": "…"}}
```

- `success` is always a boolean. `data.message` is a French sentence meant for the user.
- `data.code` names a machine-readable condition when the client must react to it, for example
  `crm_module_denied` (403, with `data.redirect`) or `record_presence_conflict` (409, with `data.object_id`).
- HTTP status: `200` on success; errors use `400` (invalid request), `403` (access or session), `404`,
  `409` (conflict with another editor or a newer revision), `422` (validation) and `5xx` (server failure).
  `401`/`403` without a message mean an expired session.
- `data.uncertain: true` on an error means the server cannot tell whether the write happened (see below).

## Access guard

Before any handler runs, `CrmAjaxAccess::guard()` (`admin_init`, priority -200) maps the action to CRM module
permissions. An action it does not know is left to its handler. A user who is not admitted to the CRM, or
who holds none of the action's permissions, gets `403` `crm_module_denied`. Record ids sent in the record
fields (Triplan: `lead_id`, `lead_ids`, `contact_id`, `duplicate_id`) are re-checked one by one against the
record's own module. The `CrmNextActionAccess` guard (`admin_init`, -150) then applies the per-record action
permissions of CRM Next. The action map, the record fields and the record kinds are the application's (core
hooks `access.*` and `actions.*`, [crm-next-core.md](crm-next-core.md#php-hooks)). In Triplan's map, the
task, task inbox, comment and rich-editor services and the presence poll need admission only (each checks its
own scope, membership and nonce); other presence and history operations need the record's module; the user
and menu endpoints need `configuration.users` and `configuration.menu-builder`.

## Records: presence, leases and revisions

Two people must not overwrite each other. Every tracked record (a post) has a row in the presence table with
its current owner, a lease and a revision number.

- `triplan_record_presence` (nonce `presenceNonce`), field `token` (the page's editing session, 20–80
  characters `[A-Za-z0-9-]`), operations:
  - `poll`: `ids` (≤ 500 record ids), `renew` (≤ 30 ids whose lease to extend). Answers
    `{records: {<id>: {id, revision, owner_id, owner_name, initials, owned, expires_in}}, cursor, ttl}`.
  - `acquire`, `takeover`, `release`: `object_id`. Answer `{record}` (same shape). `acquire` takes the
    lease when it is free, expired or already the caller's; otherwise the record comes back unchanged with
    `owned: false` and the current owner. `takeover` always takes it; `release` frees it if the caller owns it.
- A lease lasts 45 seconds (`ttl`); the page renews the records it edits on each poll.
- Every guarded write carries `_crm_presence` = `{"<id>": {"token": "…", "revision": n}}`. The server
  refuses (`409 record_presence_conflict`) a write whose token does not own the lease or whose revision is
  not the current one.
- After a write, the response header `X-Triplan-Record-Revisions` (JSON `{"<id>": revision}`) gives the
  new revision of each record written; the client stores it for the next write
  (`CrmNextTransport.read` exposes it as `data.__revisions`). Record reads the application lists send it too
  (Triplan: `get_single_lead`, `get_single_contact`).
- The guarded actions and the request fields that carry their record ids are the application's
  (`presence.actions`, see [PHP hooks](crm-next-core.md#php-hooks)).
- Any change to a tracked record (save, meta, terms, delete), from CRM Next or elsewhere, raises its
  revision, so other pages see it on their next poll.

## Uncertain outcome

A write whose result the client cannot know must never be shown as saved, nor as failed.

**Client.** `CrmNextTransport.read(…, {write: true})` marks the error `uncertain` when the request fails on
the network, the body is not JSON, `success` is not a boolean, the status is `5xx`, or `data.uncertain` is
true. A refusal the server answered under 500 with `success: false` is `confirmed`: nothing was saved; so is a
request the client never sent (no session, another site). The page
then keeps the draft, blocks further writes on that record and asks for a re-read
(« Résultat de l'enregistrement inconnu. Relisez la fiche avant de poursuivre. »). An accepted write
followed by a failed refresh also requires a read before the next save.

**Server.** A handler answers `success: true` only after the write is committed. When it cannot tell (an
exception after a possibly committed step, an external call without an answer), it answers a `5xx` error or
an error with `data.uncertain: true`, and a message telling the user to check before retrying. Writes that
can be retried carry an immutable request id where the service supports one (tasks: `request_key`), so a
retry never applies twice.

## Services

Shared core and generic modules. Operations are sent in `operation`; « default » is used when it is absent.

| Service | Action | Nonce | Operations |
|---|---|---|---|
| Record presence | `triplan_record_presence` | `presenceNonce` | `poll` (default), `acquire`, `takeover`, `release` |
| Object history | `triplan_object_history` | `historyNonce` | `record_list`, `record_version`, `list`, `detail`, `preview`, `restore` |
| Table preferences | `triplan_next_table_preferences` | `nonce` | `save` (layouts arrive in `TriplanNextConfig.prefs`) |
| Workspace preferences | `triplan_next_workspace_preferences` | `nonce` | `read`, `save` (a `patch` of folded sections by kind; `navigation`: the menu; `tabs`: [tab groups](crm-next-core.md#groups-of-open-tabs), `id => {name, color, order, tabs: [keys]}` or `null`) |
| Comments | `triplan_<object>_comments` | `nonce` | list (default), `create`, `delete`, `restore` |
| Rich editor | `triplan_rich_members`, `triplan_rich_profile`, `triplan_rich_image` | `richNonce` | one operation each |
| Comment files (`admin-post.php`, GET `comment_id`, `file`) | `triplan_<object>_comment_file` | `<object>-file-<comment id>` (in the listed file URL) | download |
| Private rich images (`admin-post.php`, GET `image_id`) | `triplan_rich_image` | none: admission and the image's scope | download |
| Media library | `triplan_next_media` (POST only) | `nonce` | `list`, `items`, `save`, `folder`, `folder_move`, `upload`, `drive`, `drive_config_save` |
| Tasks | `triplan_assignments` (fields `id`, `version`, `request_key`, JSON `payload`) | `nonce` | `config`, `list`, `read`, `history`, `lookup`, `type_save`, `create`, `save`, `transition` |
| Task inbox (bell) | `triplan_assignment_inbox` | `nonce` | `list`, `read` |
| Job log (« Mes tâches ») | `get_crm_user_tasks`, `retry_crm_user_task` | `nonce` | one operation each |
| Users | `triplan_next_users` | `nonce` | `context`, `read`, `save`, `action` |
| Users (classic endpoints) | `crm_invite_user`, `crm_save_user_access`, `crm_delete_role`, `crm_archive_user`, `crm_user_password` | `nonce` | one operation each |
| Menus | `crm_menus_list`, `crm_menus_save`, `crm_menus_delete`, `crm_menus_conflicts`, `crm_menus_resolve` | `nonce` | one operation each |
| Personal pages | `triplan_next_personal` | `nonce` | `profile`, `password`, `avatar`, `avatar_delete`, `locale` (+ Triplan's `calendar`, `edition`, `participants`) |
| Profile verification | `crm_profile_request`, `crm_profile_cancel`, `crm_profile_confirm_phone` | `nonce` | one operation each |
| Dashboards (fields `page`, `block`, JSON `filters`, JSON `patch`, `version`, `user_id`) | `triplan_next_dashboards` | `nonce` | `context` (default), `block`, `save_preferences` |
| Calendar (fields `start`, `end`, `scope`, `sources`, `id`, `version`, `request_key`, JSON `payload`) | `crm_next_calendar` | `nonce` | `config` (default), `range`, `event`; POST only: `save`, `delete` |
| Contacts module (fields `id`, `start`, `length`, `search`, `status`, `trash`, `order`, `dir`, JSON `filters`, JSON `patch`, JSON `payload`, `request_key`, `_crm_presence`; a read sends the record's revision header) | `crm_next_contacts` (an application without contacts of its own; Triplan does not register it) | `nonce`; a save, trash or restore holds the record's lease | `config` (default), `list`, `counts`, `read`; POST only: `save`, `create`, `trash`, `restore` |

Triplan-only operations and fields of these actions (presence `evaluation`/`edition` and the poll's
`booking_ids` → `booking_payment`; tasks `edition`, `settings` and
the capacity workflow's `confirm_item`, `apply_item`, `close_item`), the classic Users page's `crm_list_users`,
`crm_update_user_role` and `crm_save_role` (role names, access, menus, former mobile menus and edition team colours) and
Triplan actions called by generic modules (`triplan_business_comments`, `triplan_prestataire_comments`) are
registered by Triplan and are not part of the shared contract. The dashboards' pages, blocks, filters and indicators
are the application's (hooks `dashboards.*`, [crm-next-core.md](crm-next-core.md#php-hooks)); the dashboards
service only checks and stores them.

## Fixed identifiers

These names are part of the protocol or of stored data, so they keep their historical `triplan`/`tp` form in
every project; renaming one needs a data migration in each project. New names use `crm_next`/`CrmNext`.
`scripts/check-crm-next-php.js` fails when a file under `includes/CrmNext/` contains a `triplan` or `tp_`
string that is not listed here; a name ending in `_` or `-` is a prefix and `{…}` stands for a variable part.

Front end and page:

- `TriplanNextConfig`, `X-Triplan-Record-Revisions`, `_crm_presence`, `triplan-next-theme`, `triplan_crm_next_brand`;
- the shell tokens `TRIPLAN_NEXT_{name}`, written `<!--TRIPLAN_NEXT_{name}-->` (`BOOTSTRAP`, `USER_NAME`, `USER_INITIALS`,
  `ENVIRONMENT`, `PAGE_TITLE`, `BRAND_{name}`).

Actions and nonces:

- `triplan_record_presence`, `triplan_object_history`, `triplan_next_table_preferences`,
  `triplan_next_workspace_preferences`, `triplan_{object}_comments`, `triplan_{object}_comment_file`,
  `triplan_rich_members`,
  `triplan_rich_profile`, `triplan_rich_image`, `triplan_next_media`, `triplan_assignments`,
  `triplan_assignment_inbox`, `triplan_next_users`, `triplan_next_personal`, `triplan_next_dashboards`;
- `triplan_nonce`, `triplan-rich-editor`, the Google sign-in nonce `triplan_crm_google_login`, the password page nonces `tp_password_` (`change`, `request`, `reset_<proof hash>`)
  and its reset proof cookie `tp_team_reset_`.

Pages and accounts:

- the CRM page query variable `triplan_crm_page` (`/CRM/<page>`);
- sign-in errors `triplan_account_merged`, `triplan_account_inactive`;
- the global `triplan_crm_wp_assets_page`, set while a two-step verification plugin draws its form, so the
  application lets that plugin's scripts and styles load;
- the WordPress session values `triplan-google-login` and `triplan-second-factor` (Google sign-in).

Storage:

- tables `triplan_record_presence`, `triplan_object_history`, `triplan_assignment_` (`index`, `members`,
  `links`, `events`, `notifications`); options `triplan_record_presence_schema`,
  `triplan_object_history_schema`, `triplan_object_history_error`, `triplan_crm_role_access`,
  `triplan_crm_menus`, `triplan_crm_mobile_menus`, `triplan_crm_custom_roles`, `triplan_crm_role_labels`,
  `triplan_crm_record_actions_v1`, `triplan_assignment_types`, `triplan_crm_next_drive`,
  `triplan_assignments_schema`;
- tasks: the private post type `tp_task` (meta `task_data`, ACF group `group_triplan_task` and field
  `field_triplan_task_data`); the notifications column `edition_id` holds the record a notification opens;
- job log: table `triplan_user_tasks` (option `triplan_user_tasks_schema`), user meta `tp_tasks_refresh_cursor`,
  the scheduled retry `triplan_user_task_retry` (Action Scheduler group `triplan-user-tasks`);
- database lock names `triplan-users-` (`CrmRoles::locked()`: user, role and menu writes), `tp-presence-` (record writes), `tp_create_` (`CrmNext\Core\Lock`: media writes, shared with
  Triplan's creation service), `tp_task_` (task writes) and `tp_user_task_` (job retries);
- user meta `_triplan_user_status`, `_triplan_user_archived_at`, `_triplan_last_login`,
  `_triplan_account_merged_into`, `_triplan_profile_pending_` (email or phone change awaiting confirmation),
  `_triplan_profile_verified_{channel}` (the last confirmed email or phone), `_triplan_profile_attempts_` (email
  links sent), `_triplan_crm_avatar` (profile picture, files in the uploads folder `triplan-crm-avatars`),
  `_triplan_crm_google_sub` (the Google identity linked to an administrator);
- the transients `triplan_user_reset_` (one password reset email per user per minute), `tp_password_fail_`
  (wrong current passwords), `tp_password_ip_` (reset requests per address) and `triplan_crm_wf2fa_` (Wordfence
  two-step challenges).

The modules' other stored names are shared too: the private image post type `crm_rich_image` (meta
`_rich_image` = scope, token, MIME type; files under the private directory's `rich-images/`), comment meta
`_crm_comment_root`, `_crm_comment_reply_to`, `_crm_comment_deleted` and the comment lock names `crm-comment-`; the media
folder taxonomy `crm_media_folder` (term meta `_crm_next_media_order`) and attachment meta `_crm_next_public_media`,
`_crm_next_media_last_update`, `_crm_next_media_request`, `_crm_next_media_sha256`, `_crm_next_media_source`; the
dashboards' user meta `_crm_next_dashboard_v1_{page}` (JSON `{layout?, mobileLayout?, filters?}`, one per account and
dashboard) and their lock names `crm_next_dashboard_`.

Each PR that moves a service into `includes/CrmNext/` adds that service's remaining identifiers here.
