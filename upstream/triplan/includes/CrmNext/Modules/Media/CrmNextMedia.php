<?php
namespace CrmNext\Modules\Media;

use CrmNext\Core\{App,Hooks,Lock};
use CrmNext\Core\Access\CrmAccess;
use CrmNext\Modules\RichEditor\{CrmRichContent,CrmRichMedia};

/** Public website images only; private CRM files retain their scoped media service. */
final class CrmNextMedia
{
    public const FOLDERS='crm_media_folder';
    public const PUBLIC_META='_crm_next_public_media';
    private const ORDER_META='_crm_next_media_order';
    private const LAST_UPDATE_META='_crm_next_media_last_update';
    /** Post types whose public images the library lists: WordPress posts and pages, then hook media.public_parent_types. */
    private static function types(): array{return array_merge(['post','page'],Hooks::all('media.public_parent_types'));}

    public static function boot(): void
    {
        if(!App::available())return;
        add_action('init',static fn()=>register_taxonomy(self::FOLDERS,['attachment'],['public'=>false,'show_ui'=>false,'show_in_rest'=>false,'hierarchical'=>true,'rewrite'=>false]));
        add_action('wp_ajax_triplan_next_media',[self::class,'request']);
    }

    public static function authorize(array $context): bool
    {
        if(!App::available()||!is_user_logged_in()||!CrmAccess::admitted())throw new \DomainException('Accès à la médiathèque refusé.',403);
        $scope=(string)($context['scope']??'');$id=(int)($context['record_id']??0);
        $private=CrmRichContent::authorizeScope($scope,$id);
        // A scope tied to a record type (hook media.scope_types: scope => post type) needs a live record of that type.
        $type=array_merge(...Hooks::all('media.scope_types'))[$scope]??null;
        if($id>0&&$type!==null&&(get_post_type($id)!==$type||get_post_status($id)==='trash'))throw new \DomainException('Fiche indisponible.',404);
        return !$private&&(current_user_can('upload_files')||array_intersect(array_merge(['administrator'],Hooks::all('media.upload_roles')),(array)wp_get_current_user()->roles));
    }

    /** Shared by catalogue and selected-ID validation: never infer public status from a URL. */
    public static function publicWhere(string $alias): string
    {
        global $wpdb;
        if(!preg_match('/^[a-zA-Z0-9_]+$/D',$alias))throw new \InvalidArgumentException('Table invalide.');
        $types="'".implode("','",self::types())."'";
        $parents="SELECT ID FROM {$wpdb->posts} WHERE post_type IN ($types) AND post_status NOT IN ('private','trash','auto-draft')";
        // Resolve public references once, rather than scanning every content field for each image.
        // No cross-request cache: removing a public reference must take effect immediately.
        $references=self::publicReferences($parents);$reference=$references?" OR $alias.ID IN (".implode(',',$references).")":'';
        return "($alias.post_parent=0 OR $alias.post_parent IN ($parents)) AND ($alias.post_parent IN ($parents) OR EXISTS (SELECT 1 FROM {$wpdb->postmeta} pub WHERE pub.post_id=$alias.ID AND pub.meta_key='".self::PUBLIC_META."' AND pub.meta_value='1')$reference)";
    }

    private static function publicReferences(string $parents): array
    {
        global $wpdb;$ids=self::configuredImages();
        $canonical=static fn($value)=>(is_int($value)||is_string($value))&&(int)$value>0&&(string)(int)$value===(string)$value;
        // Fields that reference images (hook media.reference_fields): attachment ids, HTML with wp-image-N, a MySQL
        // REGEXP for repeater sub-fields, and the key suffix of serialized galleries among them.
        $fields=array_replace(['ids'=>[],'html'=>[],'pattern'=>'','galleries'=>''],(array)Hooks::get('media.reference_fields',[]));
        $idKeys=array_merge(['_thumbnail_id'],$fields['ids']);$keys="'".implode("','",array_map('esc_sql',array_merge($idKeys,$fields['html'])))."'";
        $pattern=$fields['pattern']!==''?" OR pm.meta_key REGEXP '".esc_sql($fields['pattern'])."'":'';
        $rows=$wpdb->get_results("SELECT pm.meta_key,pm.meta_value FROM {$wpdb->postmeta} pm WHERE pm.post_id IN ($parents) AND (pm.meta_key IN ($keys)$pattern)");
        if($wpdb->last_error!=='')throw new \RuntimeException('Les références des images ne peuvent pas être chargées.');
        foreach($rows as $row){
            if(in_array($row->meta_key,$idKeys,true)){if($canonical($row->meta_value))$ids[]=(int)$row->meta_value;}
            elseif($fields['galleries']!==''&&str_ends_with($row->meta_key,$fields['galleries'])){ $gallery=@unserialize($row->meta_value,['allowed_classes'=>false]);if(is_array($gallery))foreach($gallery as $key=>$value)if(is_int($key)&&$key>=0&&$canonical($value))$ids[]=(int)$value; }
            else {preg_match_all('/wp-image-([0-9]+)/',(string)$row->meta_value,$found);foreach($found[1] as $value)if($canonical($value))$ids[]=(int)$value;}
        }
        $contents=$wpdb->get_col("SELECT post_content FROM {$wpdb->posts} WHERE ID IN ($parents) AND post_content LIKE '%wp-image-%'");
        if($wpdb->last_error!=='')throw new \RuntimeException('Les références des images ne peuvent pas être chargées.');
        foreach($contents as $content){preg_match_all('/wp-image-([0-9]+)/',(string)$content,$found);foreach($found[1] as $value)if($canonical($value))$ids[]=(int)$value;}
        $ids=array_values(array_unique(array_filter($ids,static fn($id)=>$id>0)));sort($ids,SORT_NUMERIC);return $ids;
    }

    /** Images the site's settings show publicly (hook media.configured_images: callable(): ids). */
    public static function configuredImages(): array
    {
        $ids=[];foreach(Hooks::all('media.configured_images') as $images)array_push($ids,...$images());
        return array_values(array_unique($ids));
    }

    public static function assertPublicAttachment(int $id): void
    {
        $post=get_post($id);
        if(!$post||$post->post_type!=='attachment'||!in_array($post->post_status,['inherit','publish'],true)||!in_array($post->post_mime_type,CrmRichContent::MIMES,true))throw new \DomainException('Image indisponible.',404);
        global $wpdb;
        if(!(int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE ID=%d AND ".self::publicWhere($wpdb->posts),$id)))throw new \DomainException('Cette image ne fait pas partie des médias publics du site.',403);
    }

    private static function folderIds(int $id): array
    {
        $terms=wp_get_object_terms($id,self::FOLDERS,['fields'=>'ids']);if(is_wp_error($terms))throw new \RuntimeException('Dossier indisponible.');
        return array_map('intval',$terms);
    }

    public static function version(int $id): string
    {
        return self::fingerprint(get_post($id),(string)get_post_meta($id,'_wp_attachment_image_alt',true),self::folderIds($id));
    }

    private static function fingerprint(object $post,string $alt,array $folders): string{return hash('sha256',wp_json_encode([$post->post_title,$post->post_excerpt,$post->post_content,$alt,$folders]));}

    public static function item(int $id,bool $canUpload=false): array
    {
        self::assertPublicAttachment($id);return self::project($id,$canUpload);
    }

    /** The caller has already applied the public predicate (selected ID or catalogue query). */
    private static function project(int $id,bool $canUpload): array
    {
        $post=get_post($id);$row=CrmRichMedia::item($id,false);$alt=(string)get_post_meta($id,'_wp_attachment_image_alt',true);$folders=self::folderIds($id);
        $version=self::fingerprint($post,$alt,$folders);
        return array_replace($row,['title'=>$post->post_title,'caption'=>$post->post_excerpt,'description'=>$post->post_content,'alt'=>$alt,
            'folders'=>$folders,'version'=>$version,'lastUpdate'=>self::lastUpdate($post,$version),'canEdit'=>current_user_can('edit_post',$id)||($canUpload&&(int)$post->post_author===get_current_user_id())]);
    }

    /** A legacy uploader or an unpaired _edit_last value cannot identify the latest editor. */
    private static function lastUpdate(object $post,string $version): array
    {
        $gmt=(string)($post->post_modified_gmt??'');
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$gmt,new \DateTimeZone('UTC'));
        if(!$date||$date->format('Y-m-d H:i:s')!==$gmt||str_starts_with($gmt,'0000-'))return ['at'=>null,'formatted'=>null,'editor'=>null];
        $stamp=get_post_meta((int)$post->ID,self::LAST_UPDATE_META,true);$editor=null;
        if(is_array($stamp)&&($stamp['modified_gmt']??null)===$gmt&&($stamp['version']??null)===$version&&(int)($stamp['user_id']??0)>0){
            $id=(int)$stamp['user_id'];$user=get_userdata($id);
            $editor=['id'=>$id,'name'=>$user?(trim((string)$user->display_name)?:'Utilisateur n° '.$id):'Utilisateur supprimé'];
        }
        return ['at'=>$date->format('Y-m-d\TH:i:s\Z'),'formatted'=>wp_date('d/m/Y H:i',$date->getTimestamp(),wp_timezone()),'editor'=>$editor];
    }

    /** Persist provenance only after the attachment fields and folder have been read back. */
    private static function recordUpdate(int $id,string $version): void
    {
        $stamp=['user_id'=>get_current_user_id(),'modified_gmt'=>(string)get_post($id)->post_modified_gmt,'version'=>$version];
        update_post_meta($id,self::LAST_UPDATE_META,$stamp);
        if(get_post_meta($id,self::LAST_UPDATE_META,true)!==$stamp)throw new \RuntimeException('Auteur de la modification non enregistré.');
    }

    public static function folders(): array
    {
        $terms=get_terms(['taxonomy'=>self::FOLDERS,'hide_empty'=>false,'orderby'=>'name']);if(is_wp_error($terms))throw new \RuntimeException('Les dossiers ne sont pas disponibles.');
        $rows=array_map(static fn($term)=>['id'=>(int)$term->term_id,'name'=>$term->name,'parent'=>(int)$term->parent,'order'=>get_term_meta($term->term_id,self::ORDER_META,true)],$terms);
        usort($rows,static fn($a,$b)=>[$a['order']===''?PHP_INT_MAX:(int)$a['order'],$a['name'],$a['id']]<=>[$b['order']===''?PHP_INT_MAX:(int)$b['order'],$b['name'],$b['id']]);
        return $rows;
    }

    public static function foldersVersion(?array $rows=null): string
    {
        $rows=$rows??self::folders();$state=array_map(static fn($row)=>[$row['id'],$row['name'],$row['parent'],$row['order']??''],$rows);sort($state);return hash('sha256',wp_json_encode($state));
    }

    /** Counts describe public images directly assigned to a folder, not private attachments. */
    private static function folderState(string $where): array
    {
        global $wpdb;$folders=self::folders();$mimes="'".implode("','",CrmRichContent::MIMES)."'";
        $rows=$wpdb->get_results("SELECT COALESCE(tt.term_id,0) AS folder,COUNT(DISTINCT {$wpdb->posts}.ID) AS total FROM {$wpdb->posts} LEFT JOIN ({$wpdb->term_relationships} rel INNER JOIN {$wpdb->term_taxonomy} tt ON tt.term_taxonomy_id=rel.term_taxonomy_id AND tt.taxonomy='".self::FOLDERS."') ON rel.object_id={$wpdb->posts}.ID WHERE {$wpdb->posts}.post_type='attachment' AND {$wpdb->posts}.post_status IN ('inherit','publish') AND {$wpdb->posts}.post_mime_type IN ($mimes) AND $where GROUP BY COALESCE(tt.term_id,0) WITH ROLLUP");
        if($wpdb->last_error!=='')throw new \RuntimeException('Le nombre d’images par dossier est indisponible.');
        $counts=[];$total=0;foreach($rows as $row){if($row->folder===null)$total=(int)$row->total;else $counts[(int)$row->folder]=(int)$row->total;}
        foreach($folders as &$folder)$folder['count']=$counts[$folder['id']]??0;unset($folder);
        return ['folders'=>$folders,'foldersVersion'=>self::foldersVersion($folders),'folderTotals'=>['all'=>$total,'unfiled'=>$counts[0]??0]];
    }

    public static function listing(array $input,array $context): array
    {
        $canUpload=self::authorize($context);$page=max(1,min(10000,(int)($input['page']??1)));$folder=(int)($input['folder']??0);
        $args=['post_type'=>'attachment','post_status'=>['inherit','publish'],'post_mime_type'=>array_values(CrmRichContent::MIMES),'posts_per_page'=>36,'paged'=>$page,'s'=>sanitize_text_field((string)($input['search']??'')),'orderby'=>'date ID','order'=>'DESC','suppress_filters'=>false,'crm_next_media'=>true];
        if($folder>0)$args['tax_query']=[['taxonomy'=>self::FOLDERS,'field'=>'term_id','terms'=>[$folder],'include_children'=>false]];
        elseif($folder===-1)$args['tax_query']=[['taxonomy'=>self::FOLDERS,'operator'=>'NOT EXISTS']];
        global $wpdb;$public=self::publicWhere($wpdb->posts);
        $filter=static function($where,$query)use($public){return $query->get('crm_next_media')?$where.' AND '.$public:$where;};
        add_filter('posts_where',$filter,10,2);
        try{
            $query=new \WP_Query($args);global $wpdb;if($wpdb->last_error!=='')throw new \RuntimeException('La médiathèque ne peut pas être chargée. Réessayez.');
            $users=[];foreach($query->posts as $post){$stamp=get_post_meta((int)$post->ID,self::LAST_UPDATE_META,true);if(is_array($stamp)&&(int)($stamp['user_id']??0)>0)$users[]=(int)$stamp['user_id'];}
            if($users)cache_users(array_values(array_unique($users)));
            $items=array_map(static fn($post)=>self::project((int)$post->ID,$canUpload),$query->posts);
        }
        finally{remove_filter('posts_where',$filter,10);}
        return ['items'=>$items,'page'=>$page,'pages'=>(int)$query->max_num_pages,'total'=>(int)$query->found_posts,'canUpload'=>$canUpload,'canOrganize'=>$canUpload,'drive'=>CrmNextDrive::configuration()]+self::folderState($public);
    }

    private static function folder(int $id): int
    {
        if($id<0)throw new \InvalidArgumentException('Dossier invalide.');
        if($id&&(!($term=get_term($id,self::FOLDERS))||is_wp_error($term)))throw new \InvalidArgumentException('Dossier introuvable.');
        return $id;
    }

    public static function save(int $id,array $input,array $context): array
    {
        $canUpload=self::authorize($context);$current=self::item($id,$canUpload);
        if(!$current['canEdit'])throw new \DomainException('Vous ne pouvez pas modifier cette image.',403);
        if(array_diff(array_keys($input),['version','title','alt','caption','description','folder']))throw new \InvalidArgumentException('Champ de média inconnu.');
        foreach(['title'=>200,'alt'=>1000,'caption'=>4000,'description'=>10000] as $key=>$limit)if(!is_string($input[$key]??null)||mb_strlen($input[$key])>$limit)throw new \InvalidArgumentException('Le champ '.$key.' est invalide ou trop long.');
        if(filter_var($input['folder']??null,FILTER_VALIDATE_INT,['options'=>['min_range'=>0]])===false)throw new \InvalidArgumentException('Dossier invalide.');
        $folder=self::folder((int)$input['folder']);
        return Lock::run('media-'.$id,static function()use($id,$input,$folder,$canUpload){
            clean_post_cache($id);$current=self::item($id,$canUpload);if(!$current['canEdit'])throw new \DomainException('Modification refusée.',403);
            if(!is_string($input['version']??null)||!hash_equals($current['version'],$input['version']))throw new \DomainException('Cette image a changé. Relisez ses informations.',409);
            $post=get_post($id);$before=['ID'=>$id,'post_title'=>$post->post_title,'post_excerpt'=>$post->post_excerpt,'post_content'=>$post->post_content];$alt=get_post_meta($id,'_wp_attachment_image_alt',false);$folders=self::folderIds($id);$provenance=get_post_meta($id,self::LAST_UPDATE_META,false);
            $values=['ID'=>$id,'post_title'=>sanitize_text_field($input['title']),'post_excerpt'=>sanitize_textarea_field($input['caption']),'post_content'=>sanitize_textarea_field($input['description'])];$newAlt=sanitize_text_field($input['alt']);
            try{
                $saved=wp_update_post(wp_slash($values),true);if(is_wp_error($saved)||!$saved)throw new \RuntimeException('Enregistrement impossible.');
                update_post_meta($id,'_wp_attachment_image_alt',wp_slash($newAlt));$set=wp_set_object_terms($id,$folder?[$folder]:[],self::FOLDERS,false);if(is_wp_error($set))throw new \RuntimeException('Dossier non enregistré.');
                clean_post_cache($id);$after=self::item($id,$canUpload);
                if($after['title']!==$values['post_title']||$after['caption']!==$values['post_excerpt']||$after['description']!==$values['post_content']||$after['alt']!==$newAlt||$after['folders']!==($folder?[$folder]:[]))throw new \RuntimeException('Enregistrement incomplet.');
                self::recordUpdate($id,$after['version']);$after['lastUpdate']=self::lastUpdate(get_post($id),$after['version']);return $after;
            }catch(\Throwable $error){
                wp_update_post(wp_slash($before));delete_post_meta($id,'_wp_attachment_image_alt');foreach($alt as $value)add_post_meta($id,'_wp_attachment_image_alt',wp_slash($value));wp_set_object_terms($id,$folders,self::FOLDERS,false);clean_post_cache($id);
                delete_post_meta($id,self::LAST_UPDATE_META);foreach($provenance as $value)add_post_meta($id,self::LAST_UPDATE_META,wp_slash($value));
                $restored=get_post($id);if($restored->post_title!==$before['post_title']||$restored->post_excerpt!==$before['post_excerpt']||$restored->post_content!==$before['post_content']||get_post_meta($id,'_wp_attachment_image_alt',false)!==$alt||self::folderIds($id)!==$folders||get_post_meta($id,self::LAST_UPDATE_META,false)!==$provenance)throw new \RuntimeException('La restauration de l’image n’est pas confirmée. Relisez ses informations.',500,$error);
                throw new \RuntimeException('Enregistrement non confirmé. Relisez l’image avant de réessayer.',500,$error);
            }
        });
    }

    public static function createFolder(string $name,int $parent,array $context): array
    {
        if(!self::authorize($context))throw new \DomainException('Création de dossier refusée.',403);
        $name=sanitize_text_field($name);if($name===''||mb_strlen($name)>80)throw new \InvalidArgumentException('Nommez le dossier (80 caractères maximum).');$parent=self::folder($parent);
        return Lock::run('media-folder',static function()use($name,$parent,$context){if(!self::authorize($context))throw new \DomainException('Création de dossier refusée.',403);self::folder($parent);$cursor=$parent;$seen=[];while($cursor){if(isset($seen[$cursor])||count($seen)>=7)throw new \InvalidArgumentException('Un dossier peut avoir huit niveaux maximum.');$seen[$cursor]=true;$cursor=(int)get_term($cursor,self::FOLDERS)->parent;}$exists=term_exists($name,self::FOLDERS,$parent);$term=$exists?:wp_insert_term($name,self::FOLDERS,['parent'=>$parent]);if(is_wp_error($term))throw new \RuntimeException('Création du dossier impossible.');$folders=self::folders();return ['id'=>(int)$term['term_id'],'folders'=>$folders,'foldersVersion'=>self::foldersVersion($folders)];});
    }

    /** Build a complete sibling order before writing. Zero parent/before means root/append. */
    public static function folderPlan(array $rows,int $id,int $parent,int $before): array
    {
        $byId=array_column($rows,null,'id');if(!isset($byId[$id])||($parent&&!isset($byId[$parent])))throw new \InvalidArgumentException('Dossier introuvable.');
        if($id===$parent||$id===$before||($before&&(!isset($byId[$before])||$byId[$before]['parent']!==$parent)))throw new \InvalidArgumentException('Position de dossier invalide.');
        $parents=array_column($rows,'parent','id');$parents[$id]=$parent;
        foreach(array_keys($parents) as $node){$seen=[];while($node){if(isset($seen[$node])||count($seen)>=8)throw new \InvalidArgumentException('Ce déplacement crée un cycle ou dépasse huit niveaux.');$seen[$node]=true;$node=$parents[$node]??0;}}
        $old=(int)$byId[$id]['parent'];$orders=[];
        foreach(array_unique([$old,$parent]) as $group){$siblings=array_values(array_filter(array_column(array_filter($rows,static fn($row)=>$row['parent']===$group),'id'),static fn($value)=>$value!==$id));if($group===$parent){$position=$before?array_search($before,$siblings,true):count($siblings);array_splice($siblings,$position,0,[$id]);}foreach($siblings as $index=>$sibling)$orders[$sibling]=$index;}
        return ['parent'=>$parent,'orders'=>$orders];
    }

    public static function moveFolder(array $input,array $context): array
    {
        if(!self::authorize($context))throw new \DomainException('Organisation des dossiers refusée.',403);
        if(array_diff(array_keys($input),['id','parent','before','version']))throw new \InvalidArgumentException('Champ de dossier inconnu.');
        foreach(['id'=>1,'parent'=>0,'before'=>0] as $key=>$min)if(filter_var($input[$key]??null,FILTER_VALIDATE_INT,['options'=>['min_range'=>$min]])===false)throw new \InvalidArgumentException('Position de dossier invalide.');
        return Lock::run('media-folder',static function()use($input,$context){
            if(!self::authorize($context))throw new \DomainException('Organisation des dossiers refusée.',403);
            $rows=self::folders();if(!is_string($input['version']??null)||!hash_equals(self::foldersVersion($rows),$input['version']))throw new \DomainException('Les dossiers ont changé. Relisez leur organisation.',409);
            $id=(int)$input['id'];$plan=self::folderPlan($rows,$id,(int)$input['parent'],(int)$input['before']);$old=(int)get_term($id,self::FOLDERS)->parent;$snapshot=[];
            foreach($plan['orders'] as $termId=>$order)$snapshot[$termId]=get_term_meta($termId,self::ORDER_META,false);
            try{
                $result=wp_update_term($id,self::FOLDERS,['parent'=>$plan['parent']]);if(is_wp_error($result))throw new \RuntimeException('Déplacement impossible.');
                foreach($plan['orders'] as $termId=>$order){update_term_meta($termId,self::ORDER_META,$order);if((string)get_term_meta($termId,self::ORDER_META,true)!==(string)$order)throw new \RuntimeException('Ordre non enregistré.');}
                if((int)get_term($id,self::FOLDERS)->parent!==$plan['parent'])throw new \RuntimeException('Déplacement incomplet.');
                $after=self::folders();return ['folders'=>$after,'foldersVersion'=>self::foldersVersion($after)];
            }catch(\Throwable $error){
                wp_update_term($id,self::FOLDERS,['parent'=>$old]);foreach($snapshot as $termId=>$values){delete_term_meta($termId,self::ORDER_META);foreach($values as $value)add_term_meta($termId,self::ORDER_META,$value);}
                if((int)get_term($id,self::FOLDERS)->parent!==$old)throw new \RuntimeException('Restauration des dossiers non confirmée. Relisez leur organisation.',500,$error);
                foreach($snapshot as $termId=>$values)if(get_term_meta($termId,self::ORDER_META,false)!==$values)throw new \RuntimeException('Restauration de l’ordre non confirmée. Relisez les dossiers.',500,$error);
                throw new \RuntimeException('Déplacement non confirmé. Relisez les dossiers avant de réessayer.',500,$error);
            }
        });
    }

    /** Validate downloaded bytes with the same limits as browser uploads. */
    public static function validateFile(string $path,string $name): array
    {
        $size=is_file($path)?filesize($path):0;$info=$size?@getimagesize($path):false;
        $type=$size?wp_check_filetype_and_ext($path,sanitize_file_name($name),CrmRichContent::MIMES):[];
        if(!$size||$size>CrmRichContent::MAX_BYTES||!$info||empty($type['ext'])||!in_array($info['mime']??'',CrmRichContent::MIMES,true)||($type['type']??'')!==$info['mime']||$info[0]*$info[1]>40000000)throw new \InvalidArgumentException('Choisissez une image JPG, PNG, GIF ou WebP de 10 Mo et 40 mégapixels maximum.');
        return ['mime'=>$type['type'],'width'=>$info[0],'height'=>$info[1]];
    }

    public static function upload(array $file,string $key,int $folder,array $context,bool $download=false,string $source=''): array
    {
        if(!self::authorize($context))throw new \DomainException('Ajout d’image refusé.',403);
        if(!preg_match('/^[a-zA-Z0-9-]{20,80}$/D',$key))throw new \InvalidArgumentException('Identifiant d’envoi invalide.');
        if(!$download)CrmRichContent::validateImage($file);else{$validated=self::validateFile((string)($file['tmp_name']??''),(string)($file['name']??''));$file['size']=filesize($file['tmp_name']);$file['type']=$validated['mime'];$file['error']=UPLOAD_ERR_OK;}
        $folder=self::folder($folder);$hash=hash_file('sha256',$file['tmp_name']);$request=get_current_user_id().':'.$key;
        return Lock::run('media-upload-'.$request,static function()use($file,$hash,$request,$folder,$source,$context){
            $prior=get_posts(['post_type'=>'attachment','post_status'=>'inherit','posts_per_page'=>1,'meta_key'=>'_crm_next_media_request','meta_value'=>$request]);
            if($prior){$id=(int)$prior[0]->ID;if(get_post_meta($id,'_crm_next_media_sha256',true)!==$hash)throw new \DomainException('Cet envoi correspond à un autre fichier.',409);return self::item($id,true);}
            require_once ABSPATH.'wp-admin/includes/file.php';require_once ABSPATH.'wp-admin/includes/media.php';require_once ABSPATH.'wp-admin/includes/image.php';
            $id=media_handle_sideload($file,0,null,['post_author'=>get_current_user_id(),'meta_input'=>[self::PUBLIC_META=>'1','_crm_next_media_request'=>$request,'_crm_next_media_sha256'=>$hash,'_crm_next_media_source'=>$source]]);
            if(is_wp_error($id)||!$id)throw new \RuntimeException('L’image n’a pas pu être enregistrée.');
            try{if($folder&&is_wp_error(wp_set_object_terms($id,[$folder],self::FOLDERS,false)))throw new \RuntimeException('Dossier non enregistré.');$item=self::item((int)$id,true);if(get_post_meta($id,'_crm_next_media_request',true)!==$request||get_post_meta($id,'_crm_next_media_sha256',true)!==$hash||$item['folders']!==($folder?[$folder]:[]))throw new \RuntimeException('Enregistrement incomplet.');self::recordUpdate((int)$id,$item['version']);$item['lastUpdate']=self::lastUpdate(get_post($id),$item['version']);return $item;}
            catch(\Throwable $error){wp_delete_attachment((int)$id,true);throw new \RuntimeException('Ajout non confirmé. Vérifiez la médiathèque avant de réessayer.',500,$error);}
        });
    }

    public static function request(): void
    {
        if(($_SERVER['REQUEST_METHOD']??'')!=='POST'||!check_ajax_referer('triplan_nonce','nonce',false)){wp_send_json_error(['message'=>'Session expirée. Rechargez la page.'],403);return;}
        $path=null;
        try{
            $context=['scope'=>sanitize_key($_POST['scope']??''),'record_id'=>absint($_POST['record_id']??0)];$canUpload=self::authorize($context);$op=(string)($_POST['operation']??'list');
            if($op==='list')$result=self::listing(wp_unslash($_POST),$context);
            elseif($op==='items'){$ids=json_decode(wp_unslash((string)($_POST['ids']??'[]')),true);if(!is_array($ids)||count($ids)>100)throw new \InvalidArgumentException('Sélection invalide.');foreach($ids as $id)if(filter_var($id,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]])===false)throw new \InvalidArgumentException('Image invalide.');$result=['items'=>array_map(static fn($id)=>self::item((int)$id,$canUpload),$ids)];}
            elseif($op==='save'){$input=json_decode(wp_unslash((string)($_POST['input']??'')),true);if(!is_array($input))throw new \InvalidArgumentException('Formulaire incomplet.');$result=['item'=>self::save(absint($_POST['id']??0),$input,$context)];}
            elseif($op==='folder'){$parent=filter_var($_POST['parent']??0,FILTER_VALIDATE_INT,['options'=>['min_range'=>0]]);if($parent===false)throw new \InvalidArgumentException('Dossier invalide.');$result=self::createFolder(wp_unslash((string)($_POST['name']??'')),$parent,$context);}
            elseif($op==='folder_move'){$input=json_decode(wp_unslash((string)($_POST['input']??'')),true);if(!is_array($input))throw new \InvalidArgumentException('Déplacement incomplet.');$result=self::moveFolder($input,$context);}
            elseif($op==='drive_config_save'){$input=json_decode(wp_unslash((string)($_POST['input']??'')),true);if(!is_array($input))throw new \InvalidArgumentException('Configuration incomplète.');$result=['drive'=>CrmNextDrive::configure($input)];}
            elseif($op==='upload')$result=['item'=>self::upload($_FILES['image']??[],(string)($_POST['request_id']??''),absint($_POST['folder']??0),$context)];
            elseif($op==='drive'){
                if(!$canUpload)throw new \DomainException('Import refusé.',403);
                $download=CrmNextDrive::download((string)($_POST['file_id']??''),(string)($_POST['access_token']??''),(string)($_POST['resource_key']??''));$path=$download['path'];
                $result=['item'=>self::upload(['tmp_name'=>$path,'name'=>$download['name'],'error'=>UPLOAD_ERR_OK],(string)($_POST['request_id']??''),absint($_POST['folder']??0),$context,true,'drive:'.$download['sourceId'])];
            }else throw new \InvalidArgumentException('Action inconnue.');
            // WordPress JSON responses terminate the request; clean before wp_die, not only in finally.
            if($path&&is_file($path))unlink($path);$path=null;
            wp_send_json_success($result);
        }catch(\Throwable $error){if($path&&is_file($path))unlink($path);$path=null;$status=in_array($error->getCode(),[403,404,409],true)?$error->getCode():($error instanceof \InvalidArgumentException?422:500);wp_send_json_error(['message'=>$error->getMessage(),'uncertain'=>$error->getCode()===500&&$error->getPrevious()!==null],$status);}
        finally{if($path&&is_file($path))unlink($path);}
    }
}
