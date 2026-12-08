<?php
namespace CrmNext\Modules\Tasks;

use CrmNext\Core\Hooks;
use CrmNext\Modules\RichEditor\CrmRichContent;

final class TaskService
{
    public static function text($value, int $max = 5000): string
    {
        if (!is_scalar($value)) throw new \InvalidArgumentException('Texte invalide.');
        $text = trim(sanitize_textarea_field((string)$value));
        if (mb_strlen($text) > $max) throw new \InvalidArgumentException('Le texte est trop long.');
        return $text;
    }
    private static function key(string $key): void
    {
        if (!preg_match('/^[a-zA-Z0-9-]{16,80}$/D',$key)) throw new \InvalidArgumentException('Identifiant de requête invalide.');
    }
    public static function read(int $id): array { $task=TaskStore::read($id); TaskAccess::authorize($task); return $task; }

    public static function create(array $input, string $key): array
    {
        TaskAccess::admitted(); self::key($key);
        $type=(string)($input['type']??'general');
        return TaskStore::locked('create:'.get_current_user_id().':'.$key,static function() use($input,$key,$type){
            global $wpdb;
            $slug=hash('sha256',get_current_user_id().':'.$key);
            $existing=(int)$wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_type='tp_task' AND post_name=%s AND post_status='private' LIMIT 1",$slug));
            if ($existing) {
                $saved=self::read($existing);
                if (!hash_equals($saved['create_hash']??'',hash('sha256',wp_json_encode($input)))) throw new \DomainException('Cette création a déjà été enregistrée avec un autre contenu.',409);
                return self::present($saved);
            }
            if (!TaskAccess::canCreate($type)) throw new \RuntimeException('Vous ne pouvez pas créer ce type de tâche.',403);
            $definition=TaskTypes::get($type);
            $configured=array_key_exists('custom_values',$input) || $definition['version']>1 || !isset(TaskTypes::defaults()[$type]);
            if ($configured && (int)($input['type_version']??0)!==$definition['version']) throw new \DomainException('Ce type de tâche a changé. Fermez puis rouvrez la création pour charger ses nouveaux champs.',409);
            $task=['id'=>0,'type'=>$type,'workflow_version'=>1,'version'=>1,'status'=>'new','creator_id'=>get_current_user_id(),
                'created_at'=>time(),'updated_at'=>time(),'started_at'=>0,'closed_at'=>0,'status_reason'=>'','outcome'=>'', 'items'=>[]];
            if ($configured) $task['type_definition']=$definition;
            $task=self::fields($task,$input);
            $task=TaskPolicy::initial($task,(string)($input['status']??'new'),self::text($input['status_reason']??''));
            $task['create_hash']=hash('sha256',wp_json_encode($input));
            $workflow=TaskTypes::handler($task);
            if ($workflow) $workflow::created($task);
            $createdId = 0;
            try {
                return TaskStore::transaction(static function() use($task,$slug,$key,&$createdId){
                    $id=wp_insert_post(wp_slash(['post_type'=>'tp_task','post_status'=>'private','post_title'=>'Tâche interne','post_name'=>$slug,'post_author'=>get_current_user_id()]),true);
                    if (is_wp_error($id) || !$id) throw new \RuntimeException('Création impossible.');
                    $createdId = (int)$id;
                    $task['id']=(int)$id; TaskStore::save($task);
                    $event=TaskStore::event($task,$key,'created',['title'=>$task['title'],'type'=>$task['type'],'status'=>$task['status'],'reason'=>$task['status_reason']]);
                    TaskStore::notify($event,$task,TaskStore::participants($task),'Nouvelle tâche : '.$task['title']);
                    return self::present($task);
                });
            } catch (\Throwable $error) {
                // The new ID was not known when the transaction began. Remove any
                // cached WP/ACF state left by a rolled-back insert before retrying.
                if ($createdId) {
                    clean_post_cache($createdId);
                    if (function_exists('acf_flush_value_cache')) acf_flush_value_cache($createdId);
                }
                throw $error;
            }
        });
    }

    private static function fields(array $task, array $input): array
    {
        if (isset($task['type_definition'])) $task=TaskFields::apply($task,$input);
        $task['title']=self::text($input['title']??'',180);
        $automatic=empty($task['id']) && !empty($task['type_definition']['title_rule']['enabled']) && (($input['title_mode']??'')==='automatic' || $task['title']==='');
        $html=(string)($input['instructions']??'');
        if (strlen($html)>60000) throw new \InvalidArgumentException('La description est trop longue.');
        $task['instructions']=CrmRichContent::sanitize($html);
        $priority=(string)($input['priority']??'normal');
        if (!isset(TaskPolicy::PRIORITIES[$priority])) throw new \InvalidArgumentException('Priorité inconnue.');
        $task['priority']=$priority; $task['due_at']=TaskPolicy::deadline((string)($input['deadline']??''));
        foreach (['assignee_ids','watcher_ids'] as $field) {
            if (!is_array($input[$field]??[]) || count($input[$field]??[])>30) throw new \InvalidArgumentException('Choisissez au maximum 30 membres.');
            $task[$field]=array_values(array_unique(array_map(static fn($id)=>TaskPolicy::integer($id,1,PHP_INT_MAX),$input[$field]??[])));
            foreach ($task[$field] as $id) TaskAccess::member($id);
        }
        $task['owner_id']=TaskPolicy::integer($input['owner_id']??0,1,PHP_INT_MAX);
        if (!in_array($task['owner_id'],$task['assignee_ids'],true)) throw new \InvalidArgumentException('Le responsable doit faire partie des assignés.');
        $task['reviewer_id']=TaskPolicy::integer($input['reviewer_id']??0,0,PHP_INT_MAX);
        if ($task['reviewer_id']) TaskAccess::member($task['reviewer_id']);
        $workflow=TaskTypes::handler($task);
        if ($workflow) $workflow::members($task);
        $task['relations']=self::relations($input['relations']??[],$task['relations']??[]);
        if ($automatic) {
            $links=$task['relations'];$pages=array_column(self::pages(),null,'key');
            foreach ($links as &$link) {
                if ($link['type']==='crm_page') $link['label']=$pages[$link['key']]['label']??'';
                elseif (!in_array($link['type'],['website','website_page'],true)) $link['label']=get_the_title((int)$link['key']);
                else $link['label']=$link['label']?:$link['key'];
            }
            unset($link);
            $values=TaskFields::present($task['type_definition']['fields'],$task['custom_values'],$links);
            $task['title']=TaskTitles::render($task['type_definition'],$values,$links);
        }
        if ($task['title']==='') throw new \InvalidArgumentException('Donnez un titre à la tâche.');
        // The application's checks of its own types (hook tasks.fields: callable(array $task, array $input): array).
        foreach (Hooks::all('tasks.fields') as $check) $task=$check($task,$input);
        if ($workflow) $task=$workflow::items($task,$input);
        return $task;
    }

    /** CRM pages a task can link to, [['key' => permission, 'label' => …, 'url' => …], …] (hook tasks.pages). */
    public static function pages(): array
    {
        $pages=Hooks::get('tasks.pages');
        return $pages ? $pages() : [];
    }

    private static function relations($values, array $previous): array
    {
        if (!is_array($values) || count($values)>50) throw new \InvalidArgumentException('Ajoutez au maximum 50 objets liés.');
        $result=[]; $old=[];
        foreach ($previous as $row) $old[$row['type'].':'.$row['key']]=$row;
        foreach ($values as $row) {
            $type=sanitize_key($row['type']??''); $key=(string)($row['key']??'');
            if (isset($old[$type.':'.$key])) { $result[$type.':'.$key]=$old[$type.':'.$key]; continue; }
            if ($type==='crm_page') {
                if (!in_array($key,array_column(self::pages(),'key'),true)) throw new \InvalidArgumentException('Page CRM inconnue.');
                $label='';
            } elseif (in_array($type,['website','website_page'],true)) {
                $key=esc_url_raw($key,['https','http']);
                if (!$key || strlen($key)>191 || !filter_var($key,FILTER_VALIDATE_URL) || parse_url($key,PHP_URL_USER) || parse_url($key,PHP_URL_PASS)) throw new \InvalidArgumentException('Adresse de page invalide (191 caractères maximum).');
                $label=self::text($row['label']??'',180);
            } else {
                if (!in_array($type,array_diff(array_keys(TaskTypes::relationTypes()),['crm_page','website_page','website']),true)
                    || !ctype_digit($key) || get_post_type((int)$key)!==$type || !TaskAccess::record((int)$key)) throw new \RuntimeException('Objet lié inaccessible.',403);
                $key=(string)(int)$key; $label='';
            }
            $result[$type.':'.$key]=['type'=>$type,'key'=>$key,'label'=>$label];
        }
        return array_values($result);
    }

    public static function mutate(int $id, int $version, string $key, string $operation, array $input): array
    {
        self::key($key);
        return TaskStore::locked((string)$id,static function() use($id,$version,$key,$operation,$input){
            $task=self::read($id);
            $requestHash=hash('sha256',wp_json_encode($input));
            if (TaskStore::receipt($id,$key,$operation,$requestHash)) return self::present($task);
            if ($task['version']!==$version) throw new \DomainException('La tâche a changé. Rechargez-la avant de réessayer ; votre brouillon est conservé.',409);
            $workflow=TaskTypes::operation($operation);
            $target=$workflow ? $workflow::target($input) : 0;
            $change=static function() use($task,$key,$operation,$input,$workflow,$target,$requestHash){
                return TaskStore::transaction(static function() use($task,$key,$operation,$input,$workflow,$target,$requestHash){
                    $before=$task; $eventData=[]; $notice=null;
                    if ($operation==='save') {
                        if (!TaskAccess::manager($task)) throw new \RuntimeException('Modification réservée au responsable ou au demandeur.',403);
                        if (in_array($task['status'],TaskPolicy::TERMINAL,true)) throw new \DomainException('Rouvrez la tâche avant de la modifier.',409);
                        if ($task['status']==='needs_review') throw new \DomainException('Reprenez le travail avant de modifier la demande soumise.',409);
                        $task=self::fields($task,$input);
                        $eventData=['changed'=>array_keys(array_filter($task,static fn($value,$field)=>($before[$field]??null)!==$value,ARRAY_FILTER_USE_BOTH))];
                    } elseif ($operation==='transition') {
                        $reason=self::text($input['reason']??'');
                        $task=TaskPolicy::transition($task,(string)($input['status']??''),$reason,TaskAccess::manager($task),TaskAccess::assignee($task),get_current_user_id()===$task['reviewer_id']);
                        $eventData=['from'=>$before['status'],'to'=>$task['status'],'reason'=>$reason];
                    } elseif ($target) {
                        [$task,$eventData,$notice]=$workflow::operate($task,$operation,$input,$target);
                    } else throw new \InvalidArgumentException('Action inconnue.');
                    $task['version']++;$task['updated_at']=time();TaskStore::save($task);
                    $event=TaskStore::event($task,$key,$operation,$eventData+['version'=>$task['version'],'request_hash'=>$requestHash]);
                    // One recipient/event receipt even when the workflow's own recipients participate in the task.
                    $participants=array_diff(TaskStore::participants($task),$notice ? $notice($event,$task) : []);
                    TaskStore::notify($event,$task,$participants,$task['title'].' · '.TaskPolicy::STATUSES[$task['status']]);
                    return self::present($task);
                },array_filter([$task['id'],$target]));
            };
            return $target ? $workflow::lock($target,$change) : $change();
        });
    }

    public static function present(array $task, bool $detail = true): array
    {
        $task['workflow']=TaskTypes::workflow($task);
        TaskAccess::authorize($task);
        unset($task['create_hash']);
        $task['assignees']=array_map(static fn($id)=>['id'=>$id,'name'=>get_userdata($id)->display_name??'Ancien membre'],$task['assignee_ids']);
        $task['overdue']=$task['due_at'] && $task['due_at']<time() && !in_array($task['status'],TaskPolicy::TERMINAL,true);
        $task['permissions']=['manage'=>TaskAccess::manager($task),'work'=>TaskAccess::assignee($task),'review'=>get_current_user_id()===$task['reviewer_id']];
        // The application's own permissions (hook tasks.permissions: callable(array $task): array).
        foreach (Hooks::all('tasks.permissions') as $permissions) $task['permissions']+=$permissions($task);
        $workflow=TaskTypes::handler($task);
        $task['progress']=$workflow ? $workflow::progress($task) : ['resolved'=>0,'total'=>count($task['items'])];
        if (!$detail) return array_intersect_key($task,array_flip(['id','title','type','status','priority','due_at','updated_at','assignees','owner_id','creator_id','reviewer_id','overdue','outcome','progress','version']));
        foreach ($task['relations'] as &$link) {
            if ($link['type']==='crm_page') { $page=array_column(self::pages(),null,'key')[$link['key']]??null;$link['label']=$page['label']??'Page indisponible';$link['url']=$page['url']??''; }
            elseif (in_array($link['type'],['website','website_page'],true)) { $link['url']=$link['key'];$link['label']=$link['label']?:$link['key']; }
            elseif (TaskAccess::record((int)$link['key'])) { $link['label']=get_the_title((int)$link['key']);$link['url']=self::recordUrl($link['type'],(int)$link['key']); }
            else { $link['label']='Objet inaccessible';$link['url']=''; }
        }
        unset($link);
        if (isset($task['type_definition'])) {
            $task['custom_values']=TaskFields::present($task['type_definition']['fields'],$task['custom_values'],$task['relations']);
            $links=[];foreach ($task['relations'] as $link) $links[$link['type'].':'.$link['key']]=$link;
            foreach ($task['extra_relations'] as &$link) $link=$links[$link['type'].':'.$link['key']];
            unset($link);
        }
        if ($workflow) $task=$workflow::present($task);
        return $task;
    }

    public static function history(int $id, int $before = 0): array
    {
        self::read($id);
        $labels=['created'=>'Tâche créée','save'=>'Mission modifiée','transition'=>'Statut modifié','comment'=>'Commentaire ajouté']+array_merge(...Hooks::all('tasks.history_labels'));
        $filters=Hooks::all('tasks.history_payload');
        return array_map(static function($row) use($labels,$filters){
            $row['label']=$labels[$row['event_type']]??'Tâche modifiée';
            $row['actor_name']=get_userdata((int)$row['actor_id'])->display_name??'Ancien membre';
            $payload=$row['payload'];unset($payload['request_hash']);
            // The application hides what its events must not show (hook tasks.history_payload).
            foreach ($filters as $filter) $payload=$filter($payload);
            $row['payload']=$payload;return $row;
        },TaskStore::history($id,$before));
    }

    /** A linked record's CRM page, from the application's paths (hook tasks.record_paths: type => path before the id). */
    public static function recordUrl(string $type, int $id): string
    {
        $paths=array_merge(...Hooks::all('tasks.record_paths'));
        return isset($paths[$type]) ? home_url('/CRM/'.$paths[$type].$id) : '';
    }
}
