<?php

namespace CrmNext\Core\Access;

use CrmNext\Core\Hooks;
use CrmNext\Core\I18n\CrmNextLocale;

/**
 * Single source of truth for the CRM staff roles that can be managed from the
 * in-CRM Users page (/CRM/users). Role slugs stay lowercase.
 */
final class CrmRoles
{
    public const CUSTOM_OPTION = 'triplan_crm_custom_roles';
    public const LABEL_OPTION = 'triplan_crm_role_labels';
    /**
     * Manageable CRM roles => French label. Order = seniority.
     */
    public static function manageable(): array
    {
        $roles = self::core();
        foreach ((array) get_option(self::CUSTOM_OPTION, []) as $slug => $label) {
            if (get_role($slug)) $roles[$slug] = $label;
        }
        return array_replace($roles, array_intersect_key((array) get_option(self::LABEL_OPTION, []), $roles));
    }

    /**
     * manageable() as shown to the user: a built-in role keeps its name in the user's language until someone
     * renames it (#1047). Logic and storage keep manageable().
     */
    public static function shown(): array
    {
        $core = self::core();
        $roles = self::manageable();
        foreach ($roles as $slug => $label) if (isset($core[$slug])) $roles[$slug] = CrmNextLocale::shown((string) $label, (string) $core[$slug]);
        return $roles;
    }

    /** Built-in roles: administrator, then the application's own (hook roles.built_in), in seniority order. */
    public static function core(): array
    {
        return array_replace(['administrator' => 'Administrateur'], ...Hooks::all('roles.built_in'));
    }

    public static function isManageable(string $role): bool
    {
        return array_key_exists($role, self::manageable());
    }

    public static function hasStaffRole(array $roles): bool
    {
        return (bool) array_intersect($roles, array_keys(self::manageable()));
    }

    public static function label(string $role): string
    {
        return self::manageable()[$role] ?? ucfirst($role);
    }

    /** Whether the current user manages roles and menus. */
    public static function canManage(): bool { return current_user_can('manage_options') && current_user_can('promote_users'); }

    /** Serialize assignment/deletion and last-active-administrator checks (users, roles and menus). */
    public static function locked(callable $operation)
    {
        global $wpdb;
        $key = 'triplan-users-' . md5($wpdb->prefix);
        if ((int) $wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 5)', $key)) !== 1) throw new \RuntimeException('Une modification est en cours. Réessayez.');
        try { return $operation(); }
        finally { $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $key)); }
    }

    /**
     * Make sure the built-in CRM roles exist (administrator ships with WP).
     * add_role() is a no-op when the role already exists.
     */
    public static function ensure_roles(): void
    {
        foreach (self::core() as $slug => $label) {
            if ($slug !== 'administrator' && get_role($slug) === null) {
                add_role($slug, $label, ['read' => true]);
            }
        }
    }

    /**
     * The first manageable CRM role held by a user (defaults to their WP role).
     */
    public static function primary_role(\WP_User $user): string
    {
        foreach (array_keys(self::manageable()) as $role) {
            if (in_array($role, (array) $user->roles, true)) {
                return $role;
            }
        }

        return (string) ($user->roles[0] ?? '');
    }

    /** Names only: creating or renaming a role never changes access capabilities. */
    public static function saveName(string $slug, string $name): string
    {
        $name = trim(sanitize_text_field($name));
        // A built-in role's translated name sent back unchanged keeps its French default (#1047).
        if (isset(self::core()[$slug])) $name = CrmNextLocale::stored($name, (string) self::core()[$slug]);
        if ($name === '' || mb_strlen($name) > 80) throw new \InvalidArgumentException('Le nom du rôle doit contenir de 1 à 80 caractères.');
        foreach (self::manageable() as $existing => $label) {
            if ($existing !== $slug && mb_strtolower($label) === mb_strtolower($name)) throw new \InvalidArgumentException('Ce nom de rôle existe déjà.');
        }
        $custom = (array) get_option(self::CUSTOM_OPTION, []);
        if ($slug === '') {
            $slug = 'crm_' . substr(sanitize_key(sanitize_title($name)), 0, 64);
            if ($slug === 'crm_' || get_role($slug)) throw new \InvalidArgumentException('Ce rôle existe déjà ou son nom est invalide.');
            if (!add_role($slug, $name, ['read' => true])) throw new \RuntimeException('Création du rôle impossible.');
            $custom[$slug] = $name;
            update_option(self::CUSTOM_OPTION, $custom, false);
        } else {
            if (!self::isManageable($slug) || !get_role($slug)) throw new \InvalidArgumentException('Rôle introuvable.');
            $registry = wp_roles();
            $registry->roles[$slug]['name'] = $name;
            $registry->role_names[$slug] = $name;
            update_option($registry->role_key, $registry->roles);
            $labels = (array) get_option(self::LABEL_OPTION, []);
            $labels[$slug] = $name;
            update_option(self::LABEL_OPTION, $labels, false);
        }
        return $slug;
    }

    /**
     * The application refuses a role it still uses (hook roles.delete_guard: throws
     * \InvalidArgumentException) and forgets its own settings of a deleted role (hook roles.delete_cleanup).
     */
    public static function deleteEmpty(string $slug): void
    {
        $custom = (array) get_option(self::CUSTOM_OPTION, []);
        if (!isset($custom[$slug]) || isset(self::core()[$slug])) throw new \InvalidArgumentException('Les rôles système ne peuvent pas être supprimés.');
        if (get_users(['role' => $slug, 'number' => 1, 'fields' => 'ID'])) throw new \InvalidArgumentException('Réaffectez les utilisateurs de ce rôle avant de le supprimer.');
        if (get_option('default_role') === $slug) throw new \InvalidArgumentException('Le rôle par défaut ne peut pas être supprimé.');
        foreach (Hooks::all('roles.delete_guard') as $guard) $guard($slug);
        remove_role($slug);
        foreach (Hooks::all('roles.delete_cleanup') as $cleanup) $cleanup($slug);
        $access = (array) get_option(CrmAccess::OPTION, []);
        unset($access[$slug]);
        update_option(CrmAccess::OPTION, $access, false);
        unset($custom[$slug]);
        update_option(self::CUSTOM_OPTION, $custom, false);
        $labels = (array) get_option(self::LABEL_OPTION, []);
        unset($labels[$slug]);
        update_option(self::LABEL_OPTION, $labels, false);
    }
}
