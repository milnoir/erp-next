<?php
namespace {{PHP_NAMESPACE}}\App;

use CrmNext\Core\Hooks;

/**
 * The project's navigation inventory: the menu builder's defaults, the role editor and the page permissions
 * read the same tree (hooks access.menu_tree, access.permission_keys). The menus module draws the menus.
 */
final class Navigation
{
    /** Route query values kept in menu links (the renderer's default query keys). */
    private const QUERY_KEYS = ['tab', 'view', 'doc', 'id', 'user_id', 'role_id', 'task_id', 'type_id', 'contact_id'];

    /** Pages that never appear in a menu. */
    private const SIGN_IN_PAGES = ['login', 'password', 'profile-verify'];

    public static function register(): void
    {
        Hooks::provide('navigation.normalize', [self::class, 'normalize']);
        Hooks::provide('navigation.logout_url', static fn() => wp_logout_url(home_url('/CRM/login')));
        Hooks::provide('renderer.navigation', [\CrmNext\Modules\Menus\CrmMenus::class, 'current']);
        Hooks::provide('menus.pages', [self::class, 'pages']);
    }

    /**
     * Sections and their pages. A section key is its permission; an item's is « section.id ». The core fixes
     * three keys: « organisation.tasks » (tasks), « configuration.users » (users) and
     * « configuration.menu-builder » (menus); « configuration » is the administrator's recovery menu.
     */
    public static function tree(): array
    {
        $tasks = class_exists(\CrmNext\Modules\Tasks\TaskModule::class);
        $sections = [
            'relations' => [
                'label' => 'Relations',
                'icon' => 'fa-solid fa-address-book',
                'items' => [
                    class_exists(\CrmNext\Modules\Contacts\CrmNextContacts::class)
                        ? ['id' => 'contacts', 'label' => 'Contacts', 'icon' => 'fa-solid fa-address-book'] : null,
                ],
            ],
            'organisation' => [
                'label' => 'Organisation',
                'icon' => 'fa-solid fa-sitemap',
                'items' => [
                    class_exists(\CrmNext\Modules\Dashboards\CrmNextDashboards::class)
                        ? ['id' => 'dashboard', 'label' => 'Tableau de bord', 'icon' => 'fa-solid fa-chart-line'] : null,
                    class_exists(\CrmNext\Modules\Calendar\CrmNextCalendar::class)
                        ? ['id' => 'agenda', 'label' => 'Agenda', 'icon' => 'fa-solid fa-calendar-week'] : null,
                    $tasks ? ['id' => 'tasks', 'label' => 'Tâches', 'icon' => 'fa-solid fa-list-check'] : null,
                ],
            ],
            'configuration' => [
                'label' => 'Configuration',
                'icon' => 'fa-solid fa-sliders',
                'items' => [
                    ['id' => 'menu-builder', 'label' => 'Menus', 'icon' => 'fa-solid fa-bars-staggered'],
                    $tasks ? ['id' => 'task-types', 'label' => 'Types de tâches', 'icon' => 'fa-solid fa-sliders'] : null,
                    class_exists(\CrmNext\Modules\Users\CrmUsers::class)
                        ? ['id' => 'users', 'label' => 'Utilisateurs', 'icon' => 'fa-solid fa-users-gear'] : null,
                ],
            ],
        ];
        $tree = [];
        foreach ($sections as $section => $group) {
            $items = [];
            foreach (array_filter($group['items']) as $item) {
                $items[] = $item + ['href' => home_url('/CRM/' . $item['id']), 'permission' => $section . '.' . $item['id']];
            }
            if ($items) $tree[$section] = ['label' => $group['label'], 'icon' => $group['icon'], 'items' => $items, 'permission' => $section];
        }
        return $tree;
    }

    /** Every permission key of the tree. */
    public static function permissions(): array
    {
        $keys = [];
        foreach (self::tree() as $group) {
            $keys[] = $group['permission'];
            foreach ($group['items'] as $item) {
                $keys[] = $item['permission'];
                foreach ($item['children'] ?? [] as $child) $keys[] = $child['permission'];
            }
        }
        return array_values(array_unique($keys));
    }

    /** Pages a menu item can open: the tree's pages and the pages open to everyone. */
    public static function pages(): array
    {
        $rows = [['title' => 'Accueil', 'url' => '/CRM/home'], ['title' => 'Mon profil', 'url' => '/CRM/profile']];
        if (class_exists(\CrmNext\Modules\PersonalPages\CrmNextPersonal::class)) $rows[] = ['title' => 'Mon calendrier', 'url' => '/CRM/calendar'];
        foreach (self::tree() as $group) {
            foreach ($group['items'] as $item) $rows[] = ['title' => $item['label'], 'url' => '/CRM/' . $item['id']];
        }
        return $rows;
    }

    /**
     * A menu target as a local CRM path without « /CRM » (« /tasks?tab=… »), or '' when it is not a CRM page
     * of this site (hook navigation.normalize; scope « team »: the CRM).
     */
    public static function normalize(string $url, string $scope): string
    {
        if ($scope !== 'team' || $url === '' || strlen($url) > 4096 || preg_match('/[\x00-\x20\\\\]/', $url)) return '';
        $parts = parse_url($url);
        $home = parse_url(home_url('/'));
        if (!is_array($parts) || !is_array($home) || isset($parts['user']) || isset($parts['pass']) || isset($parts['port'])) return '';
        if (isset($parts['host'])) {
            if (strtolower($parts['host']) !== strtolower((string) ($home['host'] ?? ''))
                || !in_array($parts['scheme'] ?? '', ['http', 'https'], true)) return '';
        } elseif (isset($parts['scheme']) || !str_starts_with($url, '/') || str_starts_with($url, '//')) {
            return '';
        }
        $path = $parts['path'] ?? '/';
        $base = rtrim($home['path'] ?? '', '/');
        if ($base !== '' && str_starts_with($path, $base . '/')) $path = substr($path, strlen($base));
        $decoded = rawurldecode($path);
        if (preg_match('#[\\\\\x00-\x20]|(?:^|/)\.{1,2}(?:/|$)#', $decoded) || str_contains($decoded, '//')
            || ($path !== $decoded && preg_match('#%2f|%5c|%25#i', $path))) return '';
        if (!preg_match('#\A/CRM(?:/([a-z0-9-]{1,80}))?/?\z#', $path, $match)) return '';
        $page = $match[1] ?? 'home';
        if (in_array($page, self::SIGN_IN_PAGES, true)) return '';
        parse_str($parts['query'] ?? '', $query);
        $safe = [];
        foreach (self::QUERY_KEYS as $key) {
            if (isset($query[$key]) && is_scalar($query[$key]) && preg_match('/^[a-zA-Z0-9_,.:-]{1,100}$/', (string) $query[$key])) {
                $safe[$key] = (string) $query[$key];
            }
        }
        $fragment = $parts['fragment'] ?? '';
        if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_-]{0,79}$/', $fragment)) $fragment = '';
        return '/' . $page . ($safe ? '?' . http_build_query($safe, '', '&', PHP_QUERY_RFC3986) : '') . ($fragment !== '' ? '#' . $fragment : '');
    }
}
