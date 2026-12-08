<?php
namespace CrmNext\Core\Access;

use CrmNext\Core\App;
use CrmNext\Core\Hooks;

/** Additional role restrictions; never grants admission, a capability or record access. */
final class CrmNextActionAccess
{
    public const OPTION = 'triplan_crm_record_actions_v1';

    /** The application's record kinds first (hook actions.groups: kind => [group, [action => label]]), then users and roles. */
    public static function catalogue(): array
    {
        $groups = [];
        foreach (Hooks::all('actions.groups') as $added) $groups = array_merge($groups, $added);
        $groups += [
            'user'=>['Utilisateurs',['edit'=>'Modifier un utilisateur','archive'=>'Archiver un utilisateur','password'=>'Gérer le mot de passe']],
            'role'=>['Rôles',['edit'=>'Modifier un rôle','delete'=>'Supprimer un rôle vide']],
        ];
        $rows=[];
        foreach($groups as $kind=>[$group,$items])foreach($items as $action=>$label)$rows[]=['key'=>$kind.'.'.$action,'label'=>$label,'group'=>$group];
        return $rows;
    }

    public static function snapshot(): array { return (array)get_option(self::OPTION,[]); }
    public static function restore(array $value): void
    {
        update_option(self::OPTION,$value,false);
        if(self::snapshot()!==$value)throw new \RuntimeException('Les actions du rôle n’ont pas pu être enregistrées.');
    }
    public static function role(string $slug): array { return (array)(self::snapshot()[$slug]??[]); }
    public static function saveRole(string $slug,array $overrides): void
    {
        if($slug==='administrator')throw new \InvalidArgumentException('Les actions Administrateur sont protégées.');
        if(!CrmRoles::isManageable($slug))throw new \InvalidArgumentException('Rôle introuvable.');
        $known=array_column(self::catalogue(),'key');
        foreach($overrides as $key=>$value)if(!in_array($key,$known,true)||!is_bool($value))throw new \InvalidArgumentException('Action de rôle invalide.');
        $all=self::snapshot();$all[$slug]=$overrides;self::restore($all);
    }

    public static function allowed(string $key,?int $userId=null): bool
    {
        if(!in_array($key,array_column(self::catalogue(),'key'),true))return false;
        // The new policy is intentionally dormant where the application does not run CRM Next.
        if(!self::active())return true;
        $user=$userId===null?wp_get_current_user():get_userdata($userId);
        if(!$user||!CrmAccess::admitted($user))return false;
        if(in_array('administrator',(array)$user->roles,true))return true;
        foreach((array)$user->roles as $role){
            if(empty(CrmAccess::role($role)['allowed']))continue;
            if((self::role($role)[$key]??true)===true)return true;
        }
        return false;
    }

    public static function permissions(): array
    {
        $result=[];foreach(self::catalogue() as $row)$result[$row['key']]=self::allowed($row['key']);return $result;
    }

    /** Run before the canonical callback and its existing capability/nonce/lease checks. */
    public static function boot(): void
    {
        if(self::active())add_action('admin_init',[self::class,'guard'],-150);
    }

    /** The catalogue key a request needs (hook actions.request_key), or null. */
    public static function keyForRequest(array $input): ?string
    {
        $resolver=Hooks::get('actions.request_key');
        return $resolver?$resolver($input):null;
    }

    public static function guard(): void
    {
        if(!self::active()||!wp_doing_ajax())return;
        $input=$_POST+$_GET;
        try{$key=self::keyForRequest($input);}
        catch(\InvalidArgumentException $error){wp_send_json_error(['message'=>'Version introuvable.'],400);return;}
        catch(\Throwable $error){wp_send_json_error(['message'=>'Les autorisations de cette version ne peuvent pas être vérifiées. Réessayez.'],503);return;}
        $keys=$key?[$key]:[];
        // A request can need several keys at once (hook actions.request_keys: keys, input => keys).
        $expand=Hooks::get('actions.request_keys');
        if($expand)$keys=$expand($keys,$input);
        foreach($keys as $action)if(!self::allowed($action)){wp_send_json_error(['message'=>'Cette action n’est pas autorisée pour vos rôles.'],403);return;}
    }

    /** Whether CRM Next runs on this site (Triplan: staging only). */
    private static function active(): bool
    {
        return App::available();
    }
}
