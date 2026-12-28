<?php

namespace CrmNext\Core\History;

use CrmNext\Core\Hooks;

/** Raw storage snapshots, independent of ACF's formatted values and caches. */
final class ObjectSnapshot
{
    /** Stands for a value that is not kept; RestorePolicy refuses to write it back. */
    public const MASKED = '[Valeur confidentielle masquée]';

    /** The record types with history and presence (hook records.types: callable(): post type => label). */
    public static function types(): array
    {
        $types = Hooks::get('records.types');
        return $types ? $types() : [];
    }

    public static function tracked(string $type): bool
    {
        return isset(self::types()[$type]);
    }

    /** Adds the application's read-only context to a snapshot (hook history.snapshot_context). */
    public static function context(array $snapshot): array
    {
        foreach (Hooks::all('history.snapshot_context') as $context) $snapshot = $context($snapshot);
        return $snapshot;
    }

    /** Removes what another module versions or corrects itself (hook history.record_filters). */
    public static function recordOnly(?array $snapshot): ?array
    {
        foreach (Hooks::all('history.record_filters') as $filter) $snapshot = $filter($snapshot);
        return $snapshot;
    }

    /** $unfiltered keeps the fields history.record_filters would remove. */
    public static function capture(int $id, bool $unfiltered = false): ?array
    {
        global $wpdb;
        $post = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE ID = %d", $id), ARRAY_A);
        self::checkRead();
        if (!$post || !self::tracked($post['post_type'])) {
            return null;
        }
        $fields = [];
        foreach (['post_title', 'post_content', 'post_excerpt', 'post_status', 'post_name', 'post_parent', 'post_author', 'menu_order', 'post_date', 'post_date_gmt', 'comment_status', 'ping_status'] as $key) {
            $fields['post:' . $key] = (string) $post[$key];
        }
        $metadata = $wpdb->get_results($wpdb->prepare(
            "SELECT meta_key, meta_value FROM {$wpdb->postmeta} WHERE post_id = %d ORDER BY meta_id", $id
        ), ARRAY_A);
        self::checkRead();
        foreach ($metadata as $row) {
            if (self::includeMeta($row['meta_key'])) {
                // Keep SQL NULL, serialized strings and duplicate metadata rows intact.
                $fields['meta:' . $row['meta_key']][] = $row['meta_value'] === null
                    ? null : self::redact($row['meta_value']);
            }
        }
        $terms = $wpdb->get_results($wpdb->prepare(
            "SELECT tt.taxonomy, tt.term_taxonomy_id FROM {$wpdb->term_relationships} r
             INNER JOIN {$wpdb->term_taxonomy} tt ON tt.term_taxonomy_id = r.term_taxonomy_id
             WHERE r.object_id = %d ORDER BY tt.taxonomy, tt.term_taxonomy_id", $id
        ), ARRAY_A);
        self::checkRead();
        foreach ($terms as $term) {
            $fields['terms:' . $term['taxonomy']][] = (int) $term['term_taxonomy_id'];
        }
        ksort($fields);
        $snapshot = self::context(['type' => $post['post_type'], 'id' => $id, 'fields' => $fields]);
        return $unfiltered ? $snapshot : self::recordOnly($snapshot);
    }

    private static function checkRead(): void
    {
        global $wpdb;
        if ($wpdb->last_error) throw new \RuntimeException('Impossible de lire la fiche pour son historique.');
    }

    public static function includeMeta(string $key): bool
    {
        // ACF field references remain in snapshots so repeater restoration is lossless.
        return !in_array($key, ['_edit_lock', '_edit_last'], true)
            && !preg_match('/(?:secret|token|password|passwd|nonce|authorization|api[_-]?key|session|cookie|signature)/i', $key);
    }

    public static function redact(string $value): string
    {
        // Serialized/JSON compound values can contain credentials under nested keys.
        // Omit the whole value instead of creating a restorable, corrupted serialization.
        return preg_match('/["\'](?:[^"\']*(?:secret|token|password|nonce|authorization|api_key|cookie|signature)[^"\']*)["\']\s*(?:;|:)/i', $value)
            ? self::MASKED : $value;
    }

    public static function hash(?array $snapshot): string
    {
        return hash('sha256', self::json($snapshot));
    }

    public static function json($value): string
    {
        $encoded = wp_json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if (!is_string($encoded)) {
            throw new \RuntimeException('Impossible d’encoder la version.');
        }
        return $encoded;
    }

    public static function diff(?array $before, ?array $after): array
    {
        $left = $before['fields'] ?? [];
        $right = $after['fields'] ?? [];
        $keys = array_unique(array_merge(array_keys($left), array_keys($right)));
        sort($keys);
        $changes = [];
        foreach ($keys as $key) {
            $old = $left[$key] ?? null;
            $new = $right[$key] ?? null;
            if ($old !== $new) {
                $changes[$key] = ['before' => $old, 'after' => $new];
            }
        }
        return $changes;
    }
}
