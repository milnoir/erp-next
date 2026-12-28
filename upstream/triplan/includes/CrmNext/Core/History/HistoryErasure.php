<?php

namespace CrmNext\Core\History;

/**
 * The one exception to « history is never deleted »: erasing a person's data (#1903).
 *
 * Every version holds the whole record before and after a change, so erasing the record is not enough.
 * Server code only, without an access check: the caller decides who, which fields and when. Nothing here opens a
 * transaction, and every call can run again: a person editing the record meanwhile writes a new full copy.
 * The erasure itself runs inside HistoryRecorder::unrecorded().
 */
final class HistoryErasure
{
    private const BATCH = 20;

    /** Deletes every version of these records, retired types included. Returns how many. */
    public static function delete(array $objectIds): int
    {
        global $wpdb;
        $deleted = 0;
        foreach (self::ids($objectIds) as $id) {
            $result = $wpdb->query($wpdb->prepare('DELETE FROM ' . HistoryStore::table() . ' WHERE object_id = %d', $id));
            if ($result === false) throw new \RuntimeException('Impossible d’effacer les versions de la fiche.');
            $deleted += (int) $result;
        }
        return $deleted;
    }

    /**
     * Keeps the versions of these records (who, when, which action) and masks what they hold, except what $keep accepts.
     * It receives a path and the version's type: « post:post_status », « meta:start_date », « terms:… », « related:… », or
     * the name of what the application records beside the fields (hook history.snapshot_context), without a colon.
     * Empty values and ACF field references stay: they say nothing about the person. $title replaces the record's name.
     * A masked value is never restorable (RestorePolicy). Returns how many versions changed.
     *
     * @param callable(string, string): bool $keep
     */
    public static function mask(array $objectIds, callable $keep, string $title): int
    {
        global $wpdb;
        if (trim($title) === '') throw new \InvalidArgumentException('Titre de remplacement manquant.');
        $masked = 0;
        foreach (self::ids($objectIds) as $id) {
            $last = 0;
            do {
                $rows = $wpdb->get_results($wpdb->prepare('SELECT id, object_type, object_title, before_json, after_json, changes_json FROM '
                    . HistoryStore::table() . ' WHERE object_id = %d AND id > %d ORDER BY id LIMIT %d', $id, $last, self::BATCH), ARRAY_A);
                if ($wpdb->last_error || !is_array($rows)) throw new \RuntimeException('Historique indisponible.');
                foreach ($rows as $row) {
                    $last = (int) $row['id'];
                    $masked += self::maskVersion($row, $keep, $title) ? 1 : 0;
                }
            } while (count($rows) === self::BATCH);
        }
        return $masked;
    }

    /** Replaces an account's name on every version it wrote, on any record. Returns how many changed. */
    public static function renameActor(int $actorId, string $name): int
    {
        global $wpdb;
        if ($actorId <= 0 || trim($name) === '') throw new \InvalidArgumentException('Compte ou nom de remplacement manquant.');
        $result = $wpdb->query($wpdb->prepare('UPDATE ' . HistoryStore::table() . ' SET actor_name = %s WHERE actor_id = %d AND actor_name <> %s', $name, $actorId, $name));
        if ($result === false) throw new \RuntimeException('Impossible de remplacer le nom de l’auteur.');
        return (int) $result;
    }

    /** Reads the stored text, not HistoryStore::get(): that hides fields another module versions, which are still there. */
    private static function maskVersion(array $row, callable $keep, string $title): bool
    {
        global $wpdb;
        $before = self::snapshot((string) $row['before_json'], (string) $row['object_type'], $keep);
        $after = self::snapshot((string) $row['after_json'], (string) $row['object_type'], $keep);
        $new = ['object_title' => $title, 'before_json' => ObjectSnapshot::json($before), 'after_json' => ObjectSnapshot::json($after),
            // A receipt has no snapshot and an empty list of changes.
            'changes_json' => $before === null && $after === null ? '{}' : ObjectSnapshot::json(ObjectSnapshot::diff($before, $after))];
        if (array_diff_assoc($new, $row) === []) return false;
        if ($wpdb->update(HistoryStore::table(), $new, ['id' => (int) $row['id']]) === false) throw new \RuntimeException('Impossible de masquer une version.');
        return true;
    }

    /** A stored snapshot with its values masked; null when there is none, or when it cannot be read and so not checked. */
    private static function snapshot(string $json, string $type, callable $keep): ?array
    {
        $snapshot = json_decode($json, true);
        if (!is_array($snapshot) || !is_array($snapshot['fields'] ?? null)) return null;
        foreach (array_keys($snapshot) as $name) {
            if (!in_array($name, ['type', 'id', 'fields'], true) && !$keep((string) $name, $type)) unset($snapshot[$name]);
        }
        foreach ($snapshot['fields'] as $path => $value) {
            if (!self::isFieldReference((string) $path, $value) && !$keep((string) $path, $type)) $snapshot['fields'][$path] = self::masked($value);
        }
        return $snapshot;
    }

    private static function masked($value)
    {
        if (is_array($value)) return array_map([self::class, 'masked'], $value);
        return $value === null || $value === '' ? $value : ObjectSnapshot::MASKED;
    }

    /** « meta:_name » => ['field_…'], which ACF stores beside a value. */
    private static function isFieldReference(string $path, $value): bool
    {
        return str_starts_with($path, 'meta:_') && is_array($value)
            && !array_filter($value, static fn($raw) => !is_string($raw) || !preg_match('/^field_\w+$/D', $raw));
    }

    private static function ids(array $objectIds): array
    {
        return array_values(array_unique(array_filter(array_map('intval', $objectIds), static fn($id) => $id > 0)));
    }
}
