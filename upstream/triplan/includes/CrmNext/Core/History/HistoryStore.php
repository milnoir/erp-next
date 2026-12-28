<?php

namespace CrmNext\Core\History;

use CrmNext\Core\Hooks;

/** Append-only application API; history has no update, delete or automatic pruning. HistoryErasure is the one exception. */
final class HistoryStore
{
    private const VERSION = '1';
    private const OPTION = 'triplan_object_history_schema';

    /**
     * Types whose old versions stay as immutable evidence but are neither listed, shown nor restored
     * (hook history.retired_types: type => ['restore' => message, 'detail' => message]).
     */
    public static function retired(): array
    {
        return array_merge(...Hooks::all('history.retired_types'));
    }

    /** Title of a version whose record has none (hook history.untitled: callable(id): string). */
    public static function untitled(int $id): string
    {
        $untitled = Hooks::get('history.untitled');
        return $untitled ? (string) $untitled($id) : '#' . $id;
    }

    public static function table(): string
    {
        global $wpdb;
        return $wpdb->prefix . 'triplan_object_history';
    }

    public static function install(): void
    {
        global $wpdb;
        if (get_option(self::OPTION) === self::VERSION) {
            return;
        }
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        $table = self::table();
        $collation = $wpdb->get_charset_collate();
        dbDelta("CREATE TABLE $table (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            object_id bigint(20) unsigned NOT NULL,
            object_type varchar(32) NOT NULL,
            object_title text NOT NULL,
            action varchar(20) NOT NULL,
            actor_id bigint(20) unsigned NOT NULL DEFAULT 0,
            actor_name varchar(250) NOT NULL,
            source varchar(100) NOT NULL,
            request_id varchar(36) NOT NULL,
            created_at datetime NOT NULL,
            restored_from bigint(20) unsigned NOT NULL DEFAULT 0,
            before_json longtext NOT NULL,
            after_json longtext NOT NULL,
            changes_json longtext NOT NULL,
            PRIMARY KEY  (id),
            KEY object_history (object_id, id),
            KEY type_history (object_type, id),
            KEY actor_history (actor_id, id),
            KEY request_history (request_id)
        ) ENGINE=InnoDB $collation;");
        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($table))) === $table) {
            update_option(self::OPTION, self::VERSION, false);
        }
    }

    public static function append(?array $before, ?array $after, array $context, string $action = '', int $restoredFrom = 0): int
    {
        global $wpdb;
        $before = ObjectSnapshot::recordOnly($before);
        $after = ObjectSnapshot::recordOnly($after);
        $object = $after ?? $before;
        if (!$object || ($before !== null && $after !== null && !ObjectSnapshot::diff($before, $after) && !$restoredFrom)) {
            return 0;
        }
        $action = $action ?: ($before === null ? 'created' : ($after === null ? 'deleted' : 'updated'));
        if ($action === 'updated') {
            $oldStatus = $before['fields']['post:post_status'] ?? '';
            $newStatus = $after['fields']['post:post_status'] ?? '';
            if ($oldStatus !== $newStatus && $newStatus === 'trash') $action = 'trashed';
            if ($oldStatus === 'trash' && $newStatus !== 'trash') $action = 'untrashed';
        }
        $row = [
            'object_id' => $object['id'], 'object_type' => $object['type'],
            'object_title' => $object['fields']['post:post_title'] ?? (isset(self::retired()[$object['type']]) ? self::untitled((int) $object['id']) : ''), 'action' => $action,
            'actor_id' => (int) $context['actor_id'], 'actor_name' => (string) $context['actor_name'],
            'source' => (string) $context['source'], 'request_id' => (string) $context['request_id'],
            'created_at' => gmdate('Y-m-d H:i:s'), 'restored_from' => $restoredFrom,
            'before_json' => ObjectSnapshot::json($before), 'after_json' => ObjectSnapshot::json($after),
            'changes_json' => ObjectSnapshot::json(ObjectSnapshot::diff($before, $after)),
        ];
        if ($wpdb->insert(self::table(), $row) === false) {
            throw new \RuntimeException('Impossible d’enregistrer la version.');
        }
        return (int) $wpdb->insert_id;
    }

    public static function get(int $id): array
    {
        global $wpdb;
        $row = $wpdb->get_row($wpdb->prepare('SELECT * FROM ' . self::table() . ' WHERE id = %d', $id), ARRAY_A);
        if (!$row) throw new \InvalidArgumentException('Version introuvable.');
        foreach (['before', 'after', 'changes'] as $key) {
            $row[$key] = json_decode($row[$key . '_json'], true, 512, JSON_THROW_ON_ERROR);
            unset($row[$key . '_json']);
        }
        $row['before'] = ObjectSnapshot::recordOnly($row['before']);
        $row['after'] = ObjectSnapshot::recordOnly($row['after']);
        $row['changes'] = ObjectSnapshot::diff($row['before'], $row['after']);
        return $row;
    }

    public static function recent(array $filters): array
    {
        global $wpdb;
        // Retired snapshots remain immutable evidence; they are not listed.
        $where = []; $args = [];
        foreach (array_keys(self::retired()) as $type) { $where[] = 'object_type <> %s'; $args[] = $type; }
        foreach (['object_id', 'actor_id'] as $key) {
            if (!empty($filters[$key])) { $where[] = "$key = %d"; $args[] = (int) $filters[$key]; }
        }
        if (!empty($filters['object_type'])) { $where[] = 'object_type = %s'; $args[] = $filters['object_type']; }
        $action = (string) ($filters['event_action'] ?? '');
        if ($action === 'lifecycle') {
            $where[] = "action IN ('trashed', 'untrashed', 'deleted', 'restored', 'trash_receipt', 'restore_receipt')";
        } elseif (in_array($action, ['trashed', 'untrashed'], true)) {
            $where[] = 'action IN (%s, %s)';
            $args[] = $action; $args[] = $action === 'trashed' ? 'trash_receipt' : 'restore_receipt';
        } elseif ($action !== '') {
            if (!in_array($action, ['created', 'updated', 'concurrent', 'trashed', 'untrashed', 'deleted', 'restored'], true)) {
                throw new \InvalidArgumentException('Filtre d’action invalide.');
            }
            $where[] = 'action = %s'; $args[] = $action;
        }
        if (!empty($filters['cursor'])) { $where[] = 'id < %d'; $args[] = (int) $filters['cursor']; }
        $args[] = 31;
        $sql = 'SELECT id, object_id, object_type, object_title, action, actor_id, actor_name, source, request_id, created_at, restored_from, changes_json FROM '
            . self::table() . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY id DESC LIMIT %d';
        $rows = $wpdb->get_results($wpdb->prepare($sql, ...$args), ARRAY_A);
        if ($wpdb->last_error) throw new \RuntimeException('Historique indisponible.');
        $more = count($rows) > 30;
        $rows = array_slice($rows, 0, 30);
        foreach ($rows as &$row) {
            $row['changed_count'] = RecordRevision::changedCount(json_decode($row['changes_json'], true, 512, JSON_THROW_ON_ERROR), $row['object_type']);
            unset($row['changes_json']);
        }
        unset($row);
        return ['items' => $rows, 'cursor' => $more ? (int) end($rows)['id'] : null];
    }
}
