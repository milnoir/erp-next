<?php

namespace CrmNext\Core\Schema;

use CrmNext\Core\Hooks;

final class AcfSchemaRegistry
{
    private static ?array $export = null;
    private static ?array $activeGroups = null;
    private static ?array $fieldIndex = null;

    /** The application's field groups (hook schema.groups: callable(): groups in ACF's export format), read once. */
    public static function allGroups(): array
    {
        if (self::$export !== null) {
            return self::$export;
        }

        $groups = Hooks::get('schema.groups');
        self::$export = $groups ? $groups() : [];
        return self::$export;
    }

    public static function activeGroups(): array
    {
        if (self::$activeGroups !== null) {
            return self::$activeGroups;
        }

        self::$activeGroups = array_values(array_filter(
            self::allGroups(),
            static fn(array $group): bool => !array_key_exists('active', $group) || (bool) $group['active']
        ));

        return self::$activeGroups;
    }

    public static function field(string $name, $target = null): ?array
    {
        $candidates = self::fieldsByName($name);

        if ($candidates === []) {
            return null;
        }

        $targetContext = self::normalizeTarget($target);

        foreach ($candidates as $candidate) {
            if (self::groupMatchesTarget($candidate['group'], $targetContext)) {
                return $candidate['field'];
            }
        }

        return $candidates[0]['field'];
    }

    public static function topLevelFieldsForTarget($target = null): array
    {
        $targetContext = self::normalizeTarget($target);
        $fields = [];

        foreach (self::activeGroups() as $group) {
            if (!self::groupMatchesTarget($group, $targetContext)) {
                continue;
            }

            foreach (($group['fields'] ?? []) as $field) {
                if (empty($field['name'])) {
                    continue;
                }

                $fields[$field['name']] = self::normalizeField($field);
            }
        }

        return $fields;
    }

    public static function optionPageGroups(): array
    {
        return array_values(array_filter(
            self::activeGroups(),
            static function (array $group): bool {
                foreach (($group['location'] ?? []) as $locationGroup) {
                    foreach ($locationGroup as $rule) {
                        if (($rule['param'] ?? '') === 'options_page') {
                            return true;
                        }
                    }
                }

                return false;
            }
        ));
    }

    public static function postTypeGroups(): array
    {
        return array_values(array_filter(
            self::activeGroups(),
            static function (array $group): bool {
                foreach (($group['location'] ?? []) as $locationGroup) {
                    foreach ($locationGroup as $rule) {
                        if (($rule['param'] ?? '') === 'post_type') {
                            return true;
                        }
                    }
                }

                return false;
            }
        ));
    }

    public static function bindingEnabledFields(): array
    {
        $bindings = [];

        foreach (self::activeGroups() as $group) {
            foreach (self::flattenFields($group['fields'] ?? []) as $field) {
                if (!empty($field['allow_in_bindings'])) {
                    $bindings[] = [
                        'group' => $group['title'] ?? '',
                        'name' => $field['name'] ?? '',
                        'type' => $field['type'] ?? '',
                    ];
                }
            }
        }

        return $bindings;
    }

    public static function inventory(): array
    {
        $allGroups = self::allGroups();
        $activeGroups = self::activeGroups();
        $postTypeTargets = [];
        $optionPageTargets = [];
        $fieldCount = 0;

        foreach ($activeGroups as $group) {
            foreach (self::flattenFields($group['fields'] ?? []) as $field) {
                if (!empty($field['name'])) {
                    $fieldCount++;
                }
            }

            foreach (($group['location'] ?? []) as $locationGroup) {
                foreach ($locationGroup as $rule) {
                    if (($rule['param'] ?? '') === 'post_type') {
                        $postTypeTargets[$rule['value']] = true;
                    }

                    if (($rule['param'] ?? '') === 'options_page') {
                        $optionPageTargets[$rule['value']] = true;
                    }
                }
            }
        }

        return [
            'exported_groups' => count($allGroups),
            'active_groups' => count($activeGroups),
            'top_level_fields' => array_sum(array_map(static fn(array $group): int => count($group['fields'] ?? []), $activeGroups)),
            'flattened_field_count' => $fieldCount,
            'post_type_targets' => array_values(array_keys($postTypeTargets)),
            'option_page_targets' => array_values(array_keys($optionPageTargets)),
            'binding_enabled_fields' => count(self::bindingEnabledFields()),
        ];
    }

    public static function findSubField(array $field, string $name): ?array
    {
        foreach (($field['sub_fields'] ?? []) as $subField) {
            $normalized = self::normalizeField($subField);
            if (($normalized['name'] ?? '') === $name) {
                return $normalized;
            }

            $nested = self::findSubField($normalized, $name);
            if ($nested !== null) {
                return $nested;
            }
        }

        foreach (($field['layouts'] ?? []) as $layout) {
            foreach (($layout['sub_fields'] ?? []) as $subField) {
                $normalized = self::normalizeField($subField);
                if (($normalized['name'] ?? '') === $name) {
                    return $normalized;
                }

                $nested = self::findSubField($normalized, $name);
                if ($nested !== null) {
                    return $nested;
                }
            }
        }

        return null;
    }

    private static function fieldsByName(string $name): array
    {
        if (self::$fieldIndex === null) {
            self::$fieldIndex = [];

            foreach (self::activeGroups() as $group) {
                foreach (self::flattenFields($group['fields'] ?? []) as $field) {
                    if (empty($field['name'])) {
                        continue;
                    }

                    self::$fieldIndex[$field['name']][] = [
                        'field' => $field,
                        'group' => $group,
                    ];
                }
            }
        }

        return self::$fieldIndex[$name] ?? [];
    }

    private static function normalizeTarget($target): array
    {
        if ($target === 'option' || $target === 'options') {
            return ['type' => 'option'];
        }

        if (is_numeric($target)) {
            return [
                'type' => 'post',
                'id' => (int) $target,
                'post_type' => function_exists('get_post_type') ? (string) get_post_type((int) $target) : '',
            ];
        }

        if (is_string($target) && str_starts_with($target, 'post_type:')) {
            return [
                'type' => 'post_type',
                'post_type' => substr($target, strlen('post_type:')),
            ];
        }

        if (is_string($target) && str_starts_with($target, 'options_page:')) {
            return [
                'type' => 'options_page',
                'options_page' => substr($target, strlen('options_page:')),
            ];
        }

        return ['type' => 'unknown'];
    }

    private static function groupMatchesTarget(array $group, array $targetContext): bool
    {
        if (($targetContext['type'] ?? 'unknown') === 'unknown') {
            return true;
        }

        $locations = $group['location'] ?? [];
        if (!is_array($locations) || $locations === []) {
            return true;
        }

        foreach ($locations as $locationGroup) {
            if (!is_array($locationGroup)) {
                continue;
            }

            $allRulesMatched = true;

            foreach ($locationGroup as $rule) {
                if (!self::ruleMatchesTarget($rule, $targetContext)) {
                    $allRulesMatched = false;
                    break;
                }
            }

            if ($allRulesMatched) {
                return true;
            }
        }

        return false;
    }

    private static function ruleMatchesTarget(array $rule, array $targetContext): bool
    {
        $param = $rule['param'] ?? '';
        $value = $rule['value'] ?? '';
        $operator = $rule['operator'] ?? '==';

        switch ($param) {
            case 'post_type':
                $actual = $targetContext['post_type'] ?? '';
                return self::compareRule($actual, $value, $operator);

            case 'options_page':
                if (($targetContext['type'] ?? '') !== 'option' && ($targetContext['type'] ?? '') !== 'options_page') {
                    return false;
                }

                $actual = $targetContext['options_page'] ?? $value;
                return self::compareRule($actual, $value, $operator);

            case 'post_taxonomy':
                if (($targetContext['type'] ?? '') !== 'post' || empty($targetContext['id'])) {
                    return true;
                }

                [$taxonomy, $term] = array_pad(explode(':', (string) $value, 2), 2, '');
                if ($taxonomy === '' || $term === '' || !function_exists('has_term')) {
                    return true;
                }

                $hasTerm = has_term($term, $taxonomy, (int) $targetContext['id']);
                return $operator === '!=' ? !$hasTerm : (bool) $hasTerm;

            default:
                return true;
        }
    }

    private static function compareRule(string $actual, string $expected, string $operator): bool
    {
        return $operator === '!=' ? $actual !== $expected : $actual === $expected;
    }

    private static function flattenFields(array $fields): array
    {
        $flattened = [];

        foreach ($fields as $field) {
            $normalized = self::normalizeField($field);
            $flattened[] = $normalized;

            foreach (($normalized['sub_fields'] ?? []) as $subField) {
                $flattened = array_merge($flattened, self::flattenFields([$subField]));
            }

            foreach (($normalized['layouts'] ?? []) as $layout) {
                $flattened = array_merge($flattened, self::flattenFields($layout['sub_fields'] ?? []));
            }
        }

        return $flattened;
    }

    private static function normalizeField(array $field): array
    {
        if (!empty($field['sub_fields']) && is_array($field['sub_fields'])) {
            $field['sub_fields'] = array_map([self::class, 'normalizeField'], $field['sub_fields']);
        }

        if (!empty($field['layouts']) && is_array($field['layouts'])) {
            $field['layouts'] = array_map(static function (array $layout): array {
                if (!empty($layout['sub_fields']) && is_array($layout['sub_fields'])) {
                    $layout['sub_fields'] = array_map([self::class, 'normalizeField'], $layout['sub_fields']);
                }

                return $layout;
            }, $field['layouts']);
        }

        return $field;
    }
}
