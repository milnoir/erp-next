<?php

namespace CrmNext\Core\History;

use CrmNext\Core\Schema\AcfSchemaRegistry;

final class HistoryAdmin
{
    public static function boot(): void
    {
        add_action('wp_ajax_triplan_object_history', [self::class, 'handle']);
        add_action('admin_notices', [self::class, 'notice']);
    }

    public static function notice(): void
    {
        if (current_user_can('manage_options') && get_option('triplan_object_history_error')) {
            echo '<div class="notice notice-error"><p>Historique CRM : une capture a échoué. Consultez les journaux serveur avant de considérer l’historique comme complet.</p></div>';
        }
    }

    public static function handle(): void
    {
        if (!current_user_can('manage_options')) {
            wp_send_json_error(['message' => 'Accès refusé.'], 403);
            return;
        }
        if (!check_ajax_referer('triplan_object_history', 'nonce', false)) {
            wp_send_json_error(['message' => 'Session expirée. Rechargez la page.'], 403);
            return;
        }
        try {
            $operation = sanitize_key((string) ($_POST['operation'] ?? 'list'));
            $versionId = absint($_POST['version_id'] ?? 0);
            $side = sanitize_key((string) ($_POST['side'] ?? 'after'));
            switch ($operation) {
                case 'record_list':
                case 'record_version':
                    $objectId = absint($_POST['object_id'] ?? 0);
                    $type = sanitize_key((string) ($_POST['object_type'] ?? ''));
                    if (!$objectId || !ObjectSnapshot::tracked($type)) {
                        throw new \InvalidArgumentException('Fiche invalide.');
                    }
                    if ($operation === 'record_version') {
                        $result = RecordRevision::view($versionId, $objectId, $type);
                    } else {
                        $result = RecordRevision::listing($objectId, $type, absint($_POST['cursor'] ?? 0));
                    }
                    break;
                case 'list':
                    $result = HistoryStore::recent([
                        'object_id' => absint($_POST['object_id'] ?? 0),
                        'actor_id' => absint($_POST['actor_id'] ?? 0),
                        'object_type' => sanitize_key((string) ($_POST['object_type'] ?? '')),
                        'event_action' => sanitize_key((string) ($_POST['event_action'] ?? '')),
                        'cursor' => absint($_POST['cursor'] ?? 0),
                    ]);
                    break;
                case 'detail':
                    $row = HistoryStore::get($versionId);
                    $retired = HistoryStore::retired()[$row['object_type']] ?? null;
                    if ($retired !== null) throw new \InvalidArgumentException($retired['detail']);
                    $otherId = absint($_POST['compare_id'] ?? 0);
                    $before = $row['before'];
                    $after = $row['after'];
                    if ($otherId) {
                        $other = HistoryStore::get($otherId);
                        if ((int) $row['object_id'] !== (int) $other['object_id'] || $row['object_type'] !== $other['object_type']) {
                            throw new \InvalidArgumentException('Choisissez deux versions de la même fiche.');
                        }
                        $before = $other['after'];
                    }
                    $exists = get_post_type((int) $row['object_id']) === $row['object_type'];
                    $recordState = $exists ? get_post_status((int) $row['object_id']) : 'deleted';
                    $canRestoreFields = $exists && $recordState !== 'trash';
                    $result = ['id' => $versionId, 'object_id' => (int) $row['object_id'], 'record_state' => $recordState,
                        'action' => $row['action'], 'actor_id' => (int) $row['actor_id'], 'actor_name' => $row['actor_name'],
                        'source' => $row['source'], 'created_at' => $row['created_at'],
                        'object_type' => $row['object_type'], 'object_title' => $row['object_title'], 'concurrent' => $row['action'] === 'concurrent',
                        'changes' => self::decorate(ObjectSnapshot::diff($before, $after), $row['object_type']),
                        'has_before' => $canRestoreFields && $row['before'] !== null,
                        'has_after' => $canRestoreFields && $row['after'] !== null];
                    break;
                case 'preview':
                    $result = HistoryRestore::preview($versionId, $side);
                    $type = HistoryStore::get($versionId)['object_type'];
                    $result['changes'] = self::decorate($result['changes'], $type);
                    break;
                case 'restore':
                    $paths = json_decode(wp_unslash((string) ($_POST['paths'] ?? '[]')), true, 32, JSON_THROW_ON_ERROR);
                    if (!is_array($paths) || !array_is_list($paths)) throw new \InvalidArgumentException('Sélection invalide.');
                    $result = HistoryRestore::apply($versionId, $side,
                        sanitize_text_field((string) ($_POST['fingerprint'] ?? '')), $paths);
                    break;
                default:
                    throw new \InvalidArgumentException('Action inconnue.');
            }
            nocache_headers();
            wp_send_json_success($result);
        } catch (\InvalidArgumentException $error) {
            wp_send_json_error(['message' => $error->getMessage()], 400);
        } catch (\RuntimeException $error) {
            wp_send_json_error(['message' => $error->getMessage()], 409);
        } catch (\Throwable $error) {
            wp_send_json_error(['message' => 'Historique indisponible. Rechargez la page et réessayez.'], 500);
        }
    }

    public static function decorate(array $changes, string $type): array
    {
        $postLabels = ['post_title' => 'Titre', 'post_content' => 'Contenu', 'post_excerpt' => 'Résumé',
            'post_status' => 'État WordPress', 'post_name' => 'Lien permanent', 'post_parent' => 'Fiche parente', 'post_author' => 'Auteur'];
        foreach ($changes as $path => &$change) {
            [$kind, $key] = explode(':', $path, 2);
            // ACF reference rows are present in snapshots but add no useful comparison detail.
            $candidate = $change['after'] ?? $change['before'];
            if ($kind === 'meta' && str_starts_with($key, '_') && is_array($candidate)
                && count($candidate) === 1 && str_starts_with((string) $candidate[0], 'field_')) {
                unset($changes[$path]);
                continue;
            }
            $field = $kind === 'meta' ? AcfSchemaRegistry::field($key, 'post_type:' . $type) : null;
            $change['label'] = $postLabels[$key] ?? $field['label'] ?? $key;
            foreach (['before', 'after'] as $side) {
                $value = $change[$side];
                if ($kind === 'meta' && is_array($value)) {
                    $value = array_map(static function ($raw) {
                        // Decode arrays for display without ever instantiating serialized objects.
                        if (is_string($raw) && preg_match('/^(?:a|s|i|b|d|N)[:;]/', $raw)) {
                            $decoded = @unserialize($raw, ['allowed_classes' => false]);
                            if ($decoded !== false || $raw === 'b:0;') return $decoded;
                        }
                        return $raw;
                    }, $value);
                    if (count($value) === 1) $value = $value[0];
                }
                if ($kind === 'terms' && is_array($value)) {
                    $value = array_map(static function ($ttId) {
                        $term = get_term_by('term_taxonomy_id', (int) $ttId, '');
                        return $term ? $term->name . ' (#' . $ttId . ')' : '#' . $ttId;
                    }, $value);
                }
                if (($field['type'] ?? '') === 'user' && $value !== null) {
                    $value = implode(', ', array_map(static function ($id) {
                        if (!is_scalar($id) || !ctype_digit((string) $id) || (int) $id < 1) return 'Utilisateur non renseigné';
                        $user = get_user_by('id', (int) $id);
                        return $user && trim((string) ($user->display_name ?? '')) !== ''
                            ? $user->display_name : 'Utilisateur supprimé (#' . (int) $id . ')';
                    }, array_filter((array) $value, static fn($id) => $id !== '' && $id !== null)));
                }
                $change[$side . '_display'] = $value === null ? 'Non renseigné'
                    : (is_string($value) ? ($value === '' ? '(vide)' : $value) : ObjectSnapshot::json($value));
                unset($change[$side]);
            }
        }
        unset($change);
        return $changes;
    }
}
