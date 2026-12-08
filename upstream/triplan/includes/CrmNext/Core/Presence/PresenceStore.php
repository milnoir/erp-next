<?php

namespace CrmNext\Core\Presence;

/** Expiring editor leases and monotonic change cursors. No post metadata is written. */
final class PresenceStore
{
    public const TTL = 45;
    private static array $held = [];

    public static function table(): string { global $wpdb; return $wpdb->prefix . 'triplan_record_presence'; }

    public static function install(): void
    {
        if (get_option('triplan_record_presence_schema') === '1') return;
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        $table = self::table();
        $charset = $wpdb->get_charset_collate();
        dbDelta("CREATE TABLE $table (
            object_id bigint(20) unsigned NOT NULL,
            owner_id bigint(20) unsigned NOT NULL DEFAULT 0,
            token_hash varchar(64) NOT NULL DEFAULT '',
            expires_at bigint(20) unsigned NOT NULL DEFAULT 0,
            revision bigint(20) unsigned NOT NULL DEFAULT 0,
            PRIMARY KEY  (object_id),
            KEY active_leases (expires_at)
        ) ENGINE=InnoDB $charset;");
        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($table))) === $table) {
            update_option('triplan_record_presence_schema', '1', false);
        }
    }

    public static function lock(int $id): void
    {
        if (isset(self::$held[$id])) return;
        global $wpdb;
        $name = 'tp-presence-' . substr(hash('sha256', $wpdb->prefix . ':' . $id), 0, 45);
        if ((int) $wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 3)', $name)) !== 1) {
            throw new \RuntimeException('Cette fiche est en cours d’enregistrement. Réessayez.', 409);
        }
        self::$held[$id] = $name;
    }

    public static function unlock(int $id): void
    {
        if (!isset(self::$held[$id])) return;
        global $wpdb;
        $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', self::$held[$id]));
        unset(self::$held[$id]);
    }

    public static function unlockAll(): void { foreach (array_keys(self::$held) as $id) self::unlock($id); }

    public static function rows(array $ids): array
    {
        global $wpdb;
        $ids = array_values(array_unique(array_map('intval', $ids)));
        if (!$ids) return [];
        $rows = $wpdb->get_results('SELECT * FROM ' . self::table() . ' WHERE object_id IN (' . implode(',', $ids) . ')', ARRAY_A);
        if ($wpdb->last_error) throw new \RuntimeException('La présence des éditeurs est indisponible.', 503);
        return array_column($rows ?: [], null, 'object_id');
    }

    public static function row(int $id): array
    {
        return self::rows([$id])[$id] ?? ['object_id' => $id, 'owner_id' => 0, 'token_hash' => '', 'expires_at' => 0, 'revision' => 0];
    }

    public static function owns(array $row, int $user, string $token, ?int $now = null): bool
    {
        return $token !== '' && (int) $row['owner_id'] === $user && (int) $row['expires_at'] > ($now ?? time())
            && hash_equals((string) $row['token_hash'], hash('sha256', $token));
    }

    public static function lease(int $id, int $user, string $token, string $operation, ?int $now = null): array
    {
        $now ??= time();
        self::lock($id);
        try {
            $row = self::row($id);
            $owned = self::owns($row, $user, $token, $now);
            $expired = (int) $row['expires_at'] <= $now;
            $write = ($operation === 'takeover') || ($operation === 'acquire' && ($expired || $owned)) || ($operation === 'renew' && $owned);
            global $wpdb;
            if ($write) {
                $row['owner_id'] = $user;
                $row['token_hash'] = hash('sha256', $token);
                $row['expires_at'] = $now + self::TTL;
                $result = $wpdb->query($wpdb->prepare('INSERT INTO ' . self::table() .
                    ' (object_id, owner_id, token_hash, expires_at) VALUES (%d, %d, %s, %d)
                    ON DUPLICATE KEY UPDATE owner_id = VALUES(owner_id), token_hash = VALUES(token_hash), expires_at = VALUES(expires_at)',
                    $id, $user, $row['token_hash'], $row['expires_at']));
                if ($result === false) throw new \RuntimeException('Impossible de réserver la modification.', 503);
            } elseif ($operation === 'release' && $owned) {
                $result = $wpdb->query($wpdb->prepare('UPDATE ' . self::table() . " SET owner_id = 0, token_hash = '', expires_at = 0 WHERE object_id = %d", $id));
                if ($result === false) throw new \RuntimeException('Impossible de libérer la fiche.', 503);
                $row['owner_id'] = 0; $row['token_hash'] = ''; $row['expires_at'] = 0;
            }
            return $row;
        } finally { self::unlock($id); }
    }

    /** Caller holds the object mutex through the actual write and shutdown change publication. */
    public static function assertWritable(int $id, int $user, string $token, ?int $revision): void
    {
        self::lock($id);
        $row = self::row($id);
        if ($token !== '') {
            if (!self::owns($row, $user, $token)) throw new \RuntimeException('Vous n’avez plus la main sur cette fiche. Reprenez la modification avant d’enregistrer.', 409);
            if ($revision === null || (int) $row['revision'] !== $revision) throw new \RuntimeException('La fiche a changé depuis son ouverture. Rechargez sa dernière version avant d’enregistrer.', 409);
        } elseif ((int) $row['owner_id'] > 0 && (int) $row['expires_at'] > time()) {
            throw new \RuntimeException('Cette fiche est en cours de modification. Ouvrez-la pour demander la main.', 409);
        }
    }

    public static function publish(array $ids): void
    {
        global $wpdb;
        $ids = array_values(array_unique(array_merge([0], array_map('intval', $ids))));
        if (count($ids) < 2) return;
        // Increment in SQL: concurrent writers cannot lose an invalidation.
        $values = implode(',', array_map(static fn($id) => '(' . $id . ',1)', $ids));
        if ($wpdb->query('INSERT INTO ' . self::table() . ' (object_id, revision) VALUES ' . $values . ' ON DUPLICATE KEY UPDATE revision = revision + 1') === false) {
            throw new \RuntimeException('Impossible de publier la mise à jour de la fiche.', 503);
        }
    }
}
