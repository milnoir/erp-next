<?php
namespace CrmNext\Modules\Users;

use CrmNext\Core\App;
use CrmNext\Core\Hooks;
use CrmNext\Core\I18n\CrmNextLocale;
use CrmNext\Core\Access\{CrmAccess,CrmNextActionAccess,CrmRoles};
use CrmNext\Modules\Menus\CrmMenus;

/** CRM Next users page (triplan_next_users). User and role business rules remain in CrmUsers and the access core. */
final class CrmNextUsers
{
    public static function boot(): void
    {
        if (!App::available()) return;
        add_action('wp_ajax_triplan_next_users',[self::class,'request']);
        // Names of the users and roles in saved tab groups (#1677), for those who open them.
        Hooks::add('tabs.names',['user'=>static fn(array $ids): array=>self::tabNames('user',$ids),'role'=>static fn(array $ids): array=>self::tabNames('role',$ids)]);
    }

    private static function tabNames(string $kind,array $ids): array
    {
        self::authorize($kind==='role');$names=[];
        foreach($ids as $id)$names[$id]=$kind==='role'?CrmRoles::label((string)$id):(string)(get_userdata((int)$id)->display_name??'');
        return $names;
    }

    private static function authorize(bool $roles=false): void
    {
        if (!App::available() || !is_user_logged_in() || !CrmAccess::admitted() || !CrmAccess::allows('configuration.users')) throw new \DomainException('Accès à la gestion des utilisateurs refusé.',403);
        if ($roles && !CrmUsers::canManageRoles()) throw new \DomainException('La gestion des rôles est réservée aux administrateurs autorisés.',403);
    }

    private static function fingerprint(array $value): string
    {
        return hash('sha256',(string)wp_json_encode($value));
    }

    private static function user(array $row): array
    {
        $user=get_userdata((int)$row['id']);
        $row['kind']='user';$row['canEdit']=$row['can_edit']&&CrmNextActionAccess::allowed('user.edit');$row['detailsLoaded']=true;
        $row['can_archive']=$row['can_archive']&&CrmNextActionAccess::allowed('user.archive');
        $row['can_reset_password']=$row['can_reset_password']&&CrmNextActionAccess::allowed('user.password');
        $row['can_change_password']=$row['can_change_password']&&CrmNextActionAccess::allowed('user.password');
        // The phones the application signed in for this person (hook users.devices), for administrators only.
        $devices=Hooks::get('users.devices');
        if ($devices && CrmUsers::canManageRoles() && CrmNextActionAccess::allowed('user.password')) $row['devices']=$devices['list']((int)$row['id']);
        // Login telemetry is excluded: an ordinary login must not invalidate an identity draft.
        $row['version']=self::fingerprint(array_intersect_key($row,array_flip(['id','first_name','last_name','username','email','phone','roles','status']))+['password'=>$user->user_pass??'']);
        return $row;
    }

    private static function role(array $row,array $payload): array
    {
        $row['kind']='role';$row['canEdit']=$payload['can_manage_roles']&&CrmNextActionAccess::allowed('role.edit');$row['detailsLoaded']=true;
        $row['action_permissions']=CrmNextActionAccess::role($row['id']);
        $row['menu_revision']=(int)$payload['menu_library']['revision'];
        $row['can_delete']=$payload['can_manage_roles'] && CrmNextActionAccess::allowed('role.delete') && !$row['system'] && $row['users_count']===0;
        $row['version']=self::fingerprint(array_intersect_key($row,array_flip(array_merge(['id','name','access','menu_id','menu_revision'],array_keys(CrmUsers::roleSettings()),['action_permissions']))));
        return $row;
    }

    public static function context(): array
    {
        self::authorize();$payload=CrmUsers::payload();
        $payload['users']=array_map([self::class,'user'],$payload['users']);
        $payload['role_rows']=array_map(static fn($row)=>self::role($row,$payload),$payload['role_rows']);
        $payload['action_catalog']=CrmNextActionAccess::catalogue();
        $payload['can_invite']=current_user_can('create_users');
        $payload['can_create_role']=CrmUsers::canManageRoles()&&CrmNextActionAccess::allowed('role.edit');
        $payload['invite_roles']=array_values(array_map(static fn($row)=>['value'=>$row['id'],'label'=>$row['name']],array_filter($payload['role_rows'],static fn($row)=>$row['access']['allowed'] && ($row['id']!=='administrator'||current_user_can('manage_options')))));
        unset($payload['permission_tree']);
        return $payload;
    }

    public static function read(string $kind,string $id): array
    {
        $context=self::context();
        if ($kind==='role' && $id==='new') {
            self::authorize(true);
            return self::role(['id'=>'new','name'=>CrmNextLocale::t('Nouveau rôle'),'system'=>false,'users_count'=>0,'active_users_count'=>0,'access'=>['allowed'=>false,'protected'=>false],'menu_id'=>'']+array_map(static fn($setting)=>$setting['default'],CrmUsers::roleSettings()),$context);
        }
        foreach ($context[$kind==='user'?'users':'role_rows'] as $row) if ((string)$row['id']===$id) return $row;
        throw new \DomainException($kind==='user'?'Utilisateur introuvable.':'Rôle introuvable.',404);
    }

    private static function assertVersion(array $record,array $patch): void
    {
        if (!is_string($patch['version']??null) || !hash_equals($record['version'],$patch['version'])) throw new \DomainException('Cette fiche a été modifiée. Fermez le mode édition puis relisez les données avant de réessayer.',409);
    }

    public static function save(string $kind,string $id,array $patch): array
    {
        self::authorize($kind==='role');
        return CrmUsers::locked(static function() use($kind,$id,$patch) {
            self::authorize($kind==='role');$before=self::read($kind,$id);self::assertVersion($before,$patch);
            if(!CrmNextActionAccess::allowed($kind.'.edit'))throw new \DomainException('Cette action est désactivée pour votre rôle.',403);
            $section=$patch['section']??'';$values=$patch['values']??null;
            if (!is_string($section)||!is_array($values)||array_diff(array_keys($patch),['version','section','values'])) throw new \InvalidArgumentException('Modifications invalides.');
            if ($kind==='user') {
                if (!in_array($section,['identity','access'],true)) throw new \InvalidArgumentException('Section inconnue.');
                if ($section==='identity') {
                    if (array_diff(array_keys($values),['first_name','last_name','email','username','phone'])||array_filter($values,static fn($value)=>!is_string($value))) throw new \InvalidArgumentException('Identité invalide.');
                    CrmUsers::saveUser((int)$id,$before['roles'],$before['status'],$values);
                } else {
                    if (array_diff(array_keys($values),['roles','status'])||!is_array($values['roles']??null)||array_filter($values['roles'],static fn($role)=>!is_string($role))||!is_string($values['status']??null)) throw new \InvalidArgumentException('Accès invalides.');
                    CrmUsers::saveUser((int)$id,$values['roles'],$values['status']);
                }
                $record=self::read($kind,$id);$record['reauthenticate']=$before['is_self']&&$before['username']!==$record['username'];return $record;
            }
            return self::saveRole($id,$section,$values,$before);
        });
    }

    private static function saveRole(string $id,string $section,array $values,array $before): array
    {
        $sections=['identity'=>['name'],'access'=>['allowed'],'menu'=>['menu_id','menu_revision'],'actions'=>['action_permissions']];
        // A setting of the application (hook users.role_settings) is its own section: [key, setting] when edited.
        $extra=null;
        foreach(CrmUsers::roleSettings() as $key=>$setting){$sections[$setting['section']]=$setting['fields'];if($setting['section']===$section)$extra=[$key,$setting];}
        if (!isset($sections[$section]) || array_diff(array_keys($values),$sections[$section])) throw new \InvalidArgumentException('Section de rôle invalide.');
        if ($id==='new' && $section!=='identity') throw new \InvalidArgumentException('Enregistrez le nom du rôle avant de définir ses accès.');
        if ($section==='identity' && (!is_string($values['name']??null)||trim($values['name'])==='')) throw new \InvalidArgumentException('Nom du rôle requis.');
        if ($extra) $values=$extra[1]['validate']($values);
        if ($section==='access') {
            if (!is_bool($values['allowed']??null)) throw new \InvalidArgumentException('Accès invalide.');
            $values=CrmAccess::validate($id,$values['allowed'],CrmAccess::legacyRole($id)['permissions']);
        }
        if ($section==='menu') {
            if (!is_string($values['menu_id']??null)||!is_int($values['menu_revision']??null)) throw new \InvalidArgumentException('Menu invalide.');
            CrmMenus::validateAssignment($values['menu_id'],$values['menu_revision'],$id);
        }
        if ($section==='actions' && !is_array($values['action_permissions']??null)) throw new \InvalidArgumentException('Actions invalides.');
        $registry=wp_roles();$optionNames=[$registry->role_key,CrmRoles::CUSTOM_OPTION,CrmRoles::LABEL_OPTION,...array_column(CrmUsers::roleSettings(),'option'),CrmAccess::OPTION,CrmMenus::OPTION];
        $snapshot=[];foreach($optionNames as $option)$snapshot[$option]=get_option($option,null);
        $actions=CrmNextActionAccess::snapshot();$savedId=$id;
        try {
            if ($section==='identity') $savedId=CrmRoles::saveName($id==='new'?'':$id,$values['name']);
            elseif ($extra) $extra[1]['save']($id,$values);
            elseif ($section==='access') CrmAccess::save($id,$values);
            elseif ($section==='menu') CrmMenus::assign($id,$values['menu_id']);
            else CrmNextActionAccess::saveRole($id,$values['action_permissions']);
            $saved=self::read('role',$savedId);
            $expected=$section==='identity'?['name'=>trim(sanitize_text_field($values['name']))]:($extra?[$extra[0]=>$values]:($section==='access'?['access'=>$values]:($section==='menu'?['menu_id'=>$values['menu_id']]:['action_permissions'=>$values['action_permissions']])));
            foreach($expected as $key=>$value){
                // The access service projects extra menu-derived permissions; only admission was edited.
                $matches=$key==='access'?($saved['access']['allowed']??null)===$value['allowed']:($saved[$key]??null)===$value;
                if(!$matches)throw new \RuntimeException('Le rôle n’a pas pu être enregistré. Relisez les données avant de réessayer.');
            }
            return $saved;
        } catch (\Throwable $error) {
            foreach($snapshot as $option=>$value) {if($value===null)delete_option($option);else update_option($option,$value,false);}
            CrmNextActionAccess::restore($actions);$registry->for_site();
            foreach($snapshot as $option=>$value)if(get_option($option,null)!==$value)throw new \RuntimeException('Enregistrement non confirmé. Relisez les rôles avant de réessayer.',500,$error);
            throw $error;
        }
    }

    public static function action(string $kind,string $id,string $operation,array $input): array
    {
        self::authorize($kind==='role');
        return CrmUsers::locked(static function() use($kind,$id,$operation,$input) {
            $before=self::read($kind,$id);self::assertVersion($before,$input);
            $policy=$kind.'.'.(in_array($operation,['reset','password','device'],true)?'password':$operation);
            if(!CrmNextActionAccess::allowed($policy))throw new \DomainException('Cette action est désactivée pour votre rôle.',403);
            if($kind==='role'&&$operation==='delete') {
                CrmRoles::deleteEmpty($id);
                $permissions=CrmNextActionAccess::snapshot();unset($permissions[$id]);CrmNextActionAccess::restore($permissions);
                return ['removed'=>true,'id'=>$id,'kind'=>$kind];
            }
            if($kind==='user'&&$operation==='archive') {CrmUsers::archiveUser((int)$id);return ['removed'=>true,'id'=>(int)$id,'kind'=>$kind];}
            if($kind==='user'&&in_array($operation,['reset','password'],true)) {
                if(!is_string($input['password']??''))throw new \InvalidArgumentException('Mot de passe invalide.');
                return CrmUsers::password((int)$id,$operation==='password'?'change':'reset',$input['password']??'')+['record'=>self::read($kind,$id)];
            }
            if($kind==='user'&&$operation==='device') {
                $device=$input['device']??'';
                if(!is_string($device)||!in_array($device,array_column($before['devices']??[],'id'),true))throw new \DomainException('Ce téléphone n’est plus connecté.',404);
                Hooks::get('users.devices')['revoke']((int)$id,$device);
                return ['record'=>self::read($kind,$id)];
            }
            throw new \InvalidArgumentException('Action inconnue.');
        });
    }

    public static function request(): void
    {
        if (!App::available()||!check_ajax_referer('triplan_nonce','nonce',false)) {wp_send_json_error(['message'=>'Session expirée ou accès refusé.'],403);return;}
        nocache_headers();
        try {
            $input=wp_unslash($_POST);$op=$input['operation']??'';$kind=$input['kind']??'user';$id=$input['id']??'';
            if(!is_string($op)||!in_array($kind,['user','role'],true)||!is_string($id)||($id!==''&&!preg_match($kind==='user'?'/^[1-9][0-9]*$/D':'/^[a-z0-9_\-]+$/D',$id)))throw new \InvalidArgumentException('Fiche invalide.');
            if($op==='context')$result=self::context();
            elseif($op==='read')$result=self::read($kind,$id);
            else {
                if(strtoupper($_SERVER['REQUEST_METHOD']??'POST')!=='POST')throw new \DomainException('Utilisez POST pour enregistrer.',405);
                $raw=$input['patch']??'';if(!is_string($raw)||strlen($raw)>65536)throw new \InvalidArgumentException('Modifications invalides.');
                $patch=json_decode($raw,true,32);if(!is_array($patch))throw new \InvalidArgumentException('Modifications invalides.');
                $result=$op==='save'?self::save($kind,$id,$patch):self::action($kind,$id,$op,$patch);
            }
            wp_send_json_success($result);
        } catch(\Throwable $error) {
            $status=$error instanceof \InvalidArgumentException?422:($error instanceof \DomainException?(in_array($error->getCode(),[403,404,405,409],true)?$error->getCode():403):500);
            wp_send_json_error(['message'=>$error->getMessage(),'uncertain'=>$status>=500,'code'=>$status],$status);
        }
    }
}
