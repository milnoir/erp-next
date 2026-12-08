<?php

namespace CrmNext\Core\Presence;

use CrmNext\Core\Access\Permissions;
use CrmNext\Core\App;
use CrmNext\Core\History\ObjectSnapshot;
use CrmNext\Core\Hooks;

/**
 * Editor leases, write guards and revision publication for the application's records. The guarded
 * actions, record rules and related records come from the application (docs/crm-next-core.md#php-hooks).
 */
final class RecordPresence
{
    /** Response header carrying the saved or read records' revisions (record id => revision). */
    public const REVISIONS_HEADER = 'X-Triplan-Record-Revisions';
    private static array $changed = [];
    private static array $writing = [];

    /** Target IDs are resolved before existing handlers make any changes (hook presence.actions: action => [request fields]). */
    public static function actions(): array
    {
        return array_merge(...Hooks::all('presence.actions'));
    }

    public static function boot(): void
    {
        add_action('init', [PresenceStore::class, 'install'], 5);
        add_action('wp_ajax_triplan_record_presence', [self::class, 'handle']);
        foreach (array_keys(self::actions()) as $action) {
            add_action('wp_ajax_' . $action, [self::class, 'guard'], -100);
            add_action('admin_post_' . $action, [self::class, 'guard'], -100);
        }
        // Record reads that announce their revision (hook presence.revision_reads: action => id field).
        foreach (array_merge(...Hooks::all('presence.revision_reads')) as $action => $field) {
            add_action('wp_ajax_' . $action, static function () use ($field) {
                $id = absint($_REQUEST[$field] ?? 0);
                if ($id && !headers_sent()) header(self::REVISIONS_HEADER . ': ' . wp_json_encode([$id => (int) PresenceStore::row($id)['revision']]));
            }, -100);
        }
        foreach (['save_post', 'before_delete_post', 'set_object_terms'] as $hook) add_action($hook, [self::class, 'changed'], 100);
        // Internal markers are not record content (hook presence.ignored_meta adds the application's).
        foreach (['added_post_meta', 'updated_post_meta', 'deleted_post_meta'] as $hook) {
            add_action($hook, static function ($metaId, $id, $key) {
                if (!in_array($key, self::ignoredMeta(), true)) self::changed($id);
            }, 100, 3);
        }
        // WordPress flushes output buffers at shutdown priority 1. Publish first so
        // successful AJAX responses still receive their exact saved revision header.
        add_action('shutdown', [self::class, 'flush'], 0);
        register_shutdown_function([PresenceStore::class, 'unlockAll']);
    }

    private static function ignoredMeta(): array
    {
        return array_merge(['_edit_lock', '_edit_last'], Hooks::all('presence.ignored_meta'));
    }

    /** The first presence.can_edit rule that answers (true or false) decides; otherwise the edit_post capability. */
    public static function canEdit(int $id): bool
    {
        $type = (string) get_post_type($id);
        if (!ObjectSnapshot::tracked($type)) return false;
        foreach (Hooks::all('presence.can_edit') as $rule) {
            $allowed = $rule($type, $id);
            if ($allowed !== null) return (bool) $allowed;
        }
        return current_user_can('edit_post', $id);
    }

    public static function changed($id): void
    {
        $id = (int) $id;
        if ($id > 0 && ObjectSnapshot::tracked((string) get_post_type($id))) self::$changed[$id] = true;
    }

    public static function flush(): void
    {
        if (!self::$changed) return;
        try {
            // Records whose view shows a changed record change with it (hook presence.related).
            foreach (Hooks::all('presence.related') as $related) {
                foreach ($related(array_keys(self::$changed)) as $relatedId) self::$changed[(int) $relatedId] = true;
            }
            PresenceStore::publish(array_keys(self::$changed));
            self::$changed = [];
            if (self::$writing && !headers_sent()) {
                $versions = [];
                foreach (PresenceStore::rows(array_keys(self::$writing)) as $id => $row) $versions[$id] = (int) $row['revision'];
                header(self::REVISIONS_HEADER . ': ' . wp_json_encode($versions));
            }
        } catch (\Throwable $error) { App::log('Record presence change publication failed.'); }
    }

    /**
     * The records an action writes: a presence.target_resolvers answer (an array) replaces the rule; otherwise
     * presence.target_sources ids, then the action's request fields, then presence.target_expanders, sorted.
     */
    public static function targetIds(string $action, array $input): array
    {
        foreach (Hooks::all('presence.target_resolvers') as $resolve) {
            $resolved = $resolve($action, $input);
            if (is_array($resolved)) return $resolved;
        }
        $ids = [];
        foreach (Hooks::all('presence.target_sources') as $source) {
            foreach ($source($action, $input) as $id) $ids[] = (int) $id;
        }
        foreach (self::actions()[$action] ?? [] as $field) {
            $raw = $input[$field] ?? [];
            if (is_string($raw)) $raw = json_decode(wp_unslash($raw), true) ?? preg_split('/[\s,]+/', $raw);
            foreach ((array) $raw as $id) if (is_scalar($id) && (int) $id > 0) $ids[] = (int) $id;
        }
        foreach (Hooks::all('presence.target_expanders') as $expand) $ids = $expand($action, $input, $ids);
        $ids = array_values(array_unique($ids)); sort($ids, SORT_NUMERIC);
        return $ids;
    }

    public static function guard(): void
    {
        $action = sanitize_key((string) ($_REQUEST['action'] ?? ''));
        try {
            $ids = self::targetIds($action, $_POST);
            if (!$ids) return;
            $claims = json_decode(wp_unslash((string) ($_POST['_crm_presence'] ?? '{}')), true);
            foreach ($ids as $id) {
                if (!self::canEdit($id)) continue; // The existing endpoint remains responsible for its stricter permission rules.
                $claim = is_array($claims) && is_array($claims[$id] ?? null) ? $claims[$id] : [];
                PresenceStore::assertWritable($id, get_current_user_id(), (string) ($claim['token'] ?? ''), isset($claim['revision']) ? (int) $claim['revision'] : null);
                self::$writing[$id] = true;
            }
            // Keep JSON buffered until the shutdown publication can stamp its exact saved revision.
            if (self::$writing && !headers_sent()) ob_start();
            if (!wp_doing_ajax()) {
                $user = get_current_user_id();
                register_shutdown_function(static function () use ($claims, $ids, $user) {
                    foreach ($ids as $id) if (!empty($claims[$id]['token'])) {
                        try { PresenceStore::lease($id, $user, (string) $claims[$id]['token'], 'release'); } catch (\Throwable $error) { /* Lease expiry remains the fallback. */ }
                    }
                });
            }
        } catch (\Throwable $error) {
            PresenceStore::unlockAll();
            $data = ['code' => 'record_presence_conflict', 'object_id' => $id ?? 0, 'message' => $error->getMessage()];
            if (wp_doing_ajax()) wp_send_json_error($data, 409);
            else wp_die(esc_html($data['message']), 'Modification impossible', ['response' => 409, 'back_link' => true]);
        }
    }

    public static function publicRow(array $row, int $user, string $token): array
    {
        $active = (int) $row['expires_at'] > time() && (int) $row['owner_id'] > 0;
        $owner = $active ? get_user_by('id', (int) $row['owner_id']) : false;
        $name = $owner ? trim((string) $owner->display_name) : '';
        $parts = preg_split('/\s+/u', $name, -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $initials = $parts ? mb_substr($parts[0], 0, 1) . (count($parts) > 1 ? mb_substr(end($parts), 0, 1) : '') : '';
        return ['id' => (int) $row['object_id'], 'revision' => (int) $row['revision'],
            'owner_id' => $active ? (int) $row['owner_id'] : 0, 'owner_name' => $name,
            'initials' => mb_strtoupper($initials ?: ($active ? '?' : '')), 'owned' => PresenceStore::owns($row, $user, $token),
            'expires_in' => $active ? max(0, (int) $row['expires_at'] - time()) : 0];
    }

    /**
     * Presence endpoint. Roles: administrator and presence.roles. A presence.reads operation is named after
     * its post type and receives (id, revision) once the type and canEdit are checked. Each presence.poll
     * callable runs before the poll's own validation (it may throw \InvalidArgumentException) and returns
     * null or a callable that completes the poll payload.
     */
    public static function handle(): void
    {
        if (!Permissions::currentUserHasAnyRole(array_merge(['administrator'], Hooks::all('presence.roles')))) {
            wp_send_json_error(['message' => 'Accès refusé.'], 403); return;
        }
        if (!check_ajax_referer('triplan_record_presence', 'nonce', false)) {
            wp_send_json_error(['message' => 'Session expirée. Rechargez la page.'], 403); return;
        }
        nocache_headers();
        try {
            $operation = sanitize_key((string) ($_POST['operation'] ?? 'poll'));
            $token = (string) ($_POST['token'] ?? '');
            if (!preg_match('/^[a-zA-Z0-9-]{20,80}$/D', $token)) throw new \InvalidArgumentException('Session de modification invalide.');
            $user = get_current_user_id();
            $reads = array_merge(...Hooks::all('presence.reads'));
            if (isset($reads[$operation])) {
                $id = absint($_POST['object_id'] ?? 0);
                if (get_post_type($id) !== $operation || !self::canEdit($id)) { wp_send_json_error(['message' => 'Accès refusé.'], 403); return; }
                $revision = (int) PresenceStore::row($id)['revision'];
                $reads[$operation]($id, $revision); return;
            }
            if ($operation !== 'poll') {
                if (!in_array($operation, ['acquire', 'takeover', 'release'], true)) throw new \InvalidArgumentException('Action inconnue.');
                $id = absint($_POST['object_id'] ?? 0);
                if (!self::canEdit($id)) { wp_send_json_error(['message' => 'Vous ne pouvez pas modifier cette fiche.'], 403); return; }
                $row = PresenceStore::lease($id, $user, $token, $operation);
                wp_send_json_success(['record' => self::publicRow($row, $user, $token)]); return;
            }
            $ids = json_decode(wp_unslash((string) ($_POST['ids'] ?? '[]')), true);
            $renew = json_decode(wp_unslash((string) ($_POST['renew'] ?? '[]')), true);
            $completions = [];
            foreach (Hooks::all('presence.poll') as $prepare) $completions[] = $prepare($user);
            if (!is_array($ids) || !is_array($renew) || count($ids) > 500 || count($renew) > 30) throw new \InvalidArgumentException('Trop de fiches dans la requête.');
            foreach ($renew as $id) if (self::canEdit((int) $id)) PresenceStore::lease((int) $id, $user, $token, 'renew');
            $ids = array_values(array_unique(array_map('absint', array_merge($ids, $renew))));
            $records = [];
            foreach (PresenceStore::rows($ids) as $id => $row) {
                if ($id) $records[$id] = self::publicRow($row, $user, $token);
            }
            $payload = ['records' => (object) $records, 'cursor' => (int) PresenceStore::row(0)['revision'], 'ttl' => PresenceStore::TTL];
            foreach ($completions as $complete) if ($complete) $payload = $complete($payload);
            wp_send_json_success($payload);
        } catch (\InvalidArgumentException $error) {
            wp_send_json_error(['message' => $error->getMessage()], 400);
        } catch (\Throwable $error) {
            wp_send_json_error(['message' => 'La présence des éditeurs est indisponible. Réessayez.'], 503);
        }
    }
}
