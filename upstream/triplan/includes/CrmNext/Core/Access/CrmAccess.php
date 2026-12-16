<?php
namespace CrmNext\Core\Access;

use CrmNext\Core\Hooks;

/** CRM admission and module access. Permissions combine within a role, then across roles. */
final class CrmAccess
{
    public const OPTION = 'triplan_crm_role_access';

    public static function boot(): void
    {
        add_action('template_redirect', [self::class, 'guardPage'], -25);
        add_action('admin_init', [CrmAjaxAccess::class, 'guard'], -200);
    }

    public static function role(string $role): array
    {
        // Customer roles must never acquire CRM access, even through stale saved settings.
        if (in_array($role, array_merge(['customer', 'subscriber'], Hooks::all('access.never_admitted')), true)) {
            return ['allowed' => false, 'permissions' => [], 'protected' => false];
        }
        if ($role === 'administrator') return self::legacyRole($role);
        $admission = self::legacyRole($role);
        $menu = self::menuRole($role);
        if ($menu === null) return $admission;
        $menu['allowed'] = $admission['allowed'];
        return $menu;
    }

    /** Compatibility policy used only while the saved menu library is not initialized. */
    public static function legacyRole(string $role): array
    {
        $saved = (array) get_option(self::OPTION, []);
        // Preserve the administrator recovery path; this is not an editable permission.
        if ($role === 'administrator') return ['allowed' => true, 'permissions' => self::permissionKeys(), 'protected' => true];
        if (isset($saved[$role]) && is_array($saved[$role])) return $saved[$role] + ['allowed' => false, 'permissions' => [], 'protected' => false];
        if (!isset(CrmRoles::core()[$role])) return ['allowed' => false, 'permissions' => [], 'protected' => false];
        $defaults = Hooks::get('access.default_permissions');
        $keys = $defaults ? $defaults($role, self::permissionKeys()) : [];
        return ['allowed' => true, 'permissions' => array_values($keys), 'protected' => false];
    }

    public static function rolesAdmitted(array $roles): bool
    {
        foreach ($roles as $role) if (self::role($role)['allowed']) return true;
        return false;
    }

    public static function admitted(?\WP_User $user = null): bool
    {
        $user ??= wp_get_current_user();
        return $user->ID > 0 && !UserAccessStatus::blocked((int) $user->ID) && self::rolesAdmitted((array) $user->roles);
    }

    public static function allows(string $permission, ?\WP_User $user = null): bool
    {
        $user ??= wp_get_current_user();
        if (!self::admitted($user) || $permission === '') return false;
        if (in_array('administrator', (array) $user->roles, true)) return true;
        if (in_array($permission, Hooks::all('access.admin_only'), true)) return false;
        $parts = explode('.', $permission);
        $ancestors = [];
        foreach ($parts as $part) $ancestors[] = ($ancestors ? end($ancestors) . '.' : '') . $part;
        foreach ((array) $user->roles as $role) {
            $config = self::role($role);
            if ($config['allowed'] && !array_diff($ancestors, $config['permissions'])) return true;
        }
        return false;
    }

    public static function any(array $permissions): bool
    {
        foreach ($permissions as $permission) if (self::allows($permission)) return true;
        return false;
    }

    public static function explicitlyAllows(string $permission, ?\WP_User $user = null): bool
    {
        $saved = (array) get_option(self::OPTION, []);
        $current = $user ?? wp_get_current_user();
        foreach ((array) $current->roles as $role) {
            if (!isset($saved[$role]) && self::menuRole($role) === null) continue;
            $singleRole = clone $current;
            $singleRole->roles = [$role];
            if (self::allows($permission, $singleRole)) return true;
        }
        return false;
    }

    public static function validate(string $role, bool $allowed, array $permissions): array
    {
        if ($role === 'administrator') throw new \InvalidArgumentException('Les accès du rôle Administrateur sont protégés.');
        if (array_filter($permissions, static fn($value) => !is_string($value)) || array_diff($permissions, self::permissionKeys())) throw new \InvalidArgumentException('Autorisation inconnue.');
        $permissions = array_values(array_unique($permissions));
        foreach ($permissions as $permission) {
            $parent = $permission;
            while (str_contains($parent, '.')) {
                $parent = substr($parent, 0, strrpos($parent, '.'));
                if (!in_array($parent, $permissions, true)) throw new \InvalidArgumentException('Cochez le menu parent avant un sous-menu.');
            }
        }
        return ['allowed' => $allowed, 'permissions' => $permissions, 'protected' => false];
    }

    public static function save(string $role, array $config): void
    {
        $all = (array) get_option(self::OPTION, []);
        $all[$role] = $config;
        update_option(self::OPTION, $all, false);
        if (get_option(self::OPTION) !== $all) throw new \RuntimeException('Les accès n’ont pas pu être enregistrés.');
    }

    /** Resolve linked record pages without consulting the current user's own grants. */
    public static function menuPagePermissions(string $page, array $query = []): array
    {
        $resolver = Hooks::get('access.menu_page_permissions');
        return $resolver ? $resolver($page, $query) : array_filter([self::pagePermission($page, $query)]);
    }

    public static function pagePermission(string $page, array $query = []): string
    {
        $resolver = Hooks::get('access.page_permission');
        return $resolver ? $resolver($page, $query) : self::treePermission($page);
    }

    /** The application's page catalogue (hook access.menu_tree): groups of label, icon and items. */
    public static function menuTree(): array
    {
        $tree = Hooks::get('access.menu_tree');
        return $tree ? $tree() : [];
    }

    /** The permission of the menu tree item whose id is the page (hook access.menu_tree), or ''. */
    public static function treePermission(string $page): string
    {
        foreach (self::menuTree() as $group) foreach ($group['items'] as $item) {
            if ($item['id'] === $page) return $item['permission'];
        }
        return '';
    }

    public static function deniedUrl(): string
    {
        $path = Hooks::get('access.denied_path');
        return home_url($path ? $path() : '/CRM/home?access_denied=1');
    }

    public static function guardPage(): void
    {
        $page = (string) get_query_var('triplan_crm_page');
        if ($page === '' || in_array($page, array_merge(['login', 'password'], Hooks::all('access.public_pages')), true)) return;
        // A page the application lets through before sign-in, such as a personal link that is its own credential.
        foreach (Hooks::all('access.page_bypass') as $bypass) if ($bypass($page)) return;
        if (!is_user_logged_in()) {
            $return = add_query_arg(wp_unslash($_GET), home_url('/CRM/' . $page));
            wp_safe_redirect(add_query_arg('redirect_to', $return, home_url('/CRM/login'))); exit;
        }
        if (!self::admitted()) { wp_safe_redirect(add_query_arg('crm_access_denied', '1', home_url('/'))); exit; }
        // The application's own rule for a page: true lets it through, false denies it, null continues.
        foreach (Hooks::all('access.page_rule') as $rule) {
            $verdict = $rule($page);
            if ($verdict === false) { wp_safe_redirect(self::deniedUrl()); exit; }
            if ($verdict === true) return;
        }
        // Pages every admitted user may open, whatever their module permissions.
        if (in_array($page, array_merge(['profile', 'home'], Hooks::all('access.open_pages')), true)) return;
        if (!self::allows(self::pagePermission($page, $_GET))) {
            wp_safe_redirect(self::deniedUrl()); exit;
        }
    }

    /** The menu library's access for a role (hook access.menu_role), or null while it is not initialized. */
    private static function menuRole(string $role): ?array
    {
        $resolver = Hooks::get('access.menu_role');
        return $resolver ? $resolver($role) : null;
    }

    /** Every permission key of the application's menu tree (hook access.permission_keys). */
    private static function permissionKeys(): array
    {
        $keys = Hooks::get('access.permission_keys');
        return $keys ? $keys() : [];
    }
}
