<?php

namespace CrmNext\Modules\Tasks\Jobs;

use CrmNext\Core\Hooks;

/** Persistent, indexed, operator-owned task receipts; no customer payloads. */
final class TaskStore
{
    public const CURRENT = ['queued', 'running', 'retrying'];
    private const VERSION = '1';

    /** The job categories the application records (hook jobs.categories). */
    public static function categories(): array { return Hooks::all('jobs.categories'); }
    public static function boot(): void { add_action('init', [self::class, 'install'], 5); }
    public static function table(): string { global $wpdb; return ($wpdb->prefix ?? 'wp_') . 'triplan_user_tasks'; }
    public static function install(): void
    {
        if (isset($GLOBALS['_wp_stubs']) || get_option('triplan_user_tasks_schema') === self::VERSION) return;
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        $table = self::table();
        $collate = $wpdb->get_charset_collate();
        dbDelta("CREATE TABLE {$table} (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            owner_id bigint(20) unsigned NOT NULL,
            task_key varchar(64) NOT NULL,
            category varchar(20) NOT NULL,
            status varchar(20) NOT NULL,
            payload longtext NOT NULL,
            created_at bigint(20) unsigned NOT NULL,
            updated_at bigint(20) unsigned NOT NULL,
            revision bigint(20) unsigned NOT NULL DEFAULT 1,
            PRIMARY KEY  (id),
            UNIQUE KEY owner_key (owner_id,task_key),
            KEY owner_status (owner_id,status,id),
            KEY owner_category (owner_id,category,id)
        ) {$collate};");
        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($table))) === $table) {
            update_option('triplan_user_tasks_schema', self::VERSION, false);
        }
    }

    public static function create(int $owner, string $category, string $key, array $data): int
    {
        if ($owner < 1 || !in_array($category, self::categories(), true)) return 0;
        $key = hash('sha256', $key);
        $existing = self::byKey($owner, $key);
        if ($existing) return $existing['id'];
        $row = ['owner_id' => $owner, 'task_key' => $key, 'category' => $category,
            'status' => 'queued', 'payload' => wp_json_encode($data), 'created_at' => time(), 'updated_at' => time(), 'revision' => 1];
        if (isset($GLOBALS['_wp_stubs'])) {
            $id = count($GLOBALS['_wp_stubs']['user_tasks'] ?? []) + 1;
            $GLOBALS['_wp_stubs']['user_tasks'][$id] = $row + ['id' => $id];
            return $id;
        }
        global $wpdb;
        self::install();
        if ($wpdb->insert(self::table(), $row) !== false) return (int) $wpdb->insert_id;
        return self::byKey($owner, $key)['id'] ?? 0; // Concurrent same logical task.
    }

    private static function hydrate(?array $row): ?array
    {
        if (!$row) return null;
        foreach (['id', 'owner_id', 'created_at', 'updated_at', 'revision'] as $key) $row[$key] = (int) $row[$key];
        $row['data'] = json_decode($row['payload'], true) ?: [];
        unset($row['payload']);
        return $row;
    }

    private static function byKey(int $owner, string $key): ?array
    {
        if (isset($GLOBALS['_wp_stubs'])) {
            foreach ($GLOBALS['_wp_stubs']['user_tasks'] ?? [] as $row) {
                if ($row['owner_id'] === $owner && $row['task_key'] === $key) return self::hydrate($row);
            }
            return null;
        }
        global $wpdb;
        self::install();
        return self::hydrate($wpdb->get_row($wpdb->prepare('SELECT * FROM ' . self::table() . ' WHERE owner_id=%d AND task_key=%s', $owner, $key), ARRAY_A));
    }

    /** Ownership is part of every public lookup, not a client-side filter. */
    public static function get(int $owner, int $id): ?array
    {
        if (isset($GLOBALS['_wp_stubs'])) {
            $row = $GLOBALS['_wp_stubs']['user_tasks'][$id] ?? null;
            return $row && $row['owner_id'] === $owner ? self::hydrate($row) : null;
        }
        global $wpdb;
        return self::hydrate($wpdb->get_row($wpdb->prepare('SELECT * FROM ' . self::table() . ' WHERE owner_id=%d AND id=%d', $owner, $id), ARRAY_A));
    }

    public static function save(array $row, string $status, array $data): bool
    {
        if (!in_array($status, array_merge(self::CURRENT, ['completed', 'failed', 'cancelled', 'superseded']), true)) return false;
        if ($row['status'] === $status && $row['data'] === $data) return true;
        $changes = ['status' => $status, 'payload' => wp_json_encode($data), 'updated_at' => time(), 'revision' => $row['revision'] + 1];
        if (isset($GLOBALS['_wp_stubs'])) {
            $stored = $GLOBALS['_wp_stubs']['user_tasks'][$row['id']] ?? null;
            if (!$stored || $stored['owner_id'] !== $row['owner_id'] || $stored['revision'] !== $row['revision']) return false;
            $GLOBALS['_wp_stubs']['user_tasks'][$row['id']] = array_merge($stored, $changes);
            return true;
        }
        global $wpdb;
        return $wpdb->update(self::table(), $changes, ['id' => $row['id'], 'owner_id' => $row['owner_id'], 'revision' => $row['revision']]) === 1;
    }

    public static function query(int $owner, string $tab = 'current', string $category = '', int $before = 0, int $limit = 20): array
    {
        $limit = max(1, min(50, $limit));
        if (!in_array($category, self::categories(), true)) $category = '';
        if (isset($GLOBALS['_wp_stubs'])) {
            $rows = array_filter($GLOBALS['_wp_stubs']['user_tasks'] ?? [], static function ($r) use ($owner, $tab, $category, $before) {
                return $r['owner_id'] === $owner && (!$category || $r['category'] === $category)
                    && (!$before || $r['id'] < $before)
                    && ($tab === 'all' || in_array($r['status'], self::CURRENT, true) === ($tab === 'current'));
            });
            krsort($rows);
            return array_map([self::class, 'hydrate'], array_values(array_slice($rows, 0, $limit, true)));
        }
        global $wpdb;
        $where = 'owner_id=%d'; $args = [$owner];
        if ($tab !== 'all') $where .= " AND status " . ($tab === 'current' ? 'IN' : 'NOT IN') . " ('queued','running','retrying')";
        if ($category) { $where .= ' AND category=%s'; $args[] = $category; }
        if ($before > 0) { $where .= ' AND id<%d'; $args[] = $before; }
        $args[] = $limit;
        $rows = $wpdb->get_results($wpdb->prepare('SELECT * FROM ' . self::table() . " WHERE {$where} ORDER BY id DESC LIMIT %d", ...$args), ARRAY_A);
        return array_map([self::class, 'hydrate'], $rows ?: []);
    }

    public static function counts(int $owner): array
    {
        $counts = ['current' => 0, 'history' => 0, 'failed' => 0];
        if (isset($GLOBALS['_wp_stubs'])) {
            foreach ($GLOBALS['_wp_stubs']['user_tasks'] ?? [] as $row) {
                if ($row['owner_id'] !== $owner) continue;
                $counts[in_array($row['status'], self::CURRENT, true) ? 'current' : 'history']++;
                if ($row['status'] === 'failed') $counts['failed']++;
            }
            return $counts;
        }
        global $wpdb;
        $rows = $wpdb->get_results($wpdb->prepare('SELECT status,COUNT(*) AS n FROM ' . self::table() . ' WHERE owner_id=%d GROUP BY status', $owner), ARRAY_A);
        foreach ($rows ?: [] as $row) {
            $counts[in_array($row['status'], self::CURRENT, true) ? 'current' : 'history'] += (int) $row['n'];
            if ($row['status'] === 'failed') $counts['failed'] += (int) $row['n'];
        }
        return $counts;
    }

    public static function selected(int $owner, array $ids): array
    {
        $ids = array_slice(array_values(array_unique(array_filter(array_map('intval', $ids), static fn ($id) => $id > 0))), 0, 200);
        if (!$ids) return [];
        if (isset($GLOBALS['_wp_stubs'])) return array_values(array_filter(array_map(static fn ($id) => self::get($owner, $id), $ids)));
        global $wpdb;
        $marks = implode(',', array_fill(0, count($ids), '%d'));
        $rows = $wpdb->get_results($wpdb->prepare('SELECT * FROM ' . self::table() . " WHERE owner_id=%d AND id IN ({$marks})", $owner, ...$ids), ARRAY_A);
        return array_map([self::class, 'hydrate'], $rows ?: []);
    }
}
