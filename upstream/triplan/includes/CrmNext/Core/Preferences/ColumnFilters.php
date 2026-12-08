<?php
namespace CrmNext\Core\Preferences;

/** Datatable column filters as stored in table layouts (CrmNextTablePreferences) and the classic CRM's preferences. */
final class ColumnFilters
{
    public static function sanitize(array $filters): array {
        $sanitized = [];
        $allowed_scalar_fields = ['type', 'value', 'label', 'start', 'end'];
        $allowed_list_fields = ['values', 'labels'];

        foreach (array_slice($filters, 0, 100, true) as $column_key => $filter) {
            $column_key = sanitize_key((string) $column_key);
            if ($column_key === '') {
                continue;
            }

            if (is_scalar($filter)) {
                $legacy_filter = trim(sanitize_text_field((string) $filter));
                if ($legacy_filter !== '' && strcasecmp($legacy_filter, 'Array') !== 0) {
                    $sanitized[$column_key] = $legacy_filter;
                }
                continue;
            }

            if (!is_array($filter)) {
                continue;
            }

            $clean_filter = [];
            foreach ($allowed_scalar_fields as $field) {
                if (!array_key_exists($field, $filter) || !is_scalar($filter[$field])) {
                    continue;
                }

                $value = trim(sanitize_text_field((string) $filter[$field]));
                if ($value !== '') {
                    $clean_filter[$field] = $field === 'type' ? sanitize_key($value) : $value;
                }
            }

            foreach ($allowed_list_fields as $field) {
                if (!isset($filter[$field]) || !is_array($filter[$field])) {
                    continue;
                }

                $values = [];
                foreach (array_slice($filter[$field], 0, 100) as $value) {
                    if (!is_scalar($value)) {
                        continue;
                    }

                    $value = trim(sanitize_text_field((string) $value));
                    if ($value !== '') {
                        $values[] = $value;
                    }
                }

                if ($values !== []) {
                    $clean_filter[$field] = array_values(array_unique($values));
                }
            }

            $has_active_value = !empty($clean_filter['values'])
                || !empty($clean_filter['value'])
                || !empty($clean_filter['start'])
                || !empty($clean_filter['end']);
            if ($has_active_value) {
                $sanitized[$column_key] = $clean_filter;
            }
        }

        return $sanitized;
    }
}
