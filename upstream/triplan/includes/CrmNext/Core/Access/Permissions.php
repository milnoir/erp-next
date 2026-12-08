<?php

namespace CrmNext\Core\Access;

class Permissions
{
    public static function currentUserHasAnyRole(array $roles): bool
    {
        $user = function_exists('wp_get_current_user') ? wp_get_current_user() : null;
        $user_roles = [];

        if (is_object($user) && isset($user->roles) && is_array($user->roles)) {
            $user_roles = $user->roles;
        }

        if (!empty(array_intersect($user_roles, $roles))) {
            return true;
        }

        // Configured CRM roles can use ordinary module actions. Administrator-only
        // operations still use their existing role/capability checks.
        if (count($roles) > 1 && is_object($user) && $user instanceof \WP_User) {
            $action = is_string($_REQUEST['action'] ?? null) ? $_REQUEST['action'] : '';
            $permissions = CrmAjaxAccess::permissions($action, $_POST + $_GET);
            foreach ($permissions ?? [] as $permission) {
                if (CrmAccess::explicitlyAllows($permission)) return true;
            }
        }

        // Compatibility fallback for legacy codepaths and PHPUnit stubs that
        // still model role checks through current_user_can().
        if (function_exists('current_user_can')) {
            foreach ($roles as $role) {
                if (current_user_can($role)) {
                    return true;
                }
            }
        }

        return false;
    }
}
