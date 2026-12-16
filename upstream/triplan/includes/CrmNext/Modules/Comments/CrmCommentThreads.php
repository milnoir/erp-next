<?php
namespace CrmNext\Modules\Comments;

use CrmNext\Core\Access\Permissions;

/** Shared thread behavior. Object adapters own admission, storage type and rendering. */
final class CrmCommentThreads
{
    public static function lockName(string $type, int $objectId): string
    {
        global $wpdb;
        return 'crm-comment-' . substr(hash('sha256', $wpdb->prefix . ':' . $type . ':' . $objectId), 0, 40);
    }

    public static function admin(): bool { return Permissions::currentUserHasAnyRole(['administrator']); }
    public static function deleted(int $id): bool { return (bool)get_post_meta($id, '_crm_comment_deleted', true); }

    private static function comment(string $type, int $objectId, int $id)
    {
        $post = get_post($id);
        if (!$post || $post->post_type !== $type || (int)$post->post_parent !== $objectId || $post->post_status !== 'private') {
            throw new \RuntimeException('Commentaire indisponible.', 404);
        }
        return $post;
    }

    /** Resolve the root on the server; replies to replies stay at depth one. */
    public static function reply(string $type, int $objectId, int $target): array
    {
        if (!$target) return ['meta'=>[], 'prefix'=>''];
        $post = self::comment($type, $objectId, $target);
        if (self::deleted($target)) throw new \RuntimeException('Ce commentaire a été supprimé. Choisissez une autre réponse.', 409);
        $root = (int)get_post_meta($target, '_crm_comment_root', true) ?: $target;
        self::comment($type, $objectId, $root);
        $user = get_userdata((int)$post->post_author);
        $label = $user ? $user->display_name : 'Membre de l’équipe';
        $prefix = '<p><span class="crm-mention" data-mention-id="'.(int)$post->post_author.'" data-mention-label="'.esc_attr($label).'">@'.esc_html($label).'</span>&nbsp;</p>';
        return ['meta'=>['_crm_comment_root'=>$root, '_crm_comment_reply_to'=>$target], 'prefix'=>$prefix];
    }

    public static function metadata($post): array
    {
        $deleted = self::deleted((int)$post->ID);
        return ['root_id'=>(int)get_post_meta($post->ID, '_crm_comment_root', true),
            'reply_to'=>(int)get_post_meta($post->ID, '_crm_comment_reply_to', true),
            'deleted'=>$deleted, 'can_delete'=>self::admin() && !$deleted,
            'can_restore'=>self::admin() && $deleted];
    }

    /** Reversible moderation: keep thread relationships and retained files intact. */
    public static function moderate(string $type, int $objectId, int $id, bool $restore = false)
    {
        if (!self::admin()) throw new \RuntimeException('Seuls les administrateurs peuvent supprimer un commentaire.', 403);
        global $wpdb;
        $lock = self::lockName($type, $objectId);
        if ((int)$wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 5)', $lock)) !== 1) throw new \RuntimeException('Enregistrement en cours. Réessayez.');
        try {
            $post = self::comment($type, $objectId, $id);
            if ($restore) delete_post_meta($id, '_crm_comment_deleted');
            else update_post_meta($id, '_crm_comment_deleted', ['by'=>get_current_user_id(), 'at'=>gmdate('c')]);
            if (self::deleted($id) === $restore) throw new \RuntimeException('Impossible de modifier le commentaire.');
            return $post;
        } finally {$wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $lock));}
    }

    /** Include missing ancestors and refresh visible rows after remote moderation. */
    public static function contextRows(string $type, int $objectId, array $rows, array $known, callable $present): array
    {
        $roots = array_filter(array_map(static fn($row)=>(int)($row['root_id'] ?? 0), $rows));
        $ids = array_values(array_unique(array_filter(array_merge($roots, array_slice(array_map('absint',$known), -500)))));
        if (!$ids) return [];
        $posts = get_posts(['post_type'=>$type,'post_parent'=>$objectId,'post_status'=>'private','post__in'=>$ids,'posts_per_page'=>count($ids)]);
        return array_map($present, $posts);
    }

    /** Team members tagged in stored comment HTML (`data-mention-id`), each once. The reply prefix is a tag too (#1411). */
    public static function mentions(string $html): array
    {
        preg_match_all('/\sdata-mention-id\s*=\s*["\']?(\d+)/i', $html, $matches);
        return array_values(array_unique(array_filter(array_map('intval', $matches[1]))));
    }

    public static function known(): array
    {
        $value = json_decode((string)wp_unslash($_POST['known_ids'] ?? '[]'), true);
        return is_array($value) ? array_slice(array_filter($value, 'is_numeric'), -500) : [];
    }
}
