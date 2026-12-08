<?php
namespace CrmNext\Modules\Tasks;

/** Plain-text templates only; tokens never execute expressions, PHP or HTML. */
final class TaskTitles
{
    public static function variables(array $type): array
    {
        $out=['type'=>'Type de tâche'];
        if (!empty($type['allow_objects'])) {
            $out['objects']='Tous les objets liés';
            foreach (TaskTypes::objectTypes($type) as $kind) $out['objects:'.$kind]=TaskTypes::relationTypes()[$kind];
        }
        $walk=static function(array $fields,string $prefix='',string $label='') use (&$walk,&$out,$type): void {
            foreach ($fields as $field) {
                $path=$prefix.$field['id'];$caption=$label.$field['label'];
                if ($field['kind']==='repeater') $walk($field['fields'],$path.'.',$caption.' · ');
                elseif ($field['kind']!=='object' || in_array($field['object_type'],TaskTypes::objectTypes($type),true)) $out['field:'.$path]=$caption;
            }
        };
        $walk($type['fields']);return $out;
    }

    public static function rule($input,array $type): array
    {
        if (!is_array($input)) throw new \InvalidArgumentException('Règle de titre invalide.');
        $rule=['enabled'=>($input['enabled']??false)===true,'template'=>TaskService::text($input['template']??'',500)];
        if (!$rule['enabled']) return $rule;
        if ($rule['template']==='') throw new \InvalidArgumentException('Définissez la structure du titre automatique.');
        $variables=self::variables($type);
        $remaining=preg_replace_callback('/\{\{\s*([^{}]+?)\s*\}\}/u',static function($match) use($variables){
            if (!isset($variables[trim($match[1])])) throw new \InvalidArgumentException('Une variable du titre n’existe plus. Modifiez la structure ou désactivez le titre automatique.');
            return '';
        },$rule['template']);
        if (str_contains($remaining,'{{') || str_contains($remaining,'}}')) throw new \InvalidArgumentException('Vérifiez les variables du titre automatique.');
        return $rule;
    }

    /** Receives validated answers and access-checked, resolved links. */
    public static function render(array $type,array $values,array $links): string
    {
        $tokens=['type'=>$type['title']];$parts=[];
        foreach ($links as $link) { $parts['objects'][]=$link['label'];$parts['objects:'.$link['type']][]=$link['label']; }
        $walk=static function(array $fields,array $data,string $prefix='') use (&$walk,&$parts,$type): void {
            foreach ($fields as $field) {
                if (!TaskFields::visible($field,$data,$type) || !array_key_exists($field['id'],$data)) continue;
                $value=$data[$field['id']];$path=$prefix.$field['id'];
                if ($field['kind']==='repeater') { foreach ($value as $row) $walk($field['fields'],$row,$path.'.');continue; }
                if ($field['kind']==='object') $list=array_column(!empty($field['multiple'])?$value:[$value],'label');
                elseif (in_array($field['kind'],['select','multiselect'],true)) { $choices=array_column($field['options'],'label','value');$list=array_map(static fn($v)=>$choices[$v]??'',is_array($value)?$value:[$value]); }
                elseif ($field['kind']==='checkbox') $list=[$value?'Oui':'Non'];
                else $list=[(string)$value];
                foreach ($list as $text) if ($text!=='') $parts['field:'.$path][]=$text;
            }
        };
        $walk($type['fields'],$values);
        foreach ($parts as $key=>$texts) $tokens[$key]=implode(', ',array_unique($texts));
        $title=preg_replace_callback('/\{\{\s*([^{}]+?)\s*\}\}/u',static fn($m)=>$tokens[trim($m[1])]??'',$type['title_rule']['template']??'');
        $title=trim(preg_replace('/\s+/u',' ',sanitize_text_field($title)));
        return mb_strlen($title)>180?mb_substr($title,0,179).'…':$title;
    }
}
