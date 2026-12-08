<?php
namespace {{PHP_NAMESPACE}}\App;

use CrmNext\Core\Access\CrmAjaxAccess;
use CrmNext\Core\Hooks;

/**
 * The project's roles, page permissions and AJAX module map on the CRM Next access core.
 * Permission keys come from the navigation tree (Navigation::tree()): « section » and « section.item ».
 */
final class Access
{
    /** Task records (post type of the tasks module); TaskAccess::PERMISSION is « organisation.tasks ». */
    private const OBJECTS = ['task' => 'organisation.tasks', 'tp_task' => 'organisation.tasks'];

    /** No CRM page shows object history yet: only administrators read a history without a record. */
    private const HISTORY = 'configuration.object-history';

    /** AJAX actions of the generic modules and the permission each needs. */
    private const GROUPS = [
        'configuration.menu-builder' => 'crm_menus_list crm_menus_save crm_menus_delete crm_menus_conflicts crm_menus_resolve',
        'configuration.users' => 'crm_invite_user crm_save_user_access crm_delete_role crm_user_password crm_archive_user',
    ];

    /** Personal CRM services: any admitted user; each service checks the object, the user and its nonce. */
    private const PERSONAL = [
        'triplan_assignments', 'triplan_assignment_inbox', 'triplan_task_comments', 'triplan_task_comment_file',
        'get_crm_user_tasks', 'retry_crm_user_task',
        'triplan_rich_members', 'triplan_rich_profile', 'triplan_rich_image',
        'crm_profile_request', 'crm_profile_cancel', 'crm_profile_confirm_phone',
    ];

    public static function register(): void
    {
        // Roles the project ships with, after « administrator » (slug => label). Add the project's roles here.
        Hooks::add('roles.built_in', []);
        if (class_exists(\CrmNext\Modules\Menus\CrmMenus::class)) {
            Hooks::provide('access.menu_role', [\CrmNext\Modules\Menus\CrmMenus::class, 'roleAccess']);
            Hooks::add('roles.delete_cleanup', [\CrmNext\Modules\Menus\CrmMenus::class, 'forgetRole']);
        }
        Hooks::provide('access.permission_keys', [Navigation::class, 'permissions']);
        Hooks::provide('access.menu_tree', [Navigation::class, 'tree']);
        Hooks::add('access.admin_only', 'configuration.task-types', 'configuration.menu-builder', self::HISTORY);
        if (class_exists(\CrmNext\Modules\PersonalPages\CrmProfile::class)) {
            // The email change confirmation link opens before sign-in; « Mon calendrier » is every user's own.
            Hooks::add('access.public_pages', 'profile-verify');
            Hooks::add('access.open_pages', 'calendar');
        }
        Hooks::provide('access.ajax_permissions', [self::class, 'ajaxPermissions']);
        Hooks::provide('access.object_permission', [self::class, 'objectPermission']);
        Hooks::provide('access.record_permission', [self::class, 'recordPermission']);
        // Records with history and presence (post type => label). Add the project's record types here.
        Hooks::provide('records.types', [self::class, 'recordTypes']);
        // Every CRM role edits records under a lease (the presence endpoint): the built-in roles and those created in
        // the CRM, read once WordPress has loaded its roles.
        add_action('init', [self::class, 'presenceRoles']);
    }

    public static function recordTypes(): array
    {
        $types = [];
        if (class_exists(\CrmNext\Modules\Contacts\CrmNextContacts::class)) $types[\CrmNext\Modules\Contacts\ContactChannels::postType()] = 'Contact';
        return $types;
    }

    public static function presenceRoles(): void
    {
        Hooks::add('presence.roles', ...array_keys(\CrmNext\Core\Access\CrmRoles::manageable()));
    }

    /** Null denotes an unrelated/public action. [] denotes personal CRM services. */
    public static function ajaxPermissions(string $action, array $request): ?array
    {
        if (in_array($action, self::PERSONAL, true)) return [];
        if ($action === 'query-attachments' && isset($request['query']['crmRichScope'])) return [];
        // Polling is a shared CRM service; the handler still checks the role and the nonce.
        if ($action === 'triplan_record_presence' && ($request['operation'] ?? 'poll') === 'poll') return [];
        if ($action === 'triplan_record_presence' || $action === 'triplan_object_history') {
            $id = (int) ($request['object_id'] ?? $request['id'] ?? 0);
            return $id ? CrmAjaxAccess::recordPermissions($id) : [self::HISTORY];
        }
        foreach (self::GROUPS as $permission => $actions) {
            if (in_array($action, explode(' ', $actions), true)) return [$permission];
        }
        // The agenda and the contacts: the permission of their CRM page (navigation tree).
        foreach ([\CrmNext\Modules\Calendar\CrmNextCalendar::class, \CrmNext\Modules\Contacts\CrmNextContacts::class] as $module) {
            if (class_exists($module) && $action === $module::ACTION) return [$module::permission()];
        }
        return null;
    }

    public static function objectPermission(string $type, array $request = []): string
    {
        if (class_exists(\CrmNext\Modules\Contacts\CrmNextContacts::class) && $type === \CrmNext\Modules\Contacts\ContactChannels::postType()) {
            return \CrmNext\Modules\Contacts\CrmNextContacts::permission();
        }
        return self::OBJECTS[$type] ?? '';
    }

    public static function recordPermission(int $id): string
    {
        return self::objectPermission((string) get_post_type($id));
    }
}
