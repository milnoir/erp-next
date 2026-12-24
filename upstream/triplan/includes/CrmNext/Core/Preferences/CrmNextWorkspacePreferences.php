<?php
namespace CrmNext\Core\Preferences;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\App;
use CrmNext\Core\Hooks;

/** Account-scoped presentation defaults, isolated from legacy _admin_prefs. */
final class CrmNextWorkspacePreferences
{
    public const META = '_crm_next_workspace_sections_v1';

    /**
     * Reserved kind (#1535): the navigation menu. « minimized », and « open.<menu item id> » per open submenu
     * (« ~ » marks a repeated id when several menus are merged).
     */
    private const NAVIGATION = 'navigation';
    private const NAVIGATION_STATE = '/^(?:minimized|open\.[A-Za-z0-9_-]{1,80}~{0,9})$/D';
    private const MAX_NAVIGATION = 200;
    /** Reserved kind (#1677): the groups of open tabs, kept apart by CrmNextTabGroups; never part of the sections read here. */
    private const TABS = 'tabs';
    private const MAX_BYTES = 8192;
    private const MAX_TABS_BYTES = 262144;

    /** Collapsible sections per record kind (hook preferences.sections: kind => [section names]). */
    private static function sections(): array
    {
        return array_diff_key(array_merge(...Hooks::all('preferences.sections')),[self::NAVIGATION=>true,self::TABS=>true]);
    }

    /** Menus change, so submenus that no longer exist must not pile up: only true states are kept, the latest ones. */
    private static function navigation($states): array
    {
        $states=array_filter(is_array($states)?$states:[],static fn($on,$name)=>$on===true&&preg_match(self::NAVIGATION_STATE,(string)$name)===1,ARRAY_FILTER_USE_BOTH);
        return array_slice($states,-self::MAX_NAVIGATION,null,true);
    }

    public static function boot(): void
    {
        if(App::available())add_action('wp_ajax_triplan_next_workspace_preferences',[self::class,'request']);
    }

    private static function authorize(): int
    {
        if(!App::available()||!is_user_logged_in()||!CrmAccess::admitted())throw new \DomainException('Accès aux préférences refusé.',403);
        return (int)get_current_user_id();
    }

    private static function clean($input): array
    {
        $input=is_array($input)?$input:[];
        $clean=[];
        foreach(self::sections() as $kind=>$names)foreach($names as $name)if(is_array($input[$kind]??null)&&is_bool($input[$kind][$name]??null))$clean[$kind][$name]=$input[$kind][$name];
        $navigation=self::navigation($input[self::NAVIGATION]??[]);
        if($navigation)$clean[self::NAVIGATION]=$navigation;
        return $clean;
    }

    public static function current(): array
    {
        $user=self::authorize();$raw=get_user_meta($user,self::META,true);
        return self::clean(is_string($raw)?json_decode($raw,true):$raw);
    }

    public static function save(array $patch,int $expectedUser): array
    {
        $user=self::authorize();
        if($expectedUser!==$user)throw new \DomainException('Le compte actif a changé. Rechargez la page.',403);
        $tabs=$patch[self::TABS]??null;$grouped=array_key_exists(self::TABS,$patch);unset($patch[self::TABS]);
        if($grouped&&(!is_array($tabs)||!$tabs||strlen(wp_json_encode($tabs))>self::MAX_TABS_BYTES))throw new \InvalidArgumentException('Groupe d’onglets invalide.');
        if(!$grouped&&!$patch||strlen(wp_json_encode($patch))>self::MAX_BYTES)throw new \InvalidArgumentException('Préférences invalides.');
        $known=self::sections();
        foreach($patch as $kind=>$sections){
            $navigation=$kind===self::NAVIGATION;
            if((!$navigation&&!isset($known[$kind]))||!is_array($sections)||!$sections)throw new \InvalidArgumentException('Section de préférences invalide.');
            foreach($sections as $name=>$state)if(!is_bool($state)||!($navigation?preg_match(self::NAVIGATION_STATE,(string)$name)===1:in_array($name,$known[$kind],true)))throw new \InvalidArgumentException('État de section invalide.');
        }
        if($grouped){CrmNextTabGroups::save($tabs,$expectedUser);if(!$patch)return self::current();}
        global $wpdb;
        $lock='crm_next_sections_'.md5($wpdb->prefix.':'.$user);
        if((int)$wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 2)',$lock))!==1)throw new \RuntimeException('Préférences occupées. Réessayez.',503);
        try {
            // Another browser tab may have saved a different section while this request waited.
            wp_cache_delete($user,'user_meta');$merged=self::current();
            foreach($patch as $kind=>$sections)$merged[$kind]=array_replace($merged[$kind]??[],$sections);
            $merged[self::NAVIGATION]=self::navigation($merged[self::NAVIGATION]??[]);
            if(!$merged[self::NAVIGATION])unset($merged[self::NAVIGATION]);
            $encoded=wp_json_encode($merged,JSON_UNESCAPED_UNICODE);
            update_user_meta($user,self::META,$encoded);wp_cache_delete($user,'user_meta');
            if(get_user_meta($user,self::META,true)!==$encoded)throw new \RuntimeException('Les préférences n’ont pas pu être enregistrées.');
            return $merged;
        } finally {$wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)',$lock));}
    }

    public static function request(): void
    {
        if(!App::available()||!check_ajax_referer('triplan_nonce','nonce',false)){wp_send_json_error(['message'=>'Accès refusé ou session expirée.'],403);return;}
        try {
            $operation=(string)($_POST['operation']??'read');
            if($operation==='read')$sections=self::current();
            elseif($operation==='save'){
                $patch=json_decode(wp_unslash((string)($_POST['patch']??'')),true);
                if(!is_array($patch))throw new \InvalidArgumentException('Préférences invalides.');
                $sections=self::save($patch,absint($_POST['user_id']??0));
            }else throw new \InvalidArgumentException('Action inconnue.');
            wp_send_json_success(['sections'=>$sections]);
        } catch(\Throwable $error){$status=in_array($error->getCode(),[403,503],true)?$error->getCode():($error instanceof \InvalidArgumentException?422:500);wp_send_json_error(['message'=>$error->getMessage()],$status);}
    }
}
