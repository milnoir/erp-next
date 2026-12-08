<?php
namespace CrmNext\Modules\Contacts;

use CrmNext\Core\Access\{CrmAccess,CrmAjaxAccess};
use CrmNext\Core\Hooks;
use CrmNext\Core\Presence\{PresenceStore,RecordPresence};
use CrmNext\Core\Renderer\CrmNext;

/**
 * A contact's labeled phones and e-mail addresses (contacts module, #1117). Two repeaters, contact_phones and
 * contact_emails, hold the rows; the selected rows are mirrored into the single fields contact_phone,
 * contact_country_code, contact_formatted_phone and contact_email that older code reads. A save runs under the
 * record's lease: begin() checks and captures, commit() writes, rollback() restores. Account credentials remain a
 * separate identity. The application's post type, field store, phone rules and extra saved fields come from the
 * contacts.* hooks of docs/crm-next-core.md.
 */
final class ContactChannels
{
    private const CHANNEL_FIELDS = ['phones','emails','phone','country_code','formatted_phone','email'];
    /** The flag that marks each list's selected row. */
    private const FLAG = ['phones'=>'whatsapp','emails'=>'primary'];

    /** The contacts' post type (hook contacts.post_type). */
    public static function postType(): string
    {
        return (string) Hooks::get('contacts.post_type','crm_next_contact');
    }

    /** ACF key stem of the repeaters and their group (hook contacts.field_keys): field_<stem>_phones, group_<stem>_channels. */
    private static function keys(): string
    {
        return (string) Hooks::get('contacts.field_keys','crm_next_contact');
    }

    private static function get(string $key,int $id)
    {
        $store=Hooks::get('contacts.field_store');
        if($store)return ($store['get'])($key,$id);
        return function_exists('get_field')?get_field($key,$id):get_post_meta($id,$key,true);
    }

    private static function update(string $key,$value,int $id): bool
    {
        $store=Hooks::get('contacts.field_store');
        if($store)return (bool) ($store['update'])($key,$value,$id);
        return (bool) (function_exists('update_field')?update_field($key,$value,$id):update_post_meta($id,$key,$value));
    }

    public static function schema(): array
    {
        $fields=[];$stem=self::keys();
        foreach(['phones'=>'Téléphones','emails'=>'Adresses e-mail'] as $kind=>$label){
            $columns=['id'=>['Identifiant','text'],'label'=>['Libellé','text']]+($kind==='phones'?['country_code'=>['Indicatif','text'],'number'=>['Numéro','text'],'whatsapp'=>['WhatsApp','true_false']]:['email'=>['Adresse','email'],'primary'=>['Principale','true_false']]);
            $sub=[];foreach($columns as $name=>[$title,$type])$sub[]=['key'=>'field_'.$stem.'_'.$kind.'_'.$name,'name'=>$name,'label'=>$title,'type'=>$type];
            $fields[]=['key'=>'field_'.$stem.'_'.$kind,'name'=>'contact_'.$kind,'label'=>$label,'type'=>'repeater','layout'=>'table','max'=>20,'disabled'=>1,'instructions'=>'Coordonnées gérées dans le CRM ; la sélection principale conserve les champs historiques.','sub_fields'=>$sub];
        }
        return $fields;
    }

    /** Register the lists with ACF so they are stored as repeater rows (contact_emails_0_email, …). */
    public static function boot(): void
    {
        add_action('acf/init',static function(): void{
            if(function_exists('acf_add_local_field_group'))acf_add_local_field_group(['key'=>'group_'.self::keys().'_channels','title'=>'Coordonnées du contact','active'=>true,'location'=>[[['param'=>'post_type','operator'=>'==','value'=>self::postType()]]],'fields'=>self::schema()]);
        });
    }

    public static function configured(int $id,string $kind): bool
    {
        return in_array($kind,['phones','emails'],true)&&metadata_exists('post',$id,'contact_'.$kind);
    }

    private static function rows(int $id,string $kind): array
    {
        $rows=self::get('contact_'.$kind,$id);
        if(!$rows)return [];
        if(!is_array($rows))throw new \RuntimeException('Les coordonnées du contact sont incomplètes.');
        return array_values($rows);
    }

    /** A country code from a typed value: its first +digits, or up to four digits (00 dropped); '' otherwise. */
    private static function country($value): string
    {
        $raw=trim((string)$value);
        if(preg_match('/\+\d{1,4}/',$raw,$match))return $match[0];
        $digits=preg_replace('/\D+/','',$raw)?:'';
        if(str_starts_with($digits,'00'))$digits=substr($digits,2);
        return $digits!==''&&strlen($digits)<=4?'+'.$digits:'';
    }

    /** The accepted country codes (hook contacts.phone_countries: rows with a code); null accepts any +1 to +9999. */
    private static function countries(): ?array
    {
        $countries=Hooks::get('contacts.phone_countries');
        return $countries?array_column($countries(),'code'):null;
    }

    /** A national number without separators (hook contacts.phone_number); '' when empty, an exception when invalid. */
    private static function number($value): string
    {
        $rule=Hooks::get('contacts.phone_number');
        if($rule)return (string)$rule($value);
        if(!is_string($value)&&!is_int($value))throw new \InvalidArgumentException('Saisissez un numéro de téléphone de 9 à 10 chiffres, sans indicatif.');
        $phone=(string)preg_replace('/[\s()-]+/u','',(string)$value);
        if($phone==='')return '';
        if(!preg_match('/^[0-9]{9,10}$/D',$phone))throw new \InvalidArgumentException('Saisissez un numéro de téléphone de 9 à 10 chiffres, sans indicatif.');
        return strlen($phone)===10&&$phone[0]==='0'?substr($phone,1):$phone;
    }

    /** The selected phone's country code and number as the single fields hold them (hook contacts.phone_parts). */
    private static function phoneParts(int $id): array
    {
        $parts=Hooks::get('contacts.phone_parts');
        if($parts)return $parts($id);
        $code=self::country(self::get('contact_country_code',$id));
        $phone=(string)preg_replace('/[\s().-]+/u','',(string)(self::get('contact_phone',$id)?:self::get('contact_formatted_phone',$id)));
        if($code!==''&&str_starts_with($phone,$code))$phone=substr($phone,strlen($code));
        return ['phone'=>$phone,'country_code'=>$code];
    }

    /** Legacy writes can change a scalar without knowing the new repeaters. Reads reconcile without writing. */
    public static function read(int $id): array
    {
        $phones=self::rows($id,'phones');$emails=self::rows($id,'emails');
        $phone=self::phoneParts($id);$email=trim((string)self::get('contact_email',$id));
        $phoneValue=trim((string)(self::get('contact_formatted_phone',$id)?:self::get('contact_phone',$id)));
        $selected=false;
        foreach($phones as &$row){$row['whatsapp']=$phoneValue!==''&&($row['country_code']??'').($row['number']??'')===$phone['country_code'].$phone['phone'];$selected=$selected||$row['whatsapp'];}unset($row);
        if($phoneValue!==''&&!$selected)$phones[]=['id'=>'legacy-phone-'.substr(hash('sha256',$phoneValue),0,20),'label'=>'','country_code'=>$phone['country_code'],'number'=>$phone['phone'],'whatsapp'=>true];
        $selected=false;
        foreach($emails as &$row){$row['primary']=$email!==''&&strtolower((string)($row['email']??''))===strtolower($email);$selected=$selected||$row['primary'];}unset($row);
        if($email!==''&&!$selected)$emails[]=['id'=>'legacy-email-'.substr(hash('sha256',strtolower($email)),0,20),'label'=>'','email'=>$email,'primary'=>true];
        return ['contact_phones'=>$phones,'contact_emails'=>$emails,'channels_version'=>self::version($id)];
    }

    public static function version(int $id): string
    {
        $state=[];
        foreach(self::CHANNEL_FIELDS as $key)$state[$key]=[metadata_exists('post',$id,'contact_'.$key),$key==='phones'||$key==='emails'?self::rows($id,$key):get_post_meta($id,'contact_'.$key,true)];
        return hash('sha256',wp_json_encode($state));
    }

    public static function validate(array $phones,array $emails): array
    {
        $result=[];$codes=self::countries();
        foreach(['phones'=>$phones,'emails'=>$emails] as $kind=>$rows){
            if(!array_is_list($rows)||count($rows)>20)throw new \InvalidArgumentException('Vous pouvez enregistrer jusqu’à 20 coordonnées de chaque type.');
            $ids=[];$values=[];$selected=0;$clean=[];$flag=self::FLAG[$kind];
            foreach($rows as $row){
                $keys=$kind==='phones'?['id','label','country_code','number','whatsapp']:['id','label','email','primary'];
                if(!is_array($row)||array_diff(array_keys($row),$keys)||array_diff($keys,array_keys($row))||!is_string($row['id'])||!preg_match('/^[a-zA-Z0-9_-]{1,80}$/D',$row['id'])||isset($ids[$row['id']])||!is_string($row['label'])||mb_strlen($row['label'])>80||!is_bool($row[$flag]))throw new \InvalidArgumentException('Coordonnée ou libellé invalide.');
                $ids[$row['id']]=true;$item=['id'=>$row['id'],'label'=>sanitize_text_field($row['label'])];
                if($kind==='phones'){
                    if(!is_string($row['country_code'])||!is_string($row['number']))throw new \InvalidArgumentException('Téléphone invalide.');
                    $country=self::country($row['country_code']);$number=self::number($row['number']);
                    if(!preg_match('/^\+[1-9]\d{0,3}$/D',$country)||($codes!==null&&!in_array($country,$codes,true))||$number==='')throw new \InvalidArgumentException('Saisissez un indicatif et un numéro de téléphone valides.');
                    $item+=['country_code'=>$country,'number'=>$number];$value=$country.$number;
                }else{
                    if(!is_string($row['email'])||strlen($row['email'])>254||!is_email(trim($row['email'])))throw new \InvalidArgumentException('Adresse e-mail invalide.');
                    $item['email']=strtolower(trim($row['email']));$value=$item['email'];
                }
                if(isset($values[$value]))throw new \InvalidArgumentException('Cette coordonnée est présente plusieurs fois.');
                $values[$value]=true;$selected+=(int)$row[$flag];$item[$flag]=$row[$flag];$clean[]=$item;
            }
            if($rows&&$selected!==1)throw new \InvalidArgumentException($kind==='phones'?'Choisissez un seul numéro WhatsApp.':'Choisissez une seule adresse e-mail principale.');
            $result['contact_'.$kind]=$clean;
        }
        return $result;
    }

    /** The checked channels of a new contact: its phone and e-mail address, each the selected row, when given. */
    public static function first(string $countryCode,string $number,string $email): array
    {
        $phones=$number===''?[]:[['id'=>'phone-1','label'=>'','country_code'=>$countryCode,'number'=>$number,self::FLAG['phones']=>true]];
        $emails=$email===''?[]:[['id'=>'email-1','label'=>'','email'=>$email,self::FLAG['emails']=>true]];
        return self::validate($phones,$emails);
    }

    private static function snapshot(int $id,array $roots): array
    {
        $state=[];
        foreach(array_keys(get_post_meta($id)) as $key)foreach($roots as $root){
            if($key===$root||$key==='_'.$root||(in_array($root,['contact_phones','contact_emails'],true)&&preg_match('/^_?'.preg_quote($root,'/').'_[0-9]+_/D',$key))){$state[$key]=get_post_meta($id,$key,false);break;}
        }
        ksort($state);return $state;
    }

    /** The contact's status terms (hook contacts.status_taxonomy), restored with the fields; none by default. */
    private static function statuses(int $id): array
    {
        $taxonomy=(string)Hooks::get('contacts.status_taxonomy','');
        if($taxonomy==='')return [];
        $terms=wp_get_post_terms($id,$taxonomy,['fields'=>'slugs']);
        if(is_wp_error($terms))throw new \RuntimeException('Le statut du contact est indisponible.');
        return $terms;
    }

    /** Capture this contact form's fields, never financial logs or other unrelated metadata. */
    public static function begin(int $id,array $request): ?array
    {
        if(!array_key_exists('contact_phones',$request)&&!array_key_exists('contact_emails',$request))return null;
        if(!CrmNext::available()||!CrmAccess::admitted()||!CrmAccess::any(CrmAjaxAccess::recordPermissions($id))||!RecordPresence::canEdit($id))throw new \DomainException('Accès au contact refusé.',403);
        if(get_post_type($id)!==self::postType()||get_post_status($id)==='trash')throw new \DomainException('Contact indisponible.',404);
        $phones=is_string($request['contact_phones']??null)?json_decode(wp_unslash($request['contact_phones']),true):null;
        $emails=is_string($request['contact_emails']??null)?json_decode(wp_unslash($request['contact_emails']),true):null;
        if(!is_array($phones)||!is_array($emails))throw new \InvalidArgumentException('Les listes de coordonnées sont incomplètes.');
        $channels=self::validate($phones,$emails);
        $claims=json_decode(wp_unslash((string)($request['_crm_presence']??'')),true);$claim=$claims[$id]??[];
        if(!is_string($claim['token']??null)||!preg_match('/^[a-zA-Z0-9-]{20,80}$/D',$claim['token'])||filter_var($claim['revision']??null,FILTER_VALIDATE_INT,['options'=>['min_range'=>0]])===false)throw new \DomainException('Reprenez la modification du contact.',409);
        PresenceStore::assertWritable($id,get_current_user_id(),$claim['token'],(int)$claim['revision']);
        wp_cache_delete($id,'post_meta');
        foreach(['contact_phones','contact_emails'] as $key)if(function_exists('acf_flush_value_cache'))acf_flush_value_cache($id,$key);
        if(!is_string($request['channels_version']??null)||!hash_equals(self::version($id),$request['channels_version']))throw new \DomainException('Les coordonnées ont changé. Relisez le contact.',409);
        // The fields this save may write besides the channels (hook contacts.saved_fields), restored on failure.
        $roots=array_map(static fn($key)=>'contact_'.$key,[...self::CHANNEL_FIELDS,'email_verified']);
        foreach(Hooks::all('contacts.saved_fields') as $fields)$roots=array_merge($roots,$fields($request));
        $roots=array_values(array_unique($roots));
        $meta=self::snapshot($id,$roots);
        return ['id'=>$id,'channels'=>$channels,'roots'=>$roots,'meta'=>$meta,'title'=>get_post_field('post_title',$id,'raw'),'status'=>self::statuses($id),'previous_email'=>(string)self::get('contact_email',$id)];
    }

    public static function selected(array $channels): array
    {
        $phone=array_values(array_filter($channels['contact_phones'],static fn($row)=>$row['whatsapp']))[0]??[];
        $email=array_values(array_filter($channels['contact_emails'],static fn($row)=>$row['primary']))[0]??[];
        return ['email'=>$email['email']??'','phone'=>$phone['number']??'','country_code'=>$phone['country_code']??'','formatted_phone'=>$phone?($phone['country_code'].$phone['number']):''];
    }

    public static function commit(array $state): void
    {
        $id=$state['id'];$channels=$state['channels'];
        foreach($channels as $key=>$rows){self::update($key,wp_slash($rows),$id);if(self::rows($id,substr($key,8))!==$rows)throw new \RuntimeException('Les coordonnées n’ont pas pu être enregistrées.');}
        $selected=self::selected($channels);
        foreach($selected as $key=>$value){self::update('contact_'.$key,wp_slash($value),$id);if((string)self::get('contact_'.$key,$id)!==$value)throw new \RuntimeException('La coordonnée principale n’a pas pu être enregistrée.');}
        if(strtolower($state['previous_email'])!==strtolower($selected['email'])){
            // A new primary address is not verified; the application clears its own marks (hook contacts.email_changed).
            update_post_meta($id,'contact_email_verified',0);
            foreach(Hooks::all('contacts.email_changed') as $changed)$changed($id);
            if((bool)get_post_meta($id,'contact_email_verified',true))throw new \RuntimeException('Le statut de l’adresse e-mail doit être vérifié.');
        }
    }

    public static function rollback(array $state): void
    {
        $id=$state['id'];$keys=array_unique(array_merge(array_keys(self::snapshot($id,$state['roots'])),array_keys($state['meta'])));
        foreach($keys as $key)delete_post_meta($id,$key);
        foreach($state['meta'] as $key=>$rows)foreach($rows as $value)add_post_meta($id,$key,wp_slash($value));
        $taxonomy=(string)Hooks::get('contacts.status_taxonomy','');
        wp_update_post(wp_slash(['ID'=>$id,'post_title'=>$state['title']]));if($taxonomy!=='')wp_set_object_terms($id,$state['status'],$taxonomy,false);clean_post_cache($id);
        foreach($keys as $key)if(function_exists('acf_flush_value_cache'))acf_flush_value_cache($id,ltrim($key,'_'));
        $after=self::snapshot($id,$state['roots']);
        $before=$state['meta'];ksort($before);ksort($after);
        try{$status=self::statuses($id);}catch(\RuntimeException $error){$status=null;}
        if($after!==$before||get_post_field('post_title',$id,'raw')!==$state['title']||$status!==$state['status'])throw new \RuntimeException('L’enregistrement a échoué et sa restauration doit être vérifiée.');
    }
}
