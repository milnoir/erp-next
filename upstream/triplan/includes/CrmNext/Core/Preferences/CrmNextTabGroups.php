<?php
namespace CrmNext\Core\Preferences;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\App;
use CrmNext\Core\Hooks;

/**
 * Account-scoped groups of open record tabs (#1677): a name, a colour and the keys of its records. Record names are
 * never stored: they are read for each page (hook tabs.names), so a renamed, deleted or no longer admitted record
 * leaves nothing behind. Saved through CrmNextWorkspacePreferences, kind « tabs ».
 */
final class CrmNextTabGroups
{
    public const META = '_crm_next_tab_groups_v1';
    public const COLORS = ['violet', 'amber', 'blue', 'green', 'pink', 'grey'];
    private const ID = '/^g[a-z0-9]{4,20}$/D';
    /** A tab key of host.js: a bare number for the default kind, « kind:id » for the others. */
    private const KEY = '/^(?:[1-9]\d{0,18}|[a-z][a-z0-9-]{0,40}:[A-Za-z0-9_.-]{1,190})$/D';
    private const MAX_GROUPS = 20;
    private const MAX_TABS = 50;
    private const MAX_NAME = 40;

    private static function user(): int
    {
        if (!App::available() || !is_user_logged_in() || !CrmAccess::admitted()) throw new \DomainException('Accès aux préférences refusé.', 403);
        return (int) get_current_user_id();
    }

    /** A group as it is stored, or null when nothing of it is left. Limits shorten; they never refuse a save. */
    private static function group($value): ?array
    {
        if (!is_array($value)) return null;
        $keys = array_filter(is_array($value['tabs'] ?? null) ? $value['tabs'] : [], static fn($key) => is_scalar($key) && preg_match(self::KEY, (string) $key) === 1);
        $keys = array_slice(array_values(array_unique(array_map('strval', $keys))), 0, self::MAX_TABS);
        if (!$keys) return null;
        $name = is_scalar($value['name'] ?? null) ? mb_substr(sanitize_text_field((string) $value['name']), 0, self::MAX_NAME) : '';
        $color = in_array($value['color'] ?? null, self::COLORS, true) ? $value['color'] : 'grey';
        return ['name' => $name, 'color' => $color, 'order' => max(0, min(999, (int) ($value['order'] ?? 0))), 'tabs' => $keys];
    }

    /** The account's groups by id, in the order of the tab row. */
    public static function current(): array
    {
        $raw = get_user_meta(self::user(), self::META, true);
        $decoded = is_string($raw) ? json_decode($raw, true) : $raw;
        $groups = [];
        foreach (is_array($decoded) ? $decoded : [] as $id => $value) {
            if (preg_match(self::ID, (string) $id) !== 1) continue;
            $group = self::group($value);
            if ($group) $groups[$id] = $group;
        }
        uasort($groups, static fn($a, $b) => $a['order'] <=> $b['order']);
        return array_slice($groups, 0, self::MAX_GROUPS, true);
    }

    /** The groups for the page: each tab with the name the user may read today, '' when there is none. */
    public static function forPage(): array
    {
        $groups = self::current();
        $wanted = [];
        foreach ($groups as $group) foreach ($group['tabs'] as $key) {
            [$kind, $id] = str_contains($key, ':') ? explode(':', $key, 2) : ['', $key];
            $wanted[$kind][] = $id;
        }
        // Hook tabs.names: kind ('' for the default one) => callable(ids): [id => name], checked for the current user.
        // The application registers before the modules, so its own source of a kind comes first.
        $sources = [];
        foreach (Hooks::all('tabs.names') as $source) $sources += $source;
        $names = [];
        foreach ($wanted as $kind => $ids) {
            if (!isset($sources[$kind])) continue;
            try { $names[$kind] = (array) $sources[$kind](array_values(array_unique($ids))); }
            catch (\Throwable $error) { App::log('tab names: ' . $error->getMessage()); }
        }
        foreach ($groups as &$group) $group['tabs'] = array_map(static function (string $key) use ($names): array {
            [$kind, $id] = str_contains($key, ':') ? explode(':', $key, 2) : ['', $key];
            return ['key' => $key, 'name' => trim((string) ($names[$kind][$id] ?? ''))];
        }, $group['tabs']);
        return $groups;
    }

    /** Merges a patch (group id => group, null removes it): another browser tab's groups stay. */
    public static function save(array $patch, int $expectedUser): void
    {
        $user = self::user();
        if ($expectedUser !== $user) throw new \DomainException('Le compte actif a changé. Rechargez la page.', 403);
        foreach ($patch as $id => $group) if (preg_match(self::ID, (string) $id) !== 1 || ($group !== null && !is_array($group))) throw new \InvalidArgumentException('Groupe d’onglets invalide.');
        global $wpdb;
        $lock = 'crm_next_tabs_' . md5($wpdb->prefix . ':' . $user);
        if ((int) $wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 2)', $lock)) !== 1) throw new \RuntimeException('Préférences occupées. Réessayez.', 503);
        try {
            // Another browser tab may have saved a different group while this request waited.
            wp_cache_delete($user, 'user_meta');
            $groups = self::current();
            foreach ($patch as $id => $value) {
                $group = self::group($value);
                if ($group) $groups[$id] = $group; else unset($groups[$id]);
            }
            $encoded = $groups ? (string) wp_json_encode(array_slice($groups, -self::MAX_GROUPS, null, true), JSON_UNESCAPED_UNICODE) : '';
            if ($encoded === '') delete_user_meta($user, self::META); else update_user_meta($user, self::META, wp_slash($encoded));
            wp_cache_delete($user, 'user_meta');
            if ((string) get_user_meta($user, self::META, true) !== $encoded) throw new \RuntimeException('Les préférences n’ont pas pu être enregistrées.');
        } finally { $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $lock)); }
    }
}
