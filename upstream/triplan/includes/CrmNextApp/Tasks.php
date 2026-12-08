<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Hooks;
use CrmNext\Modules\Tasks\TaskAccess;
use TriplanCRM\Services\Assignments\{CapacityWorkflow, TaskCatalogue};
use TriplanCRM\Services\Tasks\TaskSources;
use TriplanCRM\Support\Admin\CrmMenu;

/**
 * Triplan's task types, linked objects, capacity workflow and job sources for the CRM Next tasks module
 * (CrmNext\Modules\Tasks), moved unchanged (#1048).
 */
final class Tasks
{
    /** Built-in types after the general one (TaskTypes::defaults() adds the common keys). */
    public const DEFAULT_TYPES = [
        'capacity_increase'=>['id'=>'capacity_increase','title'=>'Augmenter la capacité','icon'=>'fa-users','color'=>'#2563eb','object_types'=>['edition'],
            'fields'=>[['id'=>'editions','label'=>'Éditions concernées','kind'=>'repeater','required'=>true,'fields'=>[
                ['id'=>'edition','label'=>'Édition à venir','kind'=>'object','required'=>true,'object_type'=>'edition','upcoming'=>true],
                ['id'=>'capacity','label'=>'Capacité totale souhaitée','kind'=>'number','required'=>true,'min'=>1,'max'=>100000,'integer'=>true]]]],
            'automation'=>['kind'=>'capacity_increase','repeater'=>'editions','edition'=>'edition','capacity'=>'capacity']],
        'development'=>['id'=>'development','title'=>'Modification CRM / site','icon'=>'fa-code','color'=>'#7c3aed','object_types'=>['crm_page','website_page'],
            'fields'=>[
                ['id'=>'kind','label'=>'Type de demande','kind'=>'select','required'=>true,'options'=>[['value'=>'bug','label'=>'Bug'],['value'=>'change','label'=>'Changement']]],
                ['id'=>'context','label'=>'Contexte','kind'=>'select','required'=>true,'options'=>[['value'=>'crm','label'=>'CRM'],['value'=>'website','label'=>'Site web']]],
                ['id'=>'crm_pages','label'=>'Pages concernées','kind'=>'object','required'=>true,'multiple'=>true,'object_type'=>'crm_page','visible_when'=>['field'=>'context','value'=>'crm']],
                ['id'=>'website_pages','label'=>'Pages concernées','kind'=>'object','required'=>true,'multiple'=>true,'object_type'=>'website_page','visible_when'=>['field'=>'context','value'=>'website']]]],
    ];

    public static function register(): void
    {
        Hooks::add('tasks.default_types', self::DEFAULT_TYPES);
        Hooks::add('tasks.relation_types', TaskCatalogue::RELATION_TYPES);
        Hooks::add('tasks.workflows', [CapacityWorkflow::KIND => CapacityWorkflow::class]);
        Hooks::provide('tasks.lookup', [TaskCatalogue::class, 'lookup']);
        Hooks::provide('tasks.pages', [self::class, 'pages']);
        // Products and website pages follow their own modules; other records follow CrmAjaxAccess.
        Hooks::add('tasks.record_permissions', ['product'=>['commerce.commerce-catalog'], 'page'=>['configuration.website-content']]);
        Hooks::add('tasks.record_paths', ['edition'=>'edition?edition_id=','lead'=>'lead?lead_id=','contact'=>'contacts?contact_id=',
            'destination'=>'destination-edit?destination_id=','activite'=>'activities?activity_id=','prestataire'=>'prestataires?provider_id=']);
        // Capacity notifications open the edition.
        Hooks::provide('tasks.notice_type', 'edition');
        Hooks::add('tasks.fields', [self::class, 'development']);
        Hooks::add('tasks.member', [self::class, 'member']);
        Hooks::add('tasks.config', [self::class, 'config']);
        Hooks::add('tasks.permissions', [self::class, 'permissions']);
        Hooks::add('tasks.operations', ['edition'=>[CapacityWorkflow::class, 'editionContext'], 'settings'=>[CapacityWorkflow::class, 'settings']]);
        Hooks::add('tasks.history_labels', ['confirm_item'=>'Appels consignés','apply_item'=>'Capacité appliquée','close_item'=>'Capacité indisponible','bilan_resubmitted'=>'Bilan soumis à nouveau']);
        Hooks::add('tasks.history_payload', [self::class, 'historyPayload']);
        TaskSources::register();
    }

    /** Every page of the CRM menu, by its permission. */
    public static function pages(): array
    {
        $pages=[];
        foreach (CrmMenu::all() as $group) foreach ($group['items'] as $item) {
            foreach (array_merge([$item],$item['children']??[]) as $page) if (!empty($page['href'])) $pages[$page['permission']]=['key'=>$page['permission'],'label'=>$page['label'],'url'=>$page['href']];
        }
        return array_values($pages);
    }

    /** Development tasks created before the type catalogue keep their kind, context and pages. */
    public static function development(array $task, array $input): array
    {
        if (!isset($task['type_definition']) && $task['type'] === 'development' && array_key_exists('development', $input)) {
            $spec = $input['development'];
            if (!is_array($spec) || !in_array($spec['kind']??'', ['bug','change'], true)
                || !in_array($spec['context']??'', ['website','crm'], true)) throw new \InvalidArgumentException('Précisez le type de modification et son contexte.');
            $task['development'] = ['kind'=>$spec['kind'], 'context'=>$spec['context']];
        }
        if ($task['type'] === 'development' && !empty($task['development'])) {
            $relationType = $task['development']['context'] === 'crm' ? 'crm_page' : 'website_page';
            if (!$task['relations'] || array_filter($task['relations'], static fn($row)=>$row['type']!==$relationType)) {
                throw new \InvalidArgumentException('Choisissez au moins une page dans le contexte sélectionné.');
            }
        }
        return $task;
    }

    public static function member($user): array
    {
        return ['can_validate_capacity'=>(bool)array_intersect(['administrator','organisateur'],(array)$user->roles) && CrmAccess::allows('organisation.editions',$user)];
    }

    public static function config(): array
    {
        return ['capacity_creators'=>TaskAccess::admin()?(array)get_option(CapacityWorkflow::CREATORS_OPTION,[]):[]];
    }

    public static function permissions(array $task): array
    {
        return ['validate'=>CapacityWorkflow::validator($task)];
    }

    /** Provider contact details stay on the permission-checked edition item; an inaccessible edition hides the event. */
    public static function historyPayload($payload)
    {
        unset($payload['confirmations']);
        if (!empty($payload['edition_id']) && !TaskAccess::record((int)$payload['edition_id'])) $payload=[];
        return $payload;
    }
}
