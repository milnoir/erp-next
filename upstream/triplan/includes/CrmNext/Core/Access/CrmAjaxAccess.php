<?php
namespace CrmNext\Core\Access;

use CrmNext\Core\Hooks;

/** Additional module boundary; existing nonces, object scopes and action capabilities still apply. */
final class CrmAjaxAccess
{
    /**
     * The module permissions of an AJAX action, from the application (hook access.ajax_permissions).
     * Null denotes an unrelated/public action. [] denotes personal CRM services.
     */
    public static function permissions(string $action, array $request): ?array
    {
        $resolver = Hooks::get('access.ajax_permissions');
        return $resolver ? $resolver($action, $request) : null;
    }

    /** The permission to create an object of this type (hook access.object_permission), or ''. */
    public static function objectPermission(string $type, array $request = []): string
    {
        $resolver = Hooks::get('access.object_permission');
        return $resolver ? $resolver($type, $request) : '';
    }

    /** The module permission of an existing record (hook access.record_permission), or ''. */
    public static function recordPermission(int $id): string
    {
        $resolver = Hooks::get('access.record_permission');
        return $resolver ? $resolver($id) : '';
    }

    /** Any one of these permissions opens the record (hook access.record_permissions). */
    public static function recordPermissions(int $id): array
    {
        $resolver = Hooks::get('access.record_permissions');
        return $resolver ? $resolver($id) : [self::recordPermission($id)];
    }

    /** Workers must recheck the initiating user's current grants, never the cron user. */
    public static function recordsAllowed(int $owner, array $ids): bool
    {
        $user = function_exists('get_userdata') ? get_userdata($owner) : ($owner === (int) get_current_user_id() ? wp_get_current_user() : null);
        if (!$user || !CrmAccess::admitted($user)) return false;
        foreach ($ids as $id) {
            $allowed = false;
            foreach (self::recordPermissions((int) $id) as $permission) if (CrmAccess::allows($permission, $user)) $allowed = true;
            if (!$allowed) return false;
        }
        return true;
    }

    public static function guard(): void
    {
        $action = isset($_REQUEST['action']) && is_string($_REQUEST['action']) ? sanitize_key($_REQUEST['action']) : '';
        if ($action === '') return;
        $permissions = self::permissions($action, $_POST + $_GET);
        if ($permissions === null) return;
        if (!CrmAccess::admitted() || ($permissions && !CrmAccess::any($permissions))) self::deny();
        // Never trust a selected tab/type to authorize another module's record, including bulk writes.
        // The application names the request fields that carry record ids (hook access.record_fields).
        $fields = Hooks::all('access.record_fields');
        foreach ($fields as $field) {
            $raw = $_POST[$field] ?? $_GET[$field] ?? null;
            if ($raw === null) continue;
            $ids = is_array($raw) ? $raw : (json_decode((string) wp_unslash($raw), true) ?? explode(',', (string) $raw));
            foreach ((array) $ids as $id) if (is_scalar($id) && (int) $id > 0 && !CrmAccess::any(self::recordPermissions((int) $id))) self::deny();
        }
        // Records an action reaches without naming them in those fields (hook access.record_targets).
        $targets = Hooks::get('access.record_targets');
        foreach ($targets ? $targets($action, $_POST + $_GET) : [] as $id) {
            if (!CrmAccess::any(self::recordPermissions($id))) self::deny();
        }
    }

    private static function deny(): void
    {
        wp_send_json_error(['message' => 'Vous n’avez pas accès à ce module.', 'code' => 'crm_module_denied', 'redirect' => CrmAccess::deniedUrl()], 403);
        exit;
    }
}
