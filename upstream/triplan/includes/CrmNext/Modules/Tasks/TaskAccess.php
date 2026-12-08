<?php
namespace CrmNext\Modules\Tasks;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Access\CrmAjaxAccess;
use CrmNext\Core\Hooks;

final class TaskAccess
{
    public const PERMISSION = 'organisation.tasks';
    public static function admitted(): void { if (!CrmAccess::allows(self::PERMISSION)) throw new \RuntimeException('Accès aux tâches refusé.',403); }
    public static function admin(): bool { return in_array('administrator',(array)wp_get_current_user()->roles,true); }
    public static function manager(array $task): bool { return self::admin() || in_array(get_current_user_id(),[$task['creator_id'],$task['owner_id']],true); }
    public static function assignee(array $task): bool { return in_array(get_current_user_id(),$task['assignee_ids'],true); }
    public static function authorize(array $task): void
    {
        self::admitted();
        if (!self::admin() && !in_array(get_current_user_id(),TaskStore::participants($task),true)) throw new \RuntimeException('Vous ne participez pas à cette tâche.',403);
    }
    public static function canCreate(string $type): bool
    {
        $definition=TaskTypes::get($type);
        if (!CrmAccess::allows(self::PERMISSION) || !$definition || !$definition['active']) return false;
        $workflow=TaskTypes::workflows()[$definition['automation']['kind']]??null;
        if (!$workflow || self::admin()) return true;
        return $workflow::creator();
    }
    /** A linked record is visible with its module's permissions; hook tasks.record_permissions sets them per post type. */
    public static function record(int $id): bool
    {
        $type=get_post_type($id);
        $permissions=array_merge(...Hooks::all('tasks.record_permissions'))[(string)$type] ?? CrmAjaxAccess::recordPermissions($id);
        return $id > 0 && !in_array(get_post_status($id),[false,'trash','auto-draft'],true) && CrmAccess::any($permissions);
    }
    public static function member(int $id): void
    {
        $user = get_userdata($id);
        if (!$user || !CrmAccess::allows(self::PERMISSION,$user)) throw new \InvalidArgumentException('Choisissez un membre actif ayant accès aux tâches.');
    }
}
