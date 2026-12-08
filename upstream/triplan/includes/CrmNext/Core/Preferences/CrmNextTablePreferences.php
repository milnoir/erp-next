<?php
namespace CrmNext\Core\Preferences;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\App;
use CrmNext\Core\Hooks;

/**
 * Account-scoped CRM Next table layouts: visible columns, order, widths, sort, column filters,
 * pins, page size and zoom. Kept apart from legacy _admin_prefs, which set_user_prefs replaces
 * wholesale, so the classic CRM's layouts are never touched.
 */
final class CrmNextTablePreferences
{
    public const META = '_crm_next_table_prefs_v1';
    private const PAGE_SIZES = [20, 50, 100, 200];
    private const ZOOMS = [80, 90, 100, 110, 125, 150];
    private const MAX_KEYS = 400;
    private const MAX_BYTES = 262144;

    /**
     * A CRM Next table key, optionally scoped by the shared datatable framework (« __<table> »). The application
     * may accept older table keys (hook preferences.table_keys: regex alternatives for the « …Cols » stem).
     */
    private static function table(): string
    {
        return '(?:next[A-Z][A-Za-z0-9]{0,60}Cols'.implode('',array_map(static fn($key)=>'|'.$key,Hooks::all('preferences.table_keys'))).')(?:__[A-Za-z0-9_-]{1,120})?';
    }

    /** Page size keys (hook preferences.page_size_keys: regex alternatives for the « …PageSize » stem). */
    private static function pageSize(): string
    {
        return '/^(?:next[A-Z][A-Za-z0-9]{0,60}'.implode('',array_map(static fn($key)=>'|'.$key,Hooks::all('preferences.page_size_keys'))).')PageSize$/';
    }

    public static function boot(): void
    {
        if(App::available())add_action('wp_ajax_triplan_next_table_preferences',[self::class,'request']);
    }

    private static function authorize(): int
    {
        if(!App::available()||!is_user_logged_in()||!CrmAccess::admitted())throw new \DomainException('Accès aux préférences refusé.',403);
        return (int)get_current_user_id();
    }

    public static function current(): array
    {
        $raw=get_user_meta(self::authorize(),self::META,true);
        $decoded=is_string($raw)?json_decode($raw,true):$raw;
        $clean=[];
        foreach(array_slice(is_array($decoded)?$decoded:[],0,self::MAX_KEYS,true) as $key=>$value){
            $value=self::value((string)$key,$value);
            if($value!==null)$clean[(string)$key]=$value;
        }
        return $clean;
    }

    /** Sanitized value for a CRM Next table key; null for unknown keys and empty choices (removed). */
    public static function value(string $key,$value)
    {
        if($key==='datatableZoom'){
            $zooms=[];
            foreach(array_slice(is_array($value)?$value:[],0,100,true) as $table=>$zoom){
                if(preg_match('/^'.self::table().'$/',(string)$table)===1&&is_numeric($zoom)&&in_array((int)$zoom,self::ZOOMS,true))$zooms[(string)$table]=(int)$zoom;
            }
            return $zooms?:null;
        }
        // Layouts with their own contract (hook preferences.table_values: key => callable(value), null removes).
        $own=array_merge(...Hooks::all('preferences.table_values'));
        if(isset($own[$key]))return $own[$key]($value);
        if(preg_match(self::pageSize(),$key)===1)return in_array((int)$value,self::PAGE_SIZES,true)?(int)$value:20;
        $suffix=preg_match('/(Order|Widths|Sort|ColFilters|Pins|Schema)$/',$key,$match)===1?$match[1]:'';
        if(preg_match('/^'.self::table().'$/',substr($key,0,strlen($key)-strlen($suffix)))!==1)return null;
        $list=static fn($items,callable $clean):array=>array_values(array_filter(array_map($clean,array_slice(is_array($items)?array_values($items):[],0,100)),static fn($item)=>$item!==null&&$item!==''));
        $text=static fn($item)=>is_scalar($item)?sanitize_text_field((string)$item):null;
        switch($suffix){
            case '':
                if($value==='all')return 'all';
                return $list($value,static fn($item)=>is_numeric($item)?(int)$item:(is_scalar($item)?sanitize_text_field((string)$item):null))?:null;
            case 'Order':
                return $list($value,static fn($item)=>is_numeric($item)?(int)$item:null)?:null;
            case 'Schema':
                return $list($value,$text)?:null;
            case 'Widths':
                $widths=[];
                foreach(array_slice(is_array($value)?$value:[],0,100,true) as $column=>$width){
                    $column=sanitize_text_field((string)$column);
                    if($column!==''&&is_numeric($width))$widths[$column]=max(1,min(4000,(int)round((float)$width)));
                }
                return $widths?:null;
            case 'Sort':
                $column=is_array($value)&&is_scalar($value['col']??null)?sanitize_text_field((string)$value['col']):'';
                $direction=is_array($value)?($value['dir']??''):'';
                return $column!==''&&in_array($direction,['asc','desc'],true)?['col'=>$column,'dir'=>$direction]:null;
            case 'ColFilters':
                return ColumnFilters::sanitize(is_array($value)?$value:[])?:null;
            case 'Pins':
                $left=$list($value['left']??[],$text);
                $right=array_values(array_diff($list($value['right']??[],$text),$left));
                return $left||$right?['left'=>array_values(array_unique($left)),'right'=>array_values(array_unique($right))]:null;
        }
        return null;
    }

    /** Merges a patch (key => value, null removes) into the account's table layouts. */
    public static function save(array $patch,int $expectedUser): void
    {
        $user=self::authorize();
        if($expectedUser!==$user)throw new \DomainException('Le compte actif a changé. Rechargez la page.',403);
        if(!$patch||count($patch)>self::MAX_KEYS||strlen((string)wp_json_encode($patch))>self::MAX_BYTES)throw new \InvalidArgumentException('Préférences de tableau invalides.');
        global $wpdb;
        $lock='crm_next_tables_'.md5($wpdb->prefix.':'.$user);
        if((int)$wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 2)',$lock))!==1)throw new \RuntimeException('Préférences occupées. Réessayez.',503);
        try {
            // Another tab may have saved a different table while this request waited.
            wp_cache_delete($user,'user_meta');$merged=self::current();
            foreach($patch as $key=>$value){
                $value=$value===null?null:self::value((string)$key,$value);
                if($value===null)unset($merged[(string)$key]);else $merged[(string)$key]=$value;
            }
            if(count($merged)>self::MAX_KEYS)throw new \InvalidArgumentException('Trop de préférences de tableau.');
            $encoded=$merged?wp_json_encode($merged,JSON_UNESCAPED_UNICODE):'';
            if(strlen((string)$encoded)>self::MAX_BYTES)throw new \InvalidArgumentException('Préférences de tableau trop volumineuses.');
            if($encoded==='')delete_user_meta($user,self::META);else update_user_meta($user,self::META,$encoded);
            wp_cache_delete($user,'user_meta');
            if((string)get_user_meta($user,self::META,true)!==$encoded)throw new \RuntimeException('Les préférences n’ont pas pu être enregistrées.');
        } finally {$wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)',$lock));}
    }

    public static function request(): void
    {
        if(!App::available()||!check_ajax_referer('triplan_nonce','nonce',false)){wp_send_json_error(['message'=>'Accès refusé ou session expirée.'],403);return;}
        try {
            if((string)($_POST['operation']??'')!=='save')throw new \InvalidArgumentException('Action inconnue.');
            $patch=json_decode(wp_unslash((string)($_POST['patch']??'')),true);
            if(!is_array($patch))throw new \InvalidArgumentException('Préférences de tableau invalides.');
            self::save($patch,absint($_POST['user_id']??0));
            wp_send_json_success(['saved'=>true]);
        } catch(\Throwable $error){$status=in_array($error->getCode(),[403,503],true)?$error->getCode():($error instanceof \InvalidArgumentException?422:500);wp_send_json_error(['message'=>$error->getMessage()],$status);}
    }
}
