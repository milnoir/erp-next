<?php
namespace CrmNext\Modules\Dashboards;

use CrmNext\Core\{App, Hooks};
use CrmNext\Core\Access\CrmAccess;

/**
 * CRM Next dashboards (triplan_next_dashboards): access, filter checks, default and saved layouts, each account's
 * versioned preferences, the page context, saving and the request envelope. The application registers its pages,
 * block definitions, own controls, context lists and indicators (hooks dashboards.*, docs/crm-next-core.md);
 * the indicators stay owned by the application's services.
 */
final class CrmNextDashboards
{
    public const META_PREFIX = '_crm_next_dashboard_v1_';

    public static function boot(): void
    {
        if (!App::available()) return;
        add_action('wp_ajax_triplan_next_dashboards', [self::class, 'request']);
        Hooks::add('renderer.config', [self::class, 'config']);
    }

    /** The application's dashboards, in order (hook dashboards.pages: key => {page, label}; page is the CRM page that guards it). */
    public static function pages(): array
    {
        return array_merge([], ...Hooks::all('dashboards.pages'));
    }

    /** TriplanNextConfig.dashboards: the pages in order and the lists the context adds (dashboard-transport.js checks them). */
    public static function config(array $config): array
    {
        $pages = [];
        foreach (self::pages() as $key => $page) $pages[] = ['key' => (string) $key, 'page' => (string) $page['page'], 'label' => (string) $page['label']];
        return $pages ? ['dashboards' => ['pages' => $pages, 'context' => array_map('strval', array_keys(self::lists()))]] : [];
    }

    /** The permission of the CRM page that guards a dashboard. */
    public static function permission(string $page): string
    {
        $pages = self::pages();
        if (!isset($pages[$page])) throw new \InvalidArgumentException('Tableau de bord inconnu.');
        return CrmAccess::pagePermission((string) $pages[$page]['page']);
    }

    private static function authorize(string $page): int
    {
        $permission = self::permission($page);
        if (!App::available() || !is_user_logged_in() || !CrmAccess::allows($permission)) {
            throw new \DomainException('Accès au tableau de bord refusé.', 403);
        }
        return (int) get_current_user_id();
    }

    private static function today(): string { return current_time('Y-m-d'); }

    /** Plain text of a server label (tags removed, entities decoded). */
    public static function label($text): string { return html_entity_decode(wp_strip_all_tags((string) $text), ENT_QUOTES | ENT_HTML5, 'UTF-8'); }

    /** One metric of a block payload, as dashboards.js draws it. */
    public static function metric(string $key, string $label, $value, string $format='number', ?string $currency=null, string $detail=''): array
    {
        return compact('key','label','value','format','currency','detail');
    }

    /** The page's blocks (hook dashboards.definitions: callable(page): [{id, title, kind, cols, rows, controls, defaults, options}]). */
    public static function definitions(string $page): array
    {
        if (!isset(self::pages()[$page])) throw new \InvalidArgumentException('Tableau de bord inconnu.');
        $definitions = Hooks::get('dashboards.definitions');
        return $definitions ? $definitions($page) : [];
    }

    private static function definition(string $page, string $id): array
    {
        foreach (self::definitions($page) as $definition) if ($definition['id'] === $id) return $definition;
        throw new \InvalidArgumentException('Bloc inconnu pour ce tableau de bord.');
    }

    /**
     * A block's filters over its defaults. The module checks the period (start, end) and the choices listed in the
     * definition's options; the application checks its own controls (hook dashboards.filters: control =>
     * callable(value, definition): value, throwing \InvalidArgumentException).
     */
    public static function filters(string $page, string $id, array $input): array
    {
        $definition = self::definition($page,$id); $result = $definition['defaults'];
        $controls = array_merge([], ...Hooks::all('dashboards.filters'));
        foreach ($input as $key=>$value) {
            if (!array_key_exists($key,$result)) throw new \InvalidArgumentException('Filtre non pris en charge : '.$key);
            if (in_array($key,['start','end'],true)) {
                // A block whose default period is empty ('' start and end) makes the period optional.
                $date = is_string($value) ? \DateTimeImmutable::createFromFormat('!Y-m-d',$value) : false;
                if (!($value === '' && $definition['defaults'][$key] === '') && (!$date || $date->format('Y-m-d') !== $value)) throw new \InvalidArgumentException('Période invalide.');
            } elseif (isset($controls[$key])) $value = $controls[$key]($value,$definition);
            elseif (!is_string($value) || !array_key_exists($value,$definition['options'][$key]??[])) throw new \InvalidArgumentException('Valeur de filtre invalide.');
            $result[$key] = $value;
        }
        if (isset($result['start'],$result['end']) && ($result['start']==='') !== ($result['end']==='')) throw new \InvalidArgumentException('Période invalide.');
        if (isset($result['start'],$result['end']) && $result['start']>$result['end']) [$result['start'],$result['end']] = [$result['end'],$result['start']];
        return $result;
    }

    private static function defaults(string $page): array
    {
        $result = ['layout'=>[],'mobileLayout'=>[],'filters'=>[]];
        foreach (self::definitions($page) as $definition) {
            $result['layout'][] = array_intersect_key($definition,array_flip(['id','cols','rows']));
            $result['mobileLayout'][] = ['id'=>$definition['id'],'cols'=>12,'rows'=>$definition['rows']];
            $result['filters'][$definition['id']] = $definition['defaults'];
        }
        return $result;
    }

    private static function layout(string $page, array $layout): array
    {
        if (!array_is_list($layout)) throw new \InvalidArgumentException('Disposition invalide.');
        $known = array_column(self::definitions($page),null,'id'); $seen = []; $result = [];
        foreach ($layout as $row) {
            if (!is_array($row) || !is_string($row['id']??null) || array_diff(array_keys($row),['id','cols','rows']) || !isset($known[$row['id']]) || isset($seen[$row['id']])) throw new \InvalidArgumentException('Disposition invalide.');
            if (!is_int($row['cols']??null) || $row['cols']<3 || $row['cols']>12 || !is_int($row['rows']??null) || $row['rows']<6 || $row['rows']>24) throw new \InvalidArgumentException('Dimensions invalides.');
            $seen[$row['id']] = true; $result[] = $row;
        }
        foreach ($known as $id=>$definition) if (!isset($seen[$id])) $result[] = array_intersect_key($definition,array_flip(['id','cols','rows']));
        return $result;
    }

    private static function stored(string $page, int $user): array
    {
        $raw = get_user_meta($user,self::META_PREFIX.$page,true);
        $decoded = is_string($raw) ? json_decode($raw,true) : $raw;
        return is_array($decoded) ? $decoded : [];
    }

    private static function preferences(string $page, int $user): array
    {
        $saved = self::stored($page,$user); $result = self::defaults($page);
        // Presentation preferences only. No read-time migration or legacy _admin_prefs write.
        foreach (['layout','mobileLayout'] as $key) if (isset($saved[$key]) && is_array($saved[$key])) {
            try { $result[$key] = self::layout($page,$saved[$key]); } catch (\InvalidArgumentException $error) {}
        }
        foreach (is_array($saved['filters']??null) ? $saved['filters'] : [] as $id=>$filters) if (isset($result['filters'][$id]) && is_array($filters)) {
            try { $result['filters'][$id] = self::filters($page,$id,$filters); } catch (\InvalidArgumentException $error) {}
        }
        return $result;
    }

    private static function version(string $page, int $user): string { return hash('sha256',wp_json_encode([$user,$page,self::stored($page,$user)])); }

    /** The application's lists for its own controls (hook dashboards.context: key => callable(page): list). */
    private static function lists(): array
    {
        return array_merge([], ...Hooks::all('dashboards.context'));
    }

    public static function context(string $page): array
    {
        $user = self::authorize($page);
        $result = ['page'=>$page,'today'=>self::today(),'timezone'=>wp_timezone()->getName(),'userId'=>$user,
            'definitions'=>self::definitions($page),'defaults'=>self::defaults($page),'preferences'=>self::preferences($page,$user),
            'version'=>self::version($page,$user)];
        foreach (self::lists() as $key=>$list) $result[$key] = $list($page);
        return $result;
    }

    public static function savePreferences(string $page, array $patch, string $version, int $expectedUser): array
    {
        $user = self::authorize($page);
        if ($expectedUser!==$user) throw new \DomainException('Le compte actif a changé. Rechargez la page.',403);
        if (!$patch || array_diff(array_keys($patch),['layout','mobileLayout','filters']) || strlen(wp_json_encode($patch))>65536) throw new \InvalidArgumentException('Préférences invalides.');
        foreach (['layout','mobileLayout'] as $key) if (isset($patch[$key])) {
            if (!is_array($patch[$key])) throw new \InvalidArgumentException('Disposition invalide.');
            $patch[$key] = self::layout($page,$patch[$key]);
        }
        if (isset($patch['filters'])) {
            if (!is_array($patch['filters'])) throw new \InvalidArgumentException('Filtres invalides.');
            foreach ($patch['filters'] as $id=>$filters) {
                if (!is_array($filters)) throw new \InvalidArgumentException('Filtres invalides.');
                $patch['filters'][$id] = self::filters($page,(string)$id,$filters);
            }
        }
        foreach ($patch as $value) if ($value===null) throw new \InvalidArgumentException('Préférences invalides.');
        global $wpdb; $lock = 'crm_next_dashboard_'.md5($wpdb->prefix.':'.$user.':'.$page);
        if ((int)$wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 2)',$lock))!==1) throw new \RuntimeException('Préférences occupées. Réessayez.',503);
        try {
            self::authorize($page); wp_cache_delete($user,'user_meta');
            if (!hash_equals(self::version($page,$user),$version)) throw new \DomainException('Ce tableau de bord a changé dans une autre fenêtre. Rechargez ses préférences avant de réessayer.',409);
            $next = self::stored($page,$user);
            foreach (['layout','mobileLayout'] as $key) if (isset($patch[$key])) $next[$key] = $patch[$key];
            if (isset($patch['filters'])) $next['filters'] = array_replace($next['filters']??[],$patch['filters']);
            $encoded = wp_json_encode($next,JSON_UNESCAPED_UNICODE);
            update_user_meta($user,self::META_PREFIX.$page,$encoded); wp_cache_delete($user,'user_meta');
            if (get_user_meta($user,self::META_PREFIX.$page,true)!==$encoded) throw new \RuntimeException('Enregistrement des préférences non confirmé. Relisez-les avant de réessayer.',500);
            return ['preferences'=>self::preferences($page,$user),'version'=>self::version($page,$user)];
        } finally { $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)',$lock)); }
    }

    /**
     * A block's payload: {kind, metrics, groups, notices} completed by the application's indicators (hook
     * dashboards.block: callable(page, id, filters, definition): payload keys such as metrics, groups, notices,
     * chart, rows). Without the hook the block is empty.
     */
    public static function block(string $page, string $id, array $filters): array
    {
        self::authorize($page); $definition = self::definition($page,$id); $f = self::filters($page,$id,$filters);
        $result = ['kind'=>$definition['kind'],'metrics'=>[],'groups'=>[],'notices'=>[]];
        $block = Hooks::get('dashboards.block');
        return $block ? array_replace($result,$block($page,$id,$f,$definition)) : $result;
    }

    public static function request(): void
    {
        if (!App::available() || !check_ajax_referer('triplan_nonce','nonce',false)) { wp_send_json_error(['message'=>'Accès refusé ou session expirée.'],403); return; }
        try {
            $operation = (string)($_POST['operation']??'context'); $page = (string)($_POST['page']??'');
            if ($operation==='context') $result = self::context($page);
            elseif ($operation==='block' || $operation==='save_preferences') {
                $key = $operation==='block' ? 'filters' : 'patch'; $input = json_decode(wp_unslash((string)($_POST[$key]??'{}')),true);
                if (!is_array($input)) throw new \InvalidArgumentException('Requête invalide.');
                $result = $operation==='block' ? self::block($page,(string)($_POST['block']??''),$input) : self::savePreferences($page,$input,(string)($_POST['version']??''),(int)($_POST['user_id']??0));
            } else throw new \InvalidArgumentException('Action inconnue.');
            wp_send_json_success($result);
        } catch (\Throwable $error) {
            $status = in_array($error->getCode(),[403,409,503],true) ? $error->getCode() : ($error instanceof \InvalidArgumentException ? 422 : 500);
            wp_send_json_error(['message'=>$status===500?'Les données du tableau de bord sont indisponibles. Réessayez.':$error->getMessage(),'uncertain'=>($_POST['operation']??'')==='save_preferences' && $status===500],$status);
        }
    }
}
