<?php

namespace CrmNext\Core\History;

use CrmNext\Core\Hooks;

final class HistoryRestore
{
    public static function target(array $version, string $side): array
    {
        $retired = HistoryStore::retired()[$version['object_type'] ?? ''] ?? null;
        if ($retired !== null) {
            throw new \InvalidArgumentException($retired['restore']);
        }
        if (!in_array($side, ['before', 'after'], true) || !is_array($version[$side])) {
            throw new \InvalidArgumentException('Cette version ne contient pas de fiche restaurable.');
        }
        return $version[$side];
    }

    public static function preview(int $versionId, string $side): array
    {
        $version = HistoryStore::get($versionId);
        $target = self::target($version, $side);
        $current = ObjectSnapshot::capture((int) $version['object_id']);
        if (!$current) throw new \InvalidArgumentException('Fiche supprimée définitivement. Consultation de l’historique uniquement.');
        return [
            'version_id' => $versionId, 'side' => $side, 'object_id' => $current['id'],
            'fingerprint' => ObjectSnapshot::hash($current),
            'changes' => RestorePolicy::preview($current, $target),
        ];
    }

    public static function apply(int $versionId, string $side, string $fingerprint, array $paths): array
    {
        if (!current_user_can('manage_options')) throw new \RuntimeException('Accès refusé.');
        if (!$paths || count($paths) > 200) throw new \InvalidArgumentException('Sélectionnez les champs à restaurer.');
        foreach ($paths as $path) {
            if (!is_string($path)) throw new \InvalidArgumentException('Sélection invalide.');
        }
        global $wpdb;
        $version = HistoryStore::get($versionId);
        $target = self::target($version, $side);
        $id = (int) $version['object_id'];
        // Flush this request's earlier work before entering a new transaction.
        HistoryRecorder::flush();
        self::requireTransactionalTables();
        self::query('START TRANSACTION');
        HistoryRecorder::suspend(true);
        try {
            self::query($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE ID = %d FOR UPDATE", $id));
            self::query($wpdb->prepare("SELECT meta_id FROM {$wpdb->postmeta} WHERE post_id = %d FOR UPDATE", $id));
            self::query($wpdb->prepare("SELECT term_taxonomy_id FROM {$wpdb->term_relationships} WHERE object_id = %d FOR UPDATE", $id));
            $current = ObjectSnapshot::capture($id);
            if (!$current || !hash_equals(ObjectSnapshot::hash($current), $fingerprint)) {
                throw new \RuntimeException('La fiche a changé depuis l’aperçu. Rechargez la comparaison.');
            }
            $changes = RestorePolicy::preview($current, $target);
            $paths = array_values(array_unique($paths));
            foreach ($paths as $path) {
                if (!is_string($path) || !isset($changes[$path]) || !$changes[$path]['restorable']) {
                    throw new \InvalidArgumentException('La sélection contient un champ non restaurable.');
                }
            }
            // The browser only supplies field identifiers. Values come from immutable history.
            foreach ($paths as $path) self::write($id, $path, $changes[$path]['after']);
            $after = ObjectSnapshot::capture($id);
            foreach ($paths as $path) {
                if (($after['fields'][$path] ?? null) !== $changes[$path]['after']) {
                    throw new \RuntimeException('La vérification a échoué. Restauration annulée.');
                }
            }
            $context = HistoryRecorder::context();
            $context['source'] = 'crm:restore:' . $side;
            $historyId = HistoryStore::append($current, $after, $context, 'restored', $versionId);
            self::query('COMMIT');
        } catch (\Throwable $error) {
            $wpdb->query('ROLLBACK');
            throw $error;
        } finally {
            HistoryRecorder::suspend(false);
            clean_post_cache($id);
            wp_cache_delete($id, 'post_meta');
        }
        // No save_post/ACF hooks are replayed. Only safe descriptive fields are allowed; the application
        // refreshes what it derives from the record (hook history.restored: callable(type, id)).
        foreach (Hooks::all('history.restored') as $restored) $restored($current['type'], $id);
        return ['version_id' => $historyId, 'object_id' => $id, 'restored_fields' => count($paths)];
    }

    private static function write(int $id, string $path, $value): void
    {
        global $wpdb;
        [$kind, $key] = explode(':', $path, 2);
        if ($kind === 'post') {
            $result = $wpdb->update($wpdb->posts, [$key => $value, 'post_modified' => current_time('mysql'), 'post_modified_gmt' => gmdate('Y-m-d H:i:s')], ['ID' => $id]);
            if ($result === false) throw new \RuntimeException('Échec d’écriture de la fiche.');
            return;
        }
        if ($wpdb->delete($wpdb->postmeta, ['post_id' => $id, 'meta_key' => $key]) === false) {
            throw new \RuntimeException('Échec de restauration du champ.');
        }
        foreach ($value ?? [] as $raw) {
            if ($wpdb->insert($wpdb->postmeta, ['post_id' => $id, 'meta_key' => $key, 'meta_value' => $raw]) === false) {
                throw new \RuntimeException('Échec de restauration du champ.');
            }
        }
    }

    private static function requireTransactionalTables(): void
    {
        global $wpdb;
        foreach ([$wpdb->posts, $wpdb->postmeta, $wpdb->term_relationships, HistoryStore::table()] as $table) {
            $row = $wpdb->get_row($wpdb->prepare('SHOW TABLE STATUS LIKE %s', $wpdb->esc_like($table)), ARRAY_A);
            if (strtolower($row['Engine'] ?? '') !== 'innodb') {
                throw new \RuntimeException('Restauration indisponible : les tables doivent utiliser InnoDB.');
            }
        }
    }

    private static function query(string $sql): void
    {
        global $wpdb;
        if ($wpdb->query($sql) === false) throw new \RuntimeException('Échec de transaction. Aucune restauration validée.');
    }
}
