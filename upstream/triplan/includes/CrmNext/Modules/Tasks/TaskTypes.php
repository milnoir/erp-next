<?php
namespace CrmNext\Modules\Tasks;

use CrmNext\Core\Hooks;
use CrmNext\Core\I18n\CrmNextLocale;

/** Versioned form definitions. Tasks retain a snapshot; catalogue edits affect new work. */
final class TaskTypes
{
    public const OPTION = 'triplan_assignment_types';
    public const ICONS = ['fa-list-check'=>'Liste','fa-users'=>'Équipe','fa-code'=>'Code','fa-bug'=>'Bug','fa-bullhorn'=>'Communication','fa-calendar'=>'Calendrier','fa-phone'=>'Appel','fa-map-location-dot'=>'Destination','fa-clipboard-check'=>'Contrôle','fa-file-lines'=>'Document','fa-lightbulb'=>'Idée','fa-flag'=>'Objectif','fa-gear'=>'Configuration','fa-star'=>'Étoile','fa-briefcase'=>'Mission','fa-globe'=>'Site web'];

    public static function defaults(): array
    {
        $base=['version'=>1,'active'=>true,'allow_objects'=>true,'object_types'=>[],'fields'=>[],'title_rule'=>['enabled'=>false,'template'=>''],'automation'=>['kind'=>'standard']];
        $types=['general'=>['id'=>'general','title'=>'Tâche générale','icon'=>'fa-list-check','color'=>'#64748b']+$base];
        // The application's built-in types (hook tasks.default_types), after the general one.
        foreach (array_merge(...Hooks::all('tasks.default_types')) as $id=>$type) $types[$id]=$type+$base;
        return $types;
    }
    public static function all(): array
    {
        $saved=get_option(self::OPTION,[]);
        $types=is_array($saved)?array_replace(self::defaults(),$saved):self::defaults();
        foreach ($types as &$type) unset($type['_receipt']);
        return $types;
    }
    public static function get(string $id): ?array { return self::all()[$id]??null; }
    public static function labels(): array { return array_map(static fn($type)=>$type['title'],self::all()); }
    /** Types as shown to the user: a built-in type keeps its title in the user's language until it is renamed (#1047). */
    public static function shown(array $types): array
    {
        $defaults=self::defaults();
        foreach ($types as $id=>&$type) if (isset($defaults[$id],$type['title'])) $type['title']=CrmNextLocale::shown((string)$type['title'],(string)$defaults[$id]['title']);
        return $types;
    }
    /** Object types a task can link to, type => label (hook tasks.relation_types). */
    public static function relationTypes(): array { return array_merge(...Hooks::all('tasks.relation_types')); }
    /** Automated workflows, kind => TaskWorkflow class (hook tasks.workflows). */
    public static function workflows(): array { return array_merge(...Hooks::all('tasks.workflows')); }
    /** A built-in type without a saved definition keeps the workflow named after it. */
    public static function workflow(array $task): string { return $task['type_definition']['automation']['kind']??(isset(self::workflows()[$task['type']])?$task['type']:'standard'); }
    /** The task's workflow class, or null for a standard task. */
    public static function handler(array $task): ?string { return self::workflows()[self::workflow($task)]??null; }
    /** The workflow class that handles an item operation, or null. */
    public static function operation(string $operation): ?string
    {
        foreach (self::workflows() as $workflow) if (in_array($operation,$workflow::operations(),true)) return $workflow;
        return null;
    }
    public static function objectTypes(array $type): array { return empty($type['allow_objects'])?[]:($type['object_types']?:array_keys(self::relationTypes())); }

    public static function save(array $input, string $key): array
    {
        TaskAccess::admitted();
        if (!TaskAccess::admin()) throw new \RuntimeException('Configuration réservée aux administrateurs.',403);
        if (!preg_match('/^[a-zA-Z0-9-]{16,80}$/D',$key)) throw new \InvalidArgumentException('Identifiant de requête invalide.');
        $id=(string)($input['id']??'');
        $builtIn=implode('|',array_map(static fn($type)=>preg_quote((string)$type,'/'),array_keys(self::defaults())));
        if (!preg_match('/^('.$builtIn.'|custom_[a-f0-9]{12})$/D',$id)) throw new \InvalidArgumentException('Identifiant de type invalide.');
        return TaskStore::locked('type-catalogue',static function() use($input,$id,$key){
            // A previous PHP request may have populated the option cache before the lock.
            wp_cache_delete(self::OPTION,'options');
            $saved=(array)get_option(self::OPTION,[]); $old=$saved[$id]??self::defaults()[$id]??null;
            $hash=hash('sha256',wp_json_encode($input));
            if (($old['_receipt']['key']??'')===$key) {
                if (!hash_equals($old['_receipt']['hash'],$hash)) throw new \DomainException('Cette requête a déjà un autre contenu.',409);
                unset($old['_receipt']);return $old;
            }
            if ((int)($input['version']??0)!==(int)($old['version']??0)) throw new \DomainException('Ce type a changé. Rechargez sa configuration avant de réessayer.',409);
            if (!$old && count(self::all())>=100) throw new \InvalidArgumentException('Le catalogue contient déjà 100 types.');
            $title=TaskService::text($input['title']??'',100);
            // A built-in type's translated title sent back unchanged keeps its French default (#1047).
            if (isset(self::defaults()[$id])) $title=CrmNextLocale::stored($title,(string)self::defaults()[$id]['title']);
            if ($title==='') throw new \InvalidArgumentException('Nommez ce type de tâche.');
            $icon=(string)($input['icon']??'');$color=(string)($input['color']??'');
            if (!isset(self::ICONS[$icon]) || !preg_match('/^#[a-fA-F0-9]{6}$/D',$color)) throw new \InvalidArgumentException('Choisissez une icône et une couleur valides.');
            $objects=$input['object_types']??[];
            if (!is_array($objects) || array_filter($objects,static fn($v)=>!is_string($v)) || array_diff($objects,array_keys(self::relationTypes()))) throw new \InvalidArgumentException('Type d’objet inconnu.');
            $type=['id'=>$id,'version'=>($old['version']??0)+1,'title'=>$title,'icon'=>$icon,'color'=>strtolower($color),
                'active'=>($input['active']??true)===true,'allow_objects'=>($input['allow_objects']??true)===true,'object_types'=>array_values(array_unique($objects))];
            $type['fields']=TaskFields::schema($input['fields']??[]);
            $type['title_rule']=TaskTitles::rule($input['title_rule']??['enabled'=>false,'template'=>''],$type);
            $automation=$input['automation']??['kind'=>'standard'];
            $workflows=self::workflows();
            if (!is_array($automation) || !in_array($automation['kind']??'',array_merge(['standard'],array_keys($workflows)),true)) throw new \InvalidArgumentException('Automatisation inconnue.');
            $type['automation']=['kind'=>$automation['kind']];
            if (isset($workflows[$automation['kind']])) $type['automation']+=$workflows[$automation['kind']]::automation($automation,$type);
            $saved[$id]=$type+['_receipt'=>['key'=>$key,'hash'=>$hash]];
            if (!update_option(self::OPTION,$saved,false)) throw new \RuntimeException('Configuration non enregistrée. Réessayez.');
            return $type;
        });
    }
}
