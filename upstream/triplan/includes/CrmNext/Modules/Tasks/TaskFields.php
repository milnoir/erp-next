<?php
namespace CrmNext\Modules\Tasks;

/** Bounded, declarative task forms. Never executes configuration as code or HTML. */
final class TaskFields
{
    public const KINDS=['text'=>'Texte court','textarea'=>'Texte long','number'=>'Nombre','select'=>'Choix unique','multiselect'=>'Choix multiples','checkbox'=>'Case à cocher','date'=>'Date','object'=>'Objet lié','repeater'=>'Groupe répétable'];
    private static function id($id): string
    {
        if (!is_string($id) || !preg_match('/^[a-z][a-z0-9_]{0,39}$/D',$id) || in_array($id,['constructor','prototype','__proto__'],true)) throw new \InvalidArgumentException('Identifiant de champ invalide.');
        return $id;
    }
    public static function schema($rows, int $depth=0, int &$count=0): array
    {
        if (!is_array($rows) || count($rows)>30) throw new \InvalidArgumentException('Ajoutez au maximum 30 champs.');
        $out=[];$seen=[];
        foreach ($rows as $row) {
            if (!is_array($row) || ++$count>60) throw new \InvalidArgumentException('Le formulaire contient trop de champs.');
            $id=self::id($row['id']??null);$kind=$row['kind']??'';$label=TaskService::text($row['label']??'',120);
            if (isset($seen[$id]) || !isset(self::KINDS[$kind]) || !$label || ($depth && $kind==='repeater')) throw new \InvalidArgumentException('Vérifiez le nom, le type et les doublons des champs.');
            $field=['id'=>$id,'kind'=>$kind,'label'=>$label,'required'=>($row['required']??false)===true,'help'=>TaskService::text($row['help']??'',500)];
            if (!empty($row['visible_when'])) {
                $condition=$row['visible_when'];$source=$seen[$condition['field']??'']??null;
                if (!$source || $source['kind']!=='select' || !in_array($condition['value']??null,array_column($source['options'],'value'),true)) throw new \InvalidArgumentException('La condition doit utiliser un choix unique situé avant ce champ.');
                $field['visible_when']=['field'=>$source['id'],'value'=>$condition['value']];
            }
            if (in_array($kind,['select','multiselect'],true)) {
                $choices=$row['options']??[];$options=[];
                if (!is_array($choices) || !$choices || count($choices)>100) throw new \InvalidArgumentException('Ajoutez entre 1 et 100 choix.');
                foreach ($choices as $choice) {
                    $value=self::id($choice['value']??null);$text=TaskService::text($choice['label']??'',120);
                    if (!$text || isset($options[$value])) throw new \InvalidArgumentException('Chaque choix doit avoir un nom et une valeur unique.');
                    $options[$value]=['value'=>$value,'label'=>$text];
                }
                $field['options']=array_values($options);
            }
            if ($kind==='number') {
                foreach (['min','max'] as $bound) if (isset($row[$bound]) && $row[$bound]!=='') {
                    if (!is_numeric($row[$bound]) || !is_finite((float)$row[$bound]) || abs((float)$row[$bound])>1e12) throw new \InvalidArgumentException('Limite numérique invalide.');
                    $field[$bound]=0+$row[$bound];
                }
                if (isset($field['min'],$field['max']) && $field['min']>$field['max']) throw new \InvalidArgumentException('Le minimum doit précéder le maximum.');
                $field['integer']=($row['integer']??false)===true;
            }
            if ($kind==='object') {
                if (!isset(TaskTypes::relationTypes()[$row['object_type']??''])) throw new \InvalidArgumentException('Choisissez le type d’objet du champ.');
                $field+=['object_type'=>$row['object_type'],'multiple'=>($row['multiple']??false)===true,'upcoming'=>($row['upcoming']??false)===true];
            }
            if ($kind==='repeater') $field['fields']=self::schema($row['fields']??[],$depth+1,$count);
            $out[]=$field;$seen[$id]=$field;
        }
        return $out;
    }
    public static function visible(array $field, array $values, array $type): bool
    {
        if ($field['kind']==='object' && !in_array($field['object_type'],TaskTypes::objectTypes($type),true)) return false;
        $condition=$field['visible_when']??null;
        return !$condition || ($values[$condition['field']]??null)===$condition['value'];
    }
    public static function values(array $fields, $input, array $type, array &$relations): array
    {
        if (!is_array($input) || array_diff(array_keys($input),array_column($fields,'id'))) throw new \InvalidArgumentException('Le formulaire contient des champs inconnus.');
        $out=[];
        foreach ($fields as $field) {
            $id=$field['id'];$value=$input[$id]??null;
            if (!self::visible($field,$out,$type)) continue;
            $empty=$value===null || $value==='' || $value===[];
            if (($field['required']??false) && ($empty || ($field['kind']==='checkbox' && $value!==true))) throw new \InvalidArgumentException('Complétez « '.$field['label'].' ».');
            if ($empty) continue;
            switch ($field['kind']) {
                case 'text': case 'textarea': $value=TaskService::text($value,$field['kind']==='text'?500:10000);break;
                case 'number':
                    if (!is_numeric($value) || !is_finite((float)$value) || abs((float)$value)>1e12 || (!empty($field['integer']) && floor((float)$value)!=(float)$value)
                        || (isset($field['min']) && $value<$field['min']) || (isset($field['max']) && $value>$field['max'])) throw new \InvalidArgumentException('Nombre invalide : '.$field['label'].'.');
                    $value=0+$value;break;
                case 'select': case 'multiselect':
                    $list=$field['kind']==='select'?[$value]:$value;
                    if (!is_array($list) || array_filter($list,static fn($v)=>!is_string($v)) || array_diff($list,array_column($field['options'],'value'))) throw new \InvalidArgumentException('Choix invalide : '.$field['label'].'.');
                    $value=$field['kind']==='select'?$value:array_values(array_unique($value));break;
                case 'checkbox': if (!is_bool($value)) throw new \InvalidArgumentException('Case à cocher invalide.');break;
                case 'date':
                    $date=is_string($value)?\DateTimeImmutable::createFromFormat('!Y-m-d',$value):false;
                    if (!$date || $date->format('Y-m-d')!==$value) throw new \InvalidArgumentException('Date invalide : '.$field['label'].'.');break;
                case 'object':
                    $list=!empty($field['multiple'])?$value:[$value];$clean=[];
                    if (!is_array($list) || count($list)>50) throw new \InvalidArgumentException('Trop d’objets liés.');
                    foreach ($list as $object) {
                        if (!is_array($object)) throw new \InvalidArgumentException('Objet lié invalide.');
                        $ref=self::reference($object,$field['object_type']);
                        $relations[]=$ref;$clean[]=['key'=>$ref['key'],'label'=>$ref['label']];
                    }
                    $value=!empty($field['multiple'])?$clean:($clean[0]??null);break;
                case 'repeater':
                    if (!is_array($value) || count($value)>30) throw new \InvalidArgumentException('Ajoutez au maximum 30 lignes.');
                    $rows=[];foreach ($value as $row) $rows[]=self::values($field['fields'],$row,$type,$relations);$value=$rows;break;
            }
            if (($field['required']??false) && $value==='') throw new \InvalidArgumentException('Complétez « '.$field['label'].' ».');
            $out[$id]=$value;
        }
        return $out;
    }
    private static function reference(array $object, string $type): array
    {
        if (!is_scalar($object['key']??null)) throw new \InvalidArgumentException('Objet lié invalide.');
        $key=(string)$object['key'];
        if (in_array($type,['website','website_page'],true)) $key=esc_url_raw($key,['https','http']);
        elseif ($type!=='crm_page' && ctype_digit($key)) $key=(string)(int)$key;
        return ['type'=>$type,'key'=>$key,'label'=>TaskService::text($object['label']??'',180)];
    }
    public static function apply(array $task, array &$input): array
    {
        $definition=$task['type_definition'];$refs=[];
        $task['custom_values']=self::values($definition['fields'],$input['custom_values']??$task['custom_values']??[],$definition,$refs);
        $extra=$input['extra_relations']??$task['extra_relations']??[];
        if (!is_array($extra) || count($extra)>50) throw new \InvalidArgumentException('Objets liés invalides.');
        $allowed=TaskTypes::objectTypes($definition);
        foreach ($extra as $ref) if (!is_array($ref) || !in_array($ref['type']??'',$allowed,true)) throw new \InvalidArgumentException('Ce type de tâche n’accepte pas cet objet lié.');
        $extra=array_map(static fn($ref)=>self::reference($ref,$ref['type']),$extra);
        $task['extra_relations']=$extra;$input['relations']=array_merge($refs,$extra);
        $workflow=TaskTypes::handler($task);
        if ($workflow) $input=$workflow::input($task,$input);
        return $task;
    }
    /** Display reference labels through the same access check as the linked-object list. */
    public static function present(array $fields, array $values, array $links): array
    {
        $byKey=[];foreach ($links as $link) $byKey[$link['type'].':'.$link['key']]=$link;
        foreach ($fields as $field) {
            $id=$field['id'];if (!isset($values[$id])) continue;
            if ($field['kind']==='repeater') $values[$id]=array_map(static fn($row)=>self::present($field['fields'],$row,$links),$values[$id]);
            if ($field['kind']==='object') {
                $rows=!empty($field['multiple'])?$values[$id]:[$values[$id]];
                foreach ($rows as &$row) $row['label']=$byKey[$field['object_type'].':'.$row['key']]['label']??'Objet inaccessible';
                unset($row);$values[$id]=!empty($field['multiple'])?$rows:$rows[0];
            }
        }
        return $values;
    }
}
