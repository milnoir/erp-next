<?php
namespace CrmNext\Modules\Tasks;

/** A private WP identity/ACF document, with transactional indexes and durable receipts. */
final class TaskStore
{
    /** Stored name of the notifications column that points a notification at a record instead of its task (0: the task). */
    public const RECORD_COLUMN = 'edition_id';

    public static function table(string $suffix): string { global $wpdb; return $wpdb->prefix . 'triplan_assignment_' . $suffix; }

    public static function install(): void
    {
        if (get_option('triplan_assignments_schema') === '1') return;
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        $collate = $wpdb->get_charset_collate();
        $schemas = [
            'index'=>"task_id bigint unsigned NOT NULL, title varchar(180) NOT NULL, task_type varchar(32) NOT NULL, status varchar(24) NOT NULL, priority varchar(16) NOT NULL, due_at bigint unsigned NOT NULL DEFAULT 0, updated_at bigint unsigned NOT NULL, PRIMARY KEY (task_id), KEY status_due (status,due_at,task_id), KEY task_type (task_type,task_id)",
            'members'=>"task_id bigint unsigned NOT NULL, user_id bigint unsigned NOT NULL, PRIMARY KEY (task_id,user_id), KEY user_tasks (user_id,task_id)",
            'links'=>"task_id bigint unsigned NOT NULL, object_type varchar(32) NOT NULL, object_key varchar(191) NOT NULL, PRIMARY KEY (task_id,object_type,object_key), KEY object_tasks (object_type,object_key,task_id)",
            'events'=>"id bigint unsigned NOT NULL AUTO_INCREMENT, task_id bigint unsigned NOT NULL, request_key varchar(80) NOT NULL, actor_id bigint unsigned NOT NULL, event_type varchar(32) NOT NULL, payload longtext NOT NULL, created_at bigint unsigned NOT NULL, PRIMARY KEY (id), UNIQUE KEY task_request (task_id,request_key), KEY task_history (task_id,id)",
            'notifications'=>"id bigint unsigned NOT NULL AUTO_INCREMENT, event_id bigint unsigned NOT NULL, task_id bigint unsigned NOT NULL, user_id bigint unsigned NOT NULL, ".self::RECORD_COLUMN." bigint unsigned NOT NULL DEFAULT 0, message varchar(500) NOT NULL, created_at bigint unsigned NOT NULL, read_at bigint unsigned NOT NULL DEFAULT 0, PRIMARY KEY (id), UNIQUE KEY event_recipient (event_id,user_id), KEY inbox (user_id,read_at,id)",
        ];
        foreach ($schemas as $suffix=>$schema) {
            $table = self::table($suffix);
            dbDelta("CREATE TABLE $table (\n" . str_replace(['PRIMARY KEY (', ', '], ['PRIMARY KEY  (', ",\n"], $schema) . "\n) ENGINE=InnoDB $collate;");
            if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($table))) !== $table) throw new \RuntimeException('Installation du stockage des tâches impossible.');
        }
        update_option('triplan_assignments_schema', '1', false);
    }

    public static function locked(string $key, callable $callback)
    {
        global $wpdb;
        $lock = 'tp_task_' . substr(hash('sha256', home_url('/') . ':' . $key),0,40);
        if ((int)$wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s,5)', $lock)) !== 1) throw new \RuntimeException('Cette tâche est en cours d’enregistrement. Réessayez.', 409);
        try { return $callback(); } finally { $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $lock)); }
    }

    public static function transaction(callable $callback, array $postIds = [])
    {
        global $wpdb;
        // A workflow's record change and its receipt must commit together, including WordPress metadata.
        $tables = array_merge([$wpdb->posts, $wpdb->postmeta], array_map([self::class,'table'], ['index','members','links','events','notifications']));
        foreach ($tables as $table) {
            $engine = $wpdb->get_var($wpdb->prepare('SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s', $table));
            if (strtoupper((string)$engine) !== 'INNODB') throw new \RuntimeException('Les tâches nécessitent des tables InnoDB. Contactez un administrateur.',503);
        }
        if ($wpdb->query('START TRANSACTION') === false) throw new \RuntimeException('Transaction indisponible.');
        try {
            $result = $callback();
            if ($wpdb->query('COMMIT') === false) throw new \RuntimeException('Enregistrement non confirmé.');
            return $result;
        } catch (\Throwable $error) {
            $wpdb->query('ROLLBACK');
            foreach ($postIds as $id) { clean_post_cache($id); if (function_exists('acf_flush_value_cache')) acf_flush_value_cache($id); }
            throw $error;
        }
    }

    public static function read(int $id): array
    {
        if ($id <= 0 || get_post_type($id) !== 'tp_task' || get_post_status($id) !== 'private') throw new \RuntimeException('Tâche indisponible.', 404);
        wp_cache_delete($id, 'post_meta');
        $data = json_decode((string)get_post_meta($id, 'task_data', true), true);
        if (!is_array($data) || empty($data['version'])) throw new \RuntimeException('Tâche indisponible.', 404);
        return $data;
    }

    public static function save(array $task): void
    {
        global $wpdb;
        $id = $task['id']; $json = wp_json_encode($task, JSON_UNESCAPED_UNICODE);
        update_post_meta($id, 'task_data', wp_slash($json));
        update_post_meta($id, '_task_data', 'field_triplan_task_data');
        wp_cache_delete($id, 'post_meta');
        if (get_post_meta($id, 'task_data', true) !== $json) throw new \RuntimeException('La tâche n’a pas été enregistrée.');
        self::check($wpdb->replace(self::table('index'), ['task_id'=>$id,'title'=>$task['title'],'task_type'=>$task['type'],
            'status'=>$task['status'],'priority'=>$task['priority'],'due_at'=>$task['due_at'],'updated_at'=>$task['updated_at']]));
        self::check($wpdb->delete(self::table('members'), ['task_id'=>$id]));
        foreach (self::participants($task) as $user) self::check($wpdb->insert(self::table('members'), ['task_id'=>$id,'user_id'=>$user]));
        self::check($wpdb->delete(self::table('links'), ['task_id'=>$id]));
        $links = [];
        foreach ($task['relations'] as $link) $links[$link['type'].':'.$link['key']] = $link;
        $workflow = TaskTypes::handler($task);
        if ($workflow) foreach ($workflow::links($task) as $link) $links[$link['type'].':'.$link['key']] = $link;
        foreach ($links as $link) self::check($wpdb->insert(self::table('links'), ['task_id'=>$id,'object_type'=>$link['type'],'object_key'=>$link['key']]));
    }

    public static function participants(array $task): array
    {
        return array_values(array_unique(array_filter(array_map('intval', array_merge($task['assignee_ids'], $task['watcher_ids'] ?? [], [$task['creator_id'],$task['reviewer_id']])))));
    }

    public static function receipt(int $id, string $key, string $operation, string $hash): bool
    {
        global $wpdb;
        $row=$wpdb->get_row($wpdb->prepare('SELECT actor_id,event_type,payload FROM '.self::table('events').' WHERE task_id=%d AND request_key=%s',$id,$key),ARRAY_A);
        if (!$row) return false;
        $payload=json_decode($row['payload'],true);
        if ((int)$row['actor_id']!==get_current_user_id() || $row['event_type']!==$operation || !hash_equals($payload['request_hash']??'', $hash)) throw new \DomainException('Cet identifiant correspond à une autre opération.',409);
        return true;
    }

    public static function event(array $task, string $key, string $type, array $payload): int
    {
        global $wpdb;
        self::check($wpdb->insert(self::table('events'), ['task_id'=>$task['id'],'request_key'=>$key,'actor_id'=>get_current_user_id(),
            'event_type'=>$type,'payload'=>wp_json_encode($payload),'created_at'=>time()]));
        return (int)$wpdb->insert_id;
    }

    public static function notify(int $event, array $task, array $users, string $message, int $record = 0): void
    {
        global $wpdb;
        foreach (array_unique(array_filter(array_map('intval',$users))) as $user) {
            if ($user === get_current_user_id()) continue;
            self::check($wpdb->insert(self::table('notifications'), ['event_id'=>$event,'task_id'=>$task['id'],'user_id'=>$user,
                self::RECORD_COLUMN=>$record,'message'=>mb_substr($message,0,500),'created_at'=>time(),'read_at'=>0]));
        }
    }

    public static function listing(array $filters, bool $all): array
    {
        global $wpdb;
        $where = ['p.post_type=\'tp_task\'', 'p.post_status=\'private\'']; $args=[];
        if (!$all || ($filters['scope'] ?? '') === 'mine') { $where[]='EXISTS (SELECT 1 FROM '.self::table('members').' m WHERE m.task_id=i.task_id AND m.user_id=%d)'; $args[]=get_current_user_id(); }
        foreach (['type'=>'task_type','priority'=>'priority'] as $filter=>$column) if (!empty($filters[$filter])) { $where[]="i.$column=%s"; $args[]=sanitize_key($filters[$filter]); }
        if (!empty($filters['search'])) { $where[]='i.title LIKE %s'; $args[]='%'.$wpdb->esc_like(mb_substr((string)$filters['search'],0,180)).'%'; }
        if (!empty($filters['overdue'])) { $where[]="i.due_at>0 AND i.due_at<%d AND i.status NOT IN ('completed','canceled')"; $args[]=time(); }
        if (!empty($filters['object_type']) && !empty($filters['object_key'])) { $where[]='EXISTS (SELECT 1 FROM '.self::table('links').' l WHERE l.task_id=i.task_id AND l.object_type=%s AND l.object_key=%s)'; $args[]=sanitize_key($filters['object_type']); $args[]=mb_substr((string)$filters['object_key'],0,191); }
        $sql=' FROM '.self::table('index')." i JOIN {$wpdb->posts} p ON p.ID=i.task_id WHERE ".implode(' AND ',$where);
        $countSql='SELECT i.status, COUNT(*) AS total'.$sql.' GROUP BY i.status';
        $counts=$wpdb->get_results($args ? $wpdb->prepare($countSql,...$args) : $countSql,ARRAY_A);
        if (!empty($filters['status'])) { $sql.=' AND i.status=%s';$args[]=sanitize_key($filters['status']); }
        $total=(int)$wpdb->get_var($args ? $wpdb->prepare('SELECT COUNT(*)'.$sql,...$args) : 'SELECT COUNT(*)'.$sql);
        $size=in_array((int)($filters['length']??20),[20,50,100,200],true)?(int)($filters['length']??20):20;
        $start=max(0,min(10000000,(int)($filters['start']??0)));
        $sort=['id'=>'task_id','title'=>'title','updated_at'=>'updated_at','due_at'=>'due_at','status'=>'status','type'=>'task_type','priority'=>'priority'][$filters['sort']??'updated_at']??'updated_at';
        $direction=($filters['direction']??'desc')==='asc'?'ASC':'DESC';
        $query='SELECT i.task_id'.$sql." ORDER BY i.$sort $direction,i.task_id DESC LIMIT %d OFFSET %d";
        $ids=$wpdb->get_col($wpdb->prepare($query,...array_merge($args,[$size,$start])));
        return ['ids'=>array_map('intval',$ids),'total'=>$total,'counts'=>array_column($counts,'total','status')];
    }

    /** The index rows of the tasks due in [from, to) (epochs), canceled ones aside, by due time: the user's own unless all (#1116). */
    public static function due(int $from, int $to, bool $all, int $limit = 500): array
    {
        global $wpdb;
        $sql='SELECT i.task_id,i.title,i.status,i.priority,i.due_at FROM '.self::table('index')." i JOIN {$wpdb->posts} p ON p.ID=i.task_id"
            ." WHERE p.post_type='tp_task' AND p.post_status='private' AND i.due_at>=%d AND i.due_at<%d AND i.status<>'canceled'";
        $args=[max(1,$from),$to];
        if (!$all) { $sql.=' AND EXISTS (SELECT 1 FROM '.self::table('members').' m WHERE m.task_id=i.task_id AND m.user_id=%d)'; $args[]=get_current_user_id(); }
        $rows=$wpdb->get_results($wpdb->prepare($sql.' ORDER BY i.due_at,i.task_id LIMIT %d',...array_merge($args,[max(1,min(500,$limit))])),ARRAY_A);
        if (!is_array($rows)) throw new \RuntimeException('Le stockage des tâches est indisponible. Réessayez.');
        return $rows;
    }

    public static function history(int $id, int $before = 0): array
    {
        global $wpdb;
        $rows=$wpdb->get_results($wpdb->prepare('SELECT id,actor_id,event_type,payload,created_at FROM '.self::table('events').' WHERE task_id=%d AND id<%d ORDER BY id DESC LIMIT 50',$id,$before ?: PHP_INT_MAX),ARRAY_A);
        return array_map(static function($row){$row['payload']=json_decode($row['payload'],true);return $row;},$rows);
    }

    private static function check($result): void { if ($result === false) throw new \RuntimeException('Le stockage des tâches est indisponible. Réessayez.'); }
}
