<?php
namespace CrmNext\Modules\PersonalPages;

use CrmNext\Core\{App, Hooks};
use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\I18n\CrmNextLocale;
use CrmNext\Modules\Users\{CrmPassword,CrmUserIdentity,CrmUsers};

/**
 * CRM Next personal pages (triplan_next_personal): the signed-in account's profile, password, picture and language. Personal
 * identity proofs remain canonical; the application adds its own operations (hook personal.operations).
 */
final class CrmNextPersonal
{
    public static function boot(): void
    {
        if(!App::available())return;
        add_action('wp_ajax_triplan_next_personal',[self::class,'request']);
        CrmAvatar::boot();
    }

    public static function authorize(): void
    {
        if(!App::available()||!is_user_logged_in()||!CrmAccess::admitted())throw new \DomainException('Accès à votre compte refusé.',403);
    }

    public static function profile(): array
    {
        self::authorize();$id=(int)get_current_user_id();$user=get_user_by('id',$id);
        if(!$user)throw new \DomainException('Compte introuvable.',404);
        $channels=[];
        foreach(['email'=>(string)$user->user_email,'phone'=>CrmUserIdentity::phone($id)] as $channel=>$value){
            $verification=get_user_meta($id,'_triplan_profile_verified_'.$channel,true);
            if($channel==='phone')$pending=CrmProfile::phonePending($id);
            else{
                $raw=CrmProfile::pending($id,'email');
                $pending=$raw?['value'=>(string)($raw['value']??''),'state'=>(int)($raw['expires']??0)<=time()?'expired':(string)($raw['state']??'sent'),'expires'=>(int)($raw['expires']??0)]:[];
            }
            $channels[$channel]=['value'=>$value,'verified'=>is_array($verification)&&($verification['value']??null)===$value,'pending'=>$pending];
        }
        return ['id'=>$id,'firstName'=>(string)$user->first_name,'lastName'=>(string)$user->last_name,'login'=>(string)$user->user_login,'name'=>(string)$user->display_name,'avatarUrl'=>CrmAvatar::url($id),
            'channels'=>$channels,'phoneCountries'=>CrmUsers::phoneCountries(),'whatsappReady'=>CrmProfile::whatsappReady(),'passwordNonce'=>wp_create_nonce(CrmPassword::nonceAction('change'))];
    }

    public static function password(array $input): array
    {
        self::authorize();
        if(!is_string($input['password_nonce']??null)||!wp_verify_nonce($input['password_nonce'],CrmPassword::nonceAction('change')))throw new \DomainException('La session a expiré. Rechargez la page.',403);
        foreach(['current_password','password','confirmation'] as $key)if(!is_string($input[$key]??null))throw new \InvalidArgumentException('Mot de passe invalide.');
        CrmPassword::change($input['current_password'],$input['password'],$input['confirmation']);
        wp_logout();
        return ['message'=>'Mot de passe modifié. Reconnectez-vous.','redirect'=>home_url('/CRM/login')];
    }

    /** Replaces or removes only the signed-in account's picture. */
    public static function avatar(?array $file): array
    {
        self::authorize();$id=(int)get_current_user_id();
        if($file===null){CrmAvatar::delete($id);return ['avatarUrl'=>'','message'=>'Photo de profil supprimée.'];}
        return ['avatarUrl'=>CrmAvatar::save($id,$file),'message'=>'Photo de profil enregistrée.'];
    }

    public static function request(): void
    {
        if(!App::available()||!check_ajax_referer('triplan_nonce','nonce',false)){wp_send_json_error(['message'=>'Session expirée ou accès refusé.'],403);return;}
        nocache_headers();
        try{
            $input=wp_unslash($_POST);$operation=$input['operation']??'';
            if(!is_string($operation)||array_intersect(array_keys($input),['user_id','user','scope']))throw new \InvalidArgumentException('Cette page est réservée à votre compte.');
            // The application's own operations (hook personal.operations: operation => callable(input): array).
            $operations=array_merge(...Hooks::all('personal.operations'));
            if($operation==='profile')$result=self::profile();
            elseif(isset($operations[$operation]))$result=$operations[$operation]($input);
            elseif($operation==='password')$result=self::password($input);
            elseif($operation==='avatar')$result=self::avatar(isset($_FILES['avatar'])&&is_array($_FILES['avatar'])?$_FILES['avatar']:[]);
            elseif($operation==='avatar_delete')$result=self::avatar(null);
            // Interface language (#1047): one of the locales the application offers.
            elseif($operation==='locale'){self::authorize();$result=['locale'=>CrmNextLocale::save(is_string($input['locale']??null)?$input['locale']:'')];}
            else throw new \InvalidArgumentException('Action inconnue.');
            wp_send_json_success($result);
        }catch(\Throwable $error){
            $status=$error instanceof \InvalidArgumentException?422:($error instanceof \DomainException?403:($error instanceof \RuntimeException?409:500));
            wp_send_json_error(['message'=>$status===500?'Service indisponible. Vérifiez votre session avant de réessayer.':$error->getMessage(),'uncertain'=>$operation==='password'&&$status>=500],$status);
        }
    }
}
