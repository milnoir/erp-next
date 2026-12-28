<?php

namespace CrmNext\Core\History;

use CrmNext\Core\App;
use CrmNext\Core\Hooks;

/** One committed snapshot per touched record and request, including metadata-only writes. */
final class HistoryRecorder
{
    private static array $pending = [];
    private static string $requestId = '';
    private static bool $suspended = false;
    private static ?array $actorContext = null;

    public static function boot(): void
    {
        add_action('init', [HistoryStore::class, 'install'], 4);
        add_action('pre_post_update', [self::class, 'touch'], -1000);
        foreach (['wp_trash_post', 'untrash_post', 'before_delete_post'] as $hook) {
            add_action($hook, [self::class, 'beginLifecycle'], -1100);
        }
        add_action('trashed_post', [self::class, 'trashed'], -1000);
        add_action('untrashed_post', [self::class, 'untrashed'], -1000);
        add_action('wp_insert_post', [self::class, 'inserted'], -1000, 3);
        add_action('add_term_relationship', [self::class, 'touch'], -1000);
        add_action('delete_term_relationships', [self::class, 'touch'], -1000);
        foreach (['add_post_metadata', 'update_post_metadata', 'delete_post_metadata'] as $hook) {
            add_filter($hook, [self::class, 'beforeMeta'], -1000, 5);
        }
        foreach (['update_post_meta', 'delete_post_meta'] as $hook) {
            // Also catches update_metadata_by_mid/delete_metadata_by_mid in WordPress editors.
            add_action($hook, [self::class, 'beforeMetaById'], -1000, 3);
        }
        add_action('added_post_meta', [self::class, 'metaAdded'], -1000, 4);
        add_action('updated_post_meta', [self::class, 'metaUpdated'], -1000, 4);
        add_action('deleted_post_meta', [self::class, 'metaDeleted'], -1000, 4);
        add_action('post_updated', [self::class, 'postUpdated'], -1000, 2);
        add_action('deleted_post', [self::class, 'postDeleted'], -1000);
        add_action('added_term_relationship', [self::class, 'termAdded'], -1000, 3);
        add_action('deleted_term_relationships', [self::class, 'termsDeleted'], -1000, 3);
        // Runs after the CRM analytics queue; includes late writes from scheduled jobs.
        add_action('shutdown', [self::class, 'flush'], PHP_INT_MAX);
        HistoryAdmin::boot();
    }

    public static function context(): array
    {
        if (self::$actorContext !== null) return self::$actorContext;
        if (self::$requestId === '') self::$requestId = wp_generate_uuid4();
        $user = wp_get_current_user();
        $source = 'website';
        if (defined('WP_CLI') && WP_CLI) $source = 'cli';
        elseif (function_exists('wp_doing_cron') && wp_doing_cron()) $source = 'cron';
        elseif (defined('REST_REQUEST') && REST_REQUEST) $source = 'rest';
        elseif (function_exists('wp_doing_ajax') && wp_doing_ajax()) {
            $source = 'ajax:' . substr(sanitize_key((string) ($_REQUEST['action'] ?? '')), 0, 85);
        } elseif (is_admin()) $source = 'wp-admin';
        return [
            'actor_id' => get_current_user_id(),
            'actor_name' => get_current_user_id() ? (string) ($user->display_name ?? ('Utilisateur #' . get_current_user_id())) : 'Système / visiteur',
            'source' => $source, 'request_id' => self::$requestId,
        ];
    }

    /** Server-owned queue attribution only; this never changes authorization. */
    public static function withActor(int $actorId, string $source, callable $callback)
    {
        if ($actorId <= 0) throw new \InvalidArgumentException('Utilisateur de la tâche invalide.');
        self::flush();
        $previous = self::$actorContext;
        $context = self::context();
        $user = new \WP_User($actorId);
        self::$actorContext = array_replace($context, [
            'actor_id' => $actorId,
            'actor_name' => (string) ($user->display_name ?: 'Utilisateur #' . $actorId),
            'source' => substr($source, 0, 100),
        ]);
        try { return $callback(); }
        finally {
            try { self::flush(); }
            finally { self::$actorContext = $previous; }
        }
    }

    /** Flush earlier edits so a delete + restore in one request cannot disappear. */
    public static function beginLifecycle($id): void
    {
        $id = (int) $id;
        if (self::$suspended) return;
        if (isset(self::$pending[$id])) {
            $entry = self::$pending[$id];
            unset(self::$pending[$id]);
            $prior = [$id => $entry];
            self::linkedChanges($prior);
            self::flushEntry($id, $entry);
        }
        self::touch($id);
    }

    public static function trashed($id): void { self::completeLifecycle((int) $id, 'trashed'); }
    public static function untrashed($id): void { self::completeLifecycle((int) $id, 'untrashed'); }

    /** Successful WordPress lifecycle hooks persist before later workers or shutdown. */
    private static function completeLifecycle(int $id, string $action): void
    {
        if (self::$suspended || !isset(self::$pending[$id])) return;
        $entry = self::$pending[$id];
        try {
            $after = ObjectSnapshot::capture($id);
            $oldStatus = $entry['before']['fields']['post:post_status'] ?? '';
            $newStatus = $after['fields']['post:post_status'] ?? '';
            $confirmed = $action === 'deleted' ? ($entry['before'] !== null && $after === null)
                : ($after !== null && ($action === 'trashed' ? $oldStatus !== 'trash' && $newStatus === 'trash' : $oldStatus === 'trash' && $newStatus !== 'trash'));
            if (!$confirmed) return;
            HistoryStore::append($entry['before'], $after, $entry['context'], $action);
            unset(self::$pending[$id]);
        } catch (\Throwable $error) {
            // Keep the pending entry for the normal shutdown retry.
            self::failure($id);
        }
    }

    public static function touch($id): void
    {
        $id = (int) $id;
        if (self::$suspended || $id <= 0 || isset(self::$pending[$id])) return;
        if (!ObjectSnapshot::tracked((string) get_post_type($id))) return;
        // Imports remain bounded without writing a snapshot for every ACF subfield.
        if (count(self::$pending) >= 100) self::flush();
        try {
            $before = ObjectSnapshot::capture($id);
            if ($before) self::$pending[$id] = ['before' => $before, 'expected' => $before, 'context' => self::context()];
        } catch (\Throwable $error) {
            self::failure($id);
        }
    }

    public static function beforeMeta($check, $id, $key, $value = null, $extra = null)
    {
        if ($check !== null || !ObjectSnapshot::includeMeta((string) $key)) return $check;
        if (current_filter() === 'delete_post_metadata' && $extra) {
            // WordPress permits delete_metadata('post', 0, key, value, true).
            global $wpdb;
            foreach ($wpdb->get_col($wpdb->prepare("SELECT DISTINCT post_id FROM {$wpdb->postmeta} WHERE meta_key = %s", $key)) as $postId) {
                self::touch((int) $postId);
            }
        } else {
            self::touch((int) $id);
        }
        return $check;
    }

    public static function inserted($id, $post, $update): void
    {
        if (self::$suspended || $update || !ObjectSnapshot::tracked((string) $post->post_type)) return;
        // The insert hook follows initial taxonomy/meta writes: creation has no earlier state.
        try {
            self::$pending[(int) $id] = ['before' => null, 'expected' => ObjectSnapshot::capture((int) $id), 'context' => self::context()];
        } catch (\Throwable $error) { self::failure((int) $id); }
    }

    public static function flush(): void
    {
        if (self::$suspended) return;
        $pending = self::$pending;
        self::$pending = [];
        self::linkedChanges($pending);
        foreach ($pending as $id => $entry) {
            self::flushEntry((int) $id, $entry);
        }
    }

    private static function flushEntry(int $id, array $entry): void
    {
        try {
            $after = ObjectSnapshot::capture($id);
            $expected = $entry['expected'] ? ObjectSnapshot::recordOnly(ObjectSnapshot::context($entry['expected'])) : null;
            if ($expected) ksort($expected['fields']);
            // A request snapshot must not attribute another writer's changes to this actor.
            // Retain the observed state but explicitly label overlapping/unobserved writes.
            $action = $after !== $expected && $after !== $entry['before'] ? 'concurrent' : '';
            HistoryStore::append($entry['before'], $after, $entry['context'], $action);
        } catch (\Throwable $error) {
            self::failure($id);
        }
    }

    public static function beforeMetaById($metaIds, $id, $key): void
    {
        if (ObjectSnapshot::includeMeta((string) $key)) self::touch((int) $id);
    }

    private static function raw($value): string
    {
        return ObjectSnapshot::redact((string) maybe_serialize($value));
    }

    /** Records whose revisions show a pending record change with it (hook history.linked_changes: callable(array &$pending)). */
    private static function linkedChanges(array &$pending): void
    {
        foreach (Hooks::all('history.linked_changes') as $linked) $linked($pending);
    }

    public static function metaAdded($metaId, $id, $key, $value): void
    {
        if (isset(self::$pending[$id]) && ObjectSnapshot::includeMeta((string) $key)) {
            self::$pending[$id]['expected']['fields']['meta:' . $key][] = self::raw($value);
        }
    }

    public static function metaUpdated($metaId, $id, $key, $value): void
    {
        if (isset(self::$pending[$id]) && ObjectSnapshot::includeMeta((string) $key)) {
            // The normal CRM/ACF field contract has one row per key. Multi-row partial
            // updates that cannot be attributed precisely receive the concurrent label.
            $count = count(self::$pending[$id]['expected']['fields']['meta:' . $key] ?? [null]);
            self::$pending[$id]['expected']['fields']['meta:' . $key] = array_fill(0, max(1, $count), self::raw($value));
        }
    }

    public static function metaDeleted($metaIds, $id, $key, $value): void
    {
        if (!isset(self::$pending[$id]) || !ObjectSnapshot::includeMeta((string) $key)) return;
        $path = 'meta:' . $key;
        $values = self::$pending[$id]['expected']['fields'][$path] ?? [];
        if (count((array) $metaIds) >= count($values)) unset(self::$pending[$id]['expected']['fields'][$path]);
        else {
            $values = array_values(array_filter($values, static fn($raw) => $raw !== self::raw($value)));
            if ($values) self::$pending[$id]['expected']['fields'][$path] = $values;
            else unset(self::$pending[$id]['expected']['fields'][$path]);
        }
    }

    public static function postUpdated($id, $post): void
    {
        if (!isset(self::$pending[$id])) return;
        foreach (self::$pending[$id]['expected']['fields'] as $path => $value) {
            if (str_starts_with($path, 'post:')) {
                $key = substr($path, 5);
                if (isset($post->$key)) self::$pending[$id]['expected']['fields'][$path] = (string) $post->$key;
            }
        }
    }

    public static function postDeleted($id): void
    {
        if (isset(self::$pending[$id])) self::$pending[$id]['expected'] = null;
        self::completeLifecycle((int) $id, 'deleted');
    }

    public static function termAdded($id, $ttId, $taxonomy): void
    {
        if (!isset(self::$pending[$id])) return;
        $path = 'terms:' . $taxonomy;
        $values = self::$pending[$id]['expected']['fields'][$path] ?? [];
        $values[] = (int) $ttId; $values = array_values(array_unique($values)); sort($values);
        self::$pending[$id]['expected']['fields'][$path] = $values;
    }

    public static function termsDeleted($id, $ttIds, $taxonomy): void
    {
        if (!isset(self::$pending[$id])) return;
        $path = 'terms:' . $taxonomy;
        $values = array_values(array_diff(self::$pending[$id]['expected']['fields'][$path] ?? [], array_map('intval', (array) $ttIds)));
        if ($values) self::$pending[$id]['expected']['fields'][$path] = $values;
        else unset(self::$pending[$id]['expected']['fields'][$path]);
    }

    /**
     * Runs $callback without recording any version, for a person's data being erased (HistoryErasure). Earlier edits are
     * recorded first; otherwise they would be at the end of the request, with their full copy. This request only.
     */
    public static function unrecorded(callable $callback)
    {
        self::flush();
        $previous = self::$suspended;
        self::$suspended = true;
        try { return $callback(); }
        finally { self::$suspended = $previous; }
    }

    public static function suspend(bool $value): void
    {
        self::$suspended = $value;
    }

    public static function failure(int $id): void
    {
        update_option('triplan_object_history_error', ['object_id' => $id, 'time' => gmdate('c')], false);
        error_log(App::name() . ': object history capture failed for object ' . $id);
    }
}
