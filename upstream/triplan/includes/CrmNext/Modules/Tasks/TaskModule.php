<?php
namespace CrmNext\Modules\Tasks;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\I18n\CrmNextLocale;
use CrmNext\Core\Access\CrmRoles;
use CrmNext\Core\App;
use CrmNext\Core\Hooks;

final class TaskModule
{
    public static function boot(): void
    {
        add_action('init',[self::class,'register']);
        add_action('init',static function(){
            if (!CrmAccess::admitted()) return;
            try { TaskStore::install(); }
            catch (\Throwable $error) { error_log(App::name().' tasks schema: '.$error->getMessage()); }
        },20);
        add_action('acf/init',static function(){
            if (function_exists('acf_add_local_field_group')) acf_add_local_field_group(['key'=>'group_triplan_task','title'=>'Tâche interne',
                'fields'=>[['key'=>'field_triplan_task_data','name'=>'task_data','label'=>'État géré par le service','type'=>'textarea','readonly'=>1,'disabled'=>1]],
                'location'=>[[['param'=>'post_type','operator'=>'==','value'=>'tp_task']]]]);
        });
        // Titles of the tasks and task types in saved tab groups (#1677): a task's for its participants, a type's as the page shows it.
        Hooks::add('tabs.names',['task'=>static function(array $ids): array {
            $names=[];
            foreach ($ids as $id) try { $names[$id]=(string)TaskService::read((int)$id)['title']; } catch (\Throwable $error) { continue; }
            return $names;
        },'task-type'=>static function(array $ids): array {
            TaskAccess::admitted();
            return array_column(array_intersect_key(TaskTypes::shown(TaskTypes::all()),array_flip($ids)),'title','id');
        }]);
        add_action('wp_ajax_triplan_assignments',[self::class,'ajax']);
        add_action('wp_ajax_triplan_assignment_inbox',[self::class,'inboxAjax']);
        TaskComments::boot();
        TaskCalendar::boot();
        CommentMentions::boot();
    }
    public static function register(): void
    {
        register_post_type('tp_task',['label'=>'Tâches','public'=>false,'publicly_queryable'=>false,'show_ui'=>false,'show_in_rest'=>false,
            'exclude_from_search'=>true,'rewrite'=>false,'query_var'=>false,'supports'=>[],
            'capabilities'=>['create_posts'=>'do_not_allow','edit_posts'=>'do_not_allow','read_private_posts'=>'do_not_allow'],'map_meta_cap'=>true]);
    }
    public static function config(): array
    {
        TaskAccess::admitted(); $members=[]; $roles=CrmRoles::shown();
        // The application's member facts (hook tasks.member: callable(WP_User $user): array).
        $facts=Hooks::all('tasks.member');
        foreach (get_users(['role__in'=>array_keys($roles),'orderby'=>'display_name','order'=>'ASC']) as $user) {
            $name=trim(($user->first_name??'').' '.($user->last_name??'')) ?: $user->display_name;
            if (!CrmAccess::allows(TaskAccess::PERMISSION,$user)) continue;
            $member=['id'=>(int)$user->ID,'name'=>$name,'roles'=>array_values(array_intersect_key($roles,array_flip((array)$user->roles)))];
            foreach ($facts as $fact) $member+=$fact($user);
            $members[]=$member;
        }
        $types=TaskTypes::shown(TaskTypes::all());
        // Built-in lists and default names in the user's language (#1047); keys stay the stored values.
        return ['statuses'=>CrmNextLocale::labels(TaskPolicy::STATUSES,'tâche'),'types'=>array_map(static fn($type)=>$type['title'],$types),'type_definitions'=>$types,'field_kinds'=>CrmNextLocale::labels(TaskFields::KINDS),'type_icons'=>CrmNextLocale::labels(TaskTypes::ICONS,'icône'),'priorities'=>CrmNextLocale::labels(TaskPolicy::PRIORITIES),'members'=>$members,
            'initial_statuses'=>array_map(static fn($type)=>CrmNextLocale::labels(TaskPolicy::initialStatuses($type),'tâche'),array_combine(array_keys($types),array_keys($types))),
            'relation_types'=>TaskTypes::relationTypes(),
            // The automations a type can use besides « standard » (hook tasks.workflows).
            'workflows'=>array_keys(TaskTypes::workflows()),
            'create_types'=>array_values(array_filter(array_keys($types),[TaskAccess::class,'canCreate'])),
            'pages'=>TaskService::pages(),'admin'=>TaskAccess::admin(),'roles'=>TaskAccess::admin()?CrmRoles::shown():[]]
            // The application's own settings (hook tasks.config: callable(): array).
            +array_merge(...array_map(static fn($extra)=>$extra(),Hooks::all('tasks.config')));
    }
    public static function ajax(): void
    {
        self::respond(static function(){
            TaskAccess::admitted(); $op=sanitize_key($_POST['operation']??'list');$id=absint($_POST['id']??0);
            $raw=(string)wp_unslash($_POST['payload']??'{}');
            if (strlen($raw)>250000) throw new \InvalidArgumentException('La requête est trop volumineuse.');
            $input=json_decode($raw,true);
            if (!is_array($input)) throw new \InvalidArgumentException('Requête invalide.');
            if ($op==='config') return self::config();
            if ($op==='list') {
                foreach (['start','length'] as $pageKey) if (isset($_POST[$pageKey])) $input[$pageKey]=absint($_POST[$pageKey]);
                $result=TaskStore::listing($input,TaskAccess::admin());
                $result['rows']=array_map(static fn($id)=>TaskService::present(TaskService::read($id),false),$result['ids']);unset($result['ids']);
                return $result+['data'=>$result['rows'],'recordsFiltered'=>$result['total'],'recordsTotal'=>$result['total']];
            }
            if ($op==='read') return ['task'=>TaskService::present(TaskService::read($id))];
            if ($op==='history') return ['rows'=>TaskService::history($id,absint($input['before']??0))];
            // The application's own operations (hook tasks.operations: operation => callable(int $id, array $input): array).
            $operations=array_merge(...Hooks::all('tasks.operations'));
            if (isset($operations[$op])) return $operations[$op]($id,$input);
            if ($op==='lookup') return self::lookup($input);
            $key=(string)($_POST['request_key']??'');
            if ($op==='type_save') { TaskTypes::save($input,$key); return self::config(); }
            if ($op==='create') return ['task'=>TaskService::create($input,$key)];
            return ['task'=>TaskService::mutate($id,absint($_POST['version']??0),$key,$op,$input)];
        });
    }
    /** Object picker rows (hook tasks.lookup: callable(array $input): array, the application's catalogues). */
    public static function lookup(array $input): array
    {
        $lookup=Hooks::get('tasks.lookup');
        if (!$lookup) throw new \InvalidArgumentException('Type d’objet inconnu.');
        return $lookup($input);
    }
    public static function inboxAjax(): void
    {
        self::respond(static function(){
            if (!CrmAccess::admitted()) throw new \RuntimeException('Accès refusé.',403);
            global $wpdb; $user=get_current_user_id();$table=TaskStore::table('notifications');
            if (($_POST['operation']??'list')==='read') {
                $result=$wpdb->update($table,['read_at'=>time()],['id'=>absint($_POST['id']??0),'user_id'=>$user]);
                if ($result===false) throw new \RuntimeException('Lecture non enregistrée.');
            }
            $before=absint($_POST['before']??0)?:PHP_INT_MAX;
            $rows=$wpdb->get_results($wpdb->prepare("SELECT * FROM $table WHERE user_id=%d AND read_at=0 AND id<%d ORDER BY id DESC LIMIT 51",$user,$before),ARRAY_A);
            $more=count($rows)>50;$rows=array_slice($rows,0,50);$next=$rows?(int)end($rows)['id']:0;$out=[];
            $events=[];$ids=array_values(array_unique(array_map('intval',array_column($rows,'event_id'))));
            if ($ids) foreach ((array)$wpdb->get_results('SELECT id,event_type,payload FROM '.TaskStore::table('events').' WHERE id IN ('.implode(',',$ids).')',ARRAY_A) as $event) $events[(int)$event['id']]=$event;
            // Task-less notices of the application (hook tasks.notice_links): event type => callable(payload): url, rechecked as the reader.
            // A registration that is not a list is ignored, so one bad entry never breaks the bell for everyone.
            $links=[];foreach (Hooks::all('tasks.notice_links') as $added) if (is_array($added)) $links=array_merge($links,$added);
            foreach ($rows as $row) {
                try {
                    $event=$events[(int)$row['event_id']]??[];$payload=json_decode((string)($event['payload']??''),true);$payload=is_array($payload)?$payload:[];
                    $record=(int)$row[TaskStore::RECORD_COLUMN];
                    if (!(int)$row['task_id']) {
                        // Comment mentions (#1411) and the application's notices carry no task: the link is rechecked as the reader.
                        $type=(string)($event['event_type']??'');
                        if ($type===CommentMentions::EVENT) $url=CommentMentions::url($payload);
                        elseif (isset($links[$type])) $url=(string)($links[$type])($payload);
                        else continue;
                        // No text without a link that passed the reader's check: an empty link hides the row.
                        if ($url==='') continue;
                    } elseif ($record) {
                        // A record notification opens that record (its type: hook tasks.notice_type).
                        if (!TaskAccess::record($record)) continue;
                        $url=TaskService::recordUrl((string)Hooks::get('tasks.notice_type',''),$record);
                    } else {
                        TaskService::read((int)$row['task_id']);$url=home_url('/CRM/tasks?task_id='.(int)$row['task_id']);
                        if (($event['event_type']??'')==='comment' && !empty($payload['comment_id'])) $url=add_query_arg('comment_id',(int)$payload['comment_id'],$url);
                    }
                    $out[]=['id'=>(int)$row['id'],'message'=>$row['message'],'created_at'=>(int)$row['created_at'],'url'=>$url];
                } catch (\Throwable $error) { /* Revoked task/record access never leaks notification text. */ }
            }
            return ['rows'=>$out,'has_more'=>$more,'before'=>$next];
        });
    }
    private static function respond(callable $callback): void
    {
        if (!check_ajax_referer('triplan_nonce','nonce',false)) { wp_send_json_error(['message'=>'Session expirée. Rechargez la page.'],403);return; }
        try { wp_send_json_success($callback()); }
        catch (\Throwable $error) {
            $code=in_array($error->getCode(),[403,404,409,503],true)?$error->getCode():($error instanceof \InvalidArgumentException ? 422 : 500);
            wp_send_json_error(['message'=>$error instanceof \RuntimeException || $error instanceof \InvalidArgumentException || $error instanceof \DomainException ? $error->getMessage() : 'Impossible de terminer cette opération.'],$code);
        }
    }
}
