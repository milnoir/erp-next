<?php
namespace CrmNext\Modules\RichEditor;

/**
 * The rich editor's server endpoints: team mentions, profile badges, image uploads, media frames and private
 * images. The application's editor assets and WordPress editor settings stay with the application.
 */
final class RichEndpoints
{
    public static function boot(): void
    {
        add_action('wp_ajax_triplan_rich_members', [CrmRichContent::class, 'membersRequest']);
        add_action('wp_ajax_triplan_rich_profile', [CrmRichContent::class, 'profileRequest']);
        add_action('wp_ajax_triplan_rich_image', [CrmRichContent::class, 'uploadRequest']);
        add_action('wp_ajax_query-attachments', [CrmRichMedia::class, 'queryRequest'], 0);
        add_action('admin_post_triplan_rich_image', [CrmRichContent::class, 'serveImage']);
        add_action('init', static function () {
            register_post_type('crm_rich_image', ['public'=>false, 'show_ui'=>false, 'show_in_rest'=>false,
                'rewrite'=>false, 'query_var'=>false, 'supports'=>[],
                'capabilities'=>['create_posts'=>'do_not_allow'], 'map_meta_cap'=>true]);
        });
    }
}
