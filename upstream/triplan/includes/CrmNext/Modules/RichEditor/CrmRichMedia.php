<?php
namespace CrmNext\Modules\RichEditor;

/** WordPress media-frame adapter; no global upload capability is granted. */
final class CrmRichMedia
{
    public static function queryRequest(): void
    {
        $query = (array) ($_REQUEST['query'] ?? []);
        if (!isset($query['crmRichScope'])) return; // Other native media frames keep core behavior.
        if (!wp_verify_nonce($query['crmRichNonce'] ?? '', 'triplan-rich-editor')) {
            wp_send_json_error(['message'=>'Session expirée. Rechargez la page.'], 403); return;
        }
        try {
            wp_send_json_success(self::query(sanitize_key($query['crmRichScope']), absint($query['crmRichRecord'] ?? 0),
                sanitize_text_field(wp_unslash($query['s'] ?? '')), max(1, absint($query['paged'] ?? 1)),
                ['year'=>absint($query['year'] ?? 0),'monthnum'=>absint($query['monthnum'] ?? 0)]));
        } catch (\Throwable $error) { wp_send_json_error(['message'=>'Médiathèque indisponible pour ce champ.'], 403); }
    }

    public static function query(string $scope, int $recordId, string $search = '', int $page = 1, array $date = []): array
    {
        $private = CrmRichContent::authorizeScope($scope, $recordId);
        $args = ['post_type'=>$private ? 'crm_rich_image' : 'attachment', 'post_status'=>$private ? 'private' : 'inherit',
            'posts_per_page'=>40, 'paged'=>max(1,$page), 's'=>$search, 'orderby'=>'date', 'order'=>'DESC'];
        if (($date['year'] ?? 0) >= 1970 && $date['year'] <= 9999) $args['year'] = (int)$date['year'];
        if (($date['monthnum'] ?? 0) >= 1 && $date['monthnum'] <= 12) $args['monthnum'] = (int)$date['monthnum'];
        $filter = null;
        if ($private) {
            // Private fields can reuse public WP photos as well as their own
            // protected uploads. Pagination/search remain one database query.
            $args['post_type'] = ['attachment','crm_rich_image'];
            $args['post_status'] = ['inherit','private'];
            $args['suppress_filters'] = false;
            $args['crm_rich_library'] = $scope . ':' . $recordId;
            $filter = static function ($where, $query) use ($scope, $recordId) {
                if ($query->get('crm_rich_library') !== $scope . ':' . $recordId) return $where;
                global $wpdb;
                $scopeMeta = '%'.$wpdb->esc_like('s:5:"scope";s:'.strlen($scope).':"'.$scope.'";').'%';
                return $where . $wpdb->prepare(" AND (({$wpdb->posts}.post_type='attachment' AND {$wpdb->posts}.post_status='inherit' AND {$wpdb->posts}.post_mime_type IN (%s,%s,%s,%s)) OR ({$wpdb->posts}.post_type='crm_rich_image' AND {$wpdb->posts}.post_parent=%d AND EXISTS (SELECT 1 FROM {$wpdb->postmeta} rich_meta WHERE rich_meta.post_id={$wpdb->posts}.ID AND rich_meta.meta_key='_rich_image' AND rich_meta.meta_value LIKE %s)))", ...array_merge(array_values(CrmRichContent::MIMES),[$recordId,$scopeMeta]));
            };
            add_filter('posts_where', $filter, 10, 2);
        } else $args['post_mime_type'] = array_values(CrmRichContent::MIMES);
        $rows = [];
        try {foreach (get_posts($args) as $post) {
            try { $rows[] = self::item((int)$post->ID, $post->post_type === 'crm_rich_image'); }
            catch (\Throwable $error) { /* An unavailable file must not expose another record. */ }
        }} finally {if ($filter) remove_filter('posts_where', $filter, 10);}
        return $rows;
    }

    public static function item(int $id, bool $private, array $dimensions = []): array
    {
        $post = get_post($id);
        if ($private) {
            $file = CrmRichContent::privateImage($id);
            $info = $dimensions ?: @getimagesize($file['path']);
            $width = (int)($info['width'] ?? $info[0] ?? 0); $height = (int)($info['height'] ?? $info[1] ?? 0);
            $mime = $file['mime']; $url = add_query_arg(['action'=>'triplan_rich_image','image_id'=>$id],admin_url('admin-post.php'));
            $size = filesize($file['path']); $alt = '';
        } else {
            if (!$post || $post->post_type !== 'attachment' || !in_array($post->post_mime_type, CrmRichContent::MIMES, true)) throw new \RuntimeException('Image indisponible.');
            $meta = (array)wp_get_attachment_metadata($id);
            $width = (int)($meta['width'] ?? $dimensions['width'] ?? 0); $height = (int)($meta['height'] ?? $dimensions['height'] ?? 0);
            $mime = $post->post_mime_type; $url = wp_get_attachment_url($id); $size = $meta['filesize'] ?? 0;
            $alt = (string)get_post_meta($id,'_wp_attachment_image_alt',true);
        }
        $full = ['url'=>$url,'width'=>$width,'height'=>$height,'orientation'=>$width > $height ? 'landscape' : 'portrait'];
        $sizes = ['full'=>$full];
        if (!$private) foreach (['thumbnail','medium','large'] as $name) {
            $src = wp_get_attachment_image_src($id,$name);
            if ($src) $sizes[$name] = ['url'=>$src[0],'width'=>$src[1],'height'=>$src[2],'orientation'=>$full['orientation']];
        }
        return $full + ['id'=>$id,'title'=>$post->post_title,'filename'=>$post->post_title,'alt'=>$alt,
            'caption'=>'','description'=>'','name'=>$post->post_name,'status'=>$post->post_status,
            'type'=>'image','subtype'=>explode('/',$mime)[1],'mime'=>$mime,'icon'=>$url,'link'=>$url,
            'date'=>strtotime($post->post_date_gmt.' UTC')*1000,'modified'=>strtotime($post->post_modified_gmt.' UTC')*1000,
            'dateFormatted'=>mysql2date('d/m/Y',$post->post_date),'sizes'=>$sizes,'filesizeInBytes'=>$size,
            'filesizeHumanReadable'=>$size ? size_format($size) : '', 'uploadedTo'=>(int)$post->post_parent,
            'nonces'=>['update'=>false,'delete'=>false,'edit'=>false],'editLink'=>false,'meta'=>false];
    }
}
