<?php

namespace CrmNext\Core\History;

use CrmNext\Core\Hooks;
use CrmNext\Core\Schema\AcfSchemaRegistry;

/**
 * A display projection of immutable snapshots: never runs model getters or save hooks. The application
 * adds its own rules, projections, labels and formats (docs/crm-next-core.md#php-hooks).
 */
final class RecordRevision
{
    /**
     * Presentation policy only. Immutable audit snapshots retain internal fields. The application's rules
     * answer first (hook history.visible_attribute: callable(type, path, field): ?bool).
     */
    public static function visibleAttribute(string $type, string $path, ?array $field = null): bool
    {
        foreach (Hooks::all('history.visible_attribute') as $rule) {
            $visible = $rule($type, $path, $field);
            if ($visible !== null) return (bool) $visible;
        }
        [$kind, $key] = explode(':', $path, 2);
        if ($kind === 'related') return false;
        if ($kind === 'post') return in_array($key, ['post_title', 'post_content', 'post_excerpt', 'post_status', 'post_name', 'post_parent', 'menu_order'], true);
        if ($kind === 'terms') return true;
        if ($kind !== 'meta') return false;
        if ($key === '_thumbnail_id') return true;
        if (str_starts_with($key, '_') || preg_match('/(?:^|_)(?:history|log|logs|cache|sync|sent|tracking|cloture|computed|migration)(?:_|$)/i', $key)) return false;
        $field ??= AcfSchemaRegistry::topLevelFieldsForTarget('post_type:' . $type)[$key] ?? null;
        return $field && empty($field['readonly']) && empty($field['disabled'])
            && !in_array($field['type'] ?? '', ['message', 'tab', 'accordion'], true);
    }

    private static function comparison(?array $attribute)
    {
        if (!$attribute) return null;
        $values = $attribute['values'];
        // Absent, empty and empty serialized controls have the same visible value.
        foreach ($values as $value) {
            if (!in_array($value, [null, '', [], [''], ['a:0:{}']], true)) return $values;
        }
        return null;
    }

    public static function listing(int $objectId, string $type, int $cursor = 0): array
    {
        $firstPage = !$cursor;
        // Skip pages containing only automated changes without loading snapshots.
        for ($page = 0; $page < 10; $page++) {
            $result = HistoryStore::recent(['object_id' => $objectId, 'object_type' => $type, 'cursor' => $cursor]);
            $result['items'] = array_values(array_filter($result['items'], static fn($row) => $row['changed_count'] > 0 || in_array($row['action'], ['created','deleted','trashed','untrashed'], true)));
            if ($result['items'] || !$result['cursor']) break;
            $cursor = $result['cursor'];
        }
        $exists = get_post_type($objectId) === $type;
        foreach ($result['items'] as $index => &$row) $row['is_current'] = $firstPage && $index === 0 && $exists && $row['action'] !== 'deleted';
        unset($row);
        return $result;
    }

    /**
     * Display groups of a snapshot. The application projects its own values first (hook history.attributes:
     * callable(snapshot, schema): [snapshot, schema]); groups take their section from history.sections.
     */
    public static function attributes(?array $snapshot, bool $format = true): array
    {
        if (!$snapshot) return [];
        $snapshot = ObjectSnapshot::recordOnly($snapshot);
        $schema = AcfSchemaRegistry::topLevelFieldsForTarget('post_type:' . $snapshot['type']);
        foreach (Hooks::all('history.attributes') as $project) [$snapshot, $schema] = $project($snapshot, $schema);
        $sections = array_merge(['post' => 'Fiche', 'terms' => 'Classement'], ...Hooks::all('history.sections'));
        $groups = [];
        foreach ($snapshot['fields'] as $path => $value) {
            [$kind, $key] = explode(':', $path, 2);
            if ($kind === 'meta' && str_starts_with($key, '_') && is_array($value)
                && count($value) === 1 && str_starts_with((string) $value[0], 'field_')) continue;
            $parent = $key;
            if ($kind === 'meta') {
                foreach ($schema as $name => $field) {
                    if (in_array($field['type'] ?? '', ['repeater', 'group', 'flexible_content'], true)
                        && str_starts_with($key, $name . '_')) { $parent = $name; break; }
                }
            }
            $groupKey = $kind . ':' . $parent;
            if (!self::visibleAttribute($snapshot['type'], $groupKey, $schema[$parent] ?? [])) continue;
            $groups[$groupKey]['values'][$path] = $value;
            $groups[$groupKey]['label'] = $schema[$parent]['label'] ?? self::label($kind, $parent);
            $groups[$groupKey]['section'] = $sections[$kind] ?? (str_starts_with($key, '_') ? 'Données techniques' : 'Attributs');
        }
        foreach ($groups as $path => &$group) {
            $group['display'] = $format ? self::display($group['values'], $snapshot['type']) : '';
            $group['paths'] = array_keys($group['values']);
        }
        unset($group);
        return $groups;
    }

    /** Labels of fields without a schema label: WordPress fields, then hook history.labels (key => label). */
    private static function label(string $kind, string $key): string
    {
        return array_merge([
            'post_title' => 'Titre', 'post_content' => 'Contenu', 'post_excerpt' => 'Résumé',
            'post_status' => 'État WordPress', 'post_name' => 'Lien permanent', 'post_parent' => 'Fiche parente',
            'post_author' => 'Auteur', 'post_date' => 'Date de création', 'post_date_gmt' => 'Date de création UTC',
            'menu_order' => 'Ordre', 'comment_status' => 'Commentaires', 'ping_status' => 'Rétroliens',
        ], ...Hooks::all('history.labels'))[$key] ?? $key;
    }

    /**
     * Display lines. The application formats its own paths first (hook history.display: callable(path, value,
     * type): ?lines); fields named in history.relation_fields show as record links like relationship fields.
     */
    private static function display(array $values, string $type): string
    {
        $lines = [];
        $formats = Hooks::all('history.display');
        $relations = Hooks::all('history.relation_fields');
        foreach ($values as $path => $value) {
            foreach ($formats as $format) {
                $own = $format($path, $value, $type);
                if ($own !== null) { array_push($lines, ...$own); continue 2; }
            }
            if (str_starts_with($path, 'terms:')) {
                $lines[] = implode(', ', array_map(static function ($id) {
                    $term = get_term_by('term_taxonomy_id', (int) $id, '');
                    return $term ? $term->name : '#' . $id;
                }, (array) $value));
            } else {
                $name = str_starts_with($path, 'meta:') ? substr($path, 5) : '';
                $schema = $name ? AcfSchemaRegistry::field($name, 'post_type:' . $type) : null;
                if (in_array($schema['type'] ?? '', ['post_object', 'relationship'], true)
                    || in_array($name, $relations, true)) {
                    $ids = self::inputValue(['values' => [$path => $value]]);
                    $lines[] = implode(', ', array_map(static fn($id) => is_scalar($id) && is_numeric($id)
                        ? '#' . $id . ' · ' . get_the_title((int) $id) : ObjectSnapshot::json($id), (array) $ids));
                    continue;
                }
                $decorated = HistoryAdmin::decorate([$path => ['before' => null, 'after' => $value]], $type);
                $display = $decorated[$path]['after_display'] ?? 'Non renseigné';
                $lines[] = (count($values) > 1 ? substr($path, strpos($path, ':') + 1) . ' : ' : '') . $display;
            }
        }
        return implode("\n", $lines);
    }

    private static function inputValue(?array $attribute)
    {
        if (!$attribute) return null;
        $values = $attribute['values'];
        if (count($values) !== 1) return null; // Compound widgets use their recorded display.
        $path = array_key_first($values);
        $value = $values[$path];
        if (str_starts_with($path, 'meta:') && is_array($value)) {
            $value = count($value) === 1 ? $value[0] : $value;
            if (is_string($value) && preg_match('/^(?:a|s|i|b|d|N)[:;]/', $value)) {
                $decoded = @unserialize($value, ['allowed_classes' => false]);
                if ($decoded !== false || $value === 'b:0;') $value = $decoded;
            }
        }
        if (str_starts_with($path, 'terms:')) {
            return array_map(static function ($id) {
                $term = get_term_by('term_taxonomy_id', (int) $id, '');
                return $term ? $term->slug : (string) $id;
            }, (array) $value);
        }
        return is_object($value) ? null : $value;
    }

    /** Diff-only listings do not carry the unchanged record (hook history.diff_projection: callable(type, fields): fields). */
    public static function changedCount(array $changes, string $type): int
    {
        $before = $after = [];
        foreach ($changes as $path => $change) { $before[$path] = $change['before']; $after[$path] = $change['after']; }
        foreach (Hooks::all('history.diff_projection') as $project) {
            $before = $project($type, $before);
            $after = $project($type, $after);
        }
        $old = self::attributes(['id'=>0,'type'=>$type,'fields'=>$before], false);
        $new = self::attributes(['id'=>0,'type'=>$type,'fields'=>$after], false);
        return count(array_filter(array_keys($new + $old), static fn($path) => ObjectSnapshot::json(self::comparison($old[$path] ?? null)) !== ObjectSnapshot::json(self::comparison($new[$path] ?? null))));
    }

    /** The application's recorded context of an older snapshot (hook history.historical: callable(snapshot, version, side): ?snapshot). */
    private static function historical(?array $snapshot, array $version, string $side): ?array
    {
        foreach (Hooks::all('history.historical') as $historical) $snapshot = $historical($snapshot, $version, $side);
        return $snapshot;
    }

    public static function view(int $versionId, int $objectId, string $type): array
    {
        if (!ObjectSnapshot::tracked($type)) throw new \InvalidArgumentException('Type de fiche invalide.');
        $version = HistoryStore::get($versionId);
        if ((int) $version['object_id'] !== $objectId || $version['object_type'] !== $type) {
            throw new \InvalidArgumentException('Cette version appartient à une autre fiche.');
        }
        $deleted = $version['after'] === null;
        $target = self::historical($version['after'] ?? $version['before'], $version, $deleted ? 'before' : 'after');
        $before = self::historical($version['before'], $version, 'before');
        $current = ObjectSnapshot::capture($objectId);
        $attributes = self::attributes($target);
        $previous = self::attributes($before);
        $today = self::attributes($current);
        $fields = [];
        foreach (array_unique(array_merge(array_keys($attributes), array_keys($previous), array_keys($today))) as $path) {
            $item = $attributes[$path] ?? $previous[$path] ?? $today[$path];
            $fields[] = [
                'key' => $path, 'label' => $item['label'], 'section' => $item['section'],
                'value' => $attributes[$path]['display'] ?? 'Non renseigné dans cette version',
                'previous_value' => $previous[$path]['display'] ?? 'Non renseigné avant cette révision',
                'current_value' => $today[$path]['display'] ?? 'Non renseigné actuellement',
                'input_value' => self::inputValue($attributes[$path] ?? null),
                'previous_input_value' => self::inputValue($previous[$path] ?? null),
                'previous_empty' => self::comparison($previous[$path] ?? null) === null,
                'current_input_value' => self::inputValue($today[$path] ?? null),
                'paths' => $item['paths'],
                'schema_key' => str_starts_with($path, 'meta:') ? (AcfSchemaRegistry::field(substr($path, 5), 'post_type:' . $type)['key'] ?? '') : '',
                // Encoding to JSON and back turns integral floats into integers (e.g. a ledger amount).
                // Compare their stored representation, while preserving string/number differences.
                'changed' => ObjectSnapshot::json(self::comparison($attributes[$path] ?? null)) !== ObjectSnapshot::json(self::comparison($previous[$path] ?? null)),
                'different' => ObjectSnapshot::json(self::comparison($attributes[$path] ?? null)) !== ObjectSnapshot::json(self::comparison($today[$path] ?? null)),
            ];
        }
        // Read-only rows the application derives from related records (hook history.view_fields: callable(type, target, before, current): rows).
        foreach (Hooks::all('history.view_fields') as $more) array_push($fields, ...$more($type, $target, $before, $current));
        return ['id' => $versionId, 'object_id' => $objectId, 'object_type' => $type,
            'title' => $version['object_title'] ?: HistoryStore::untitled($objectId),
            'created_at' => $version['created_at'], 'actor_name' => $version['actor_name'],
            'deleted' => $deleted, 'can_restore' => !$deleted && $current !== null,
            'concurrent' => $version['action'] === 'concurrent', 'fields' => $fields,
            'changed_count' => self::changedCount($version['changes'], $type)];
    }
}
