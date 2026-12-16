<?php

namespace CrmNext\Modules\Comments;

use CrmNext\Core\Access\Permissions;
use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Access\CrmAjaxAccess;
use CrmNext\Core\App;
use CrmNext\Core\Hooks;
use CrmNext\Modules\RichEditor\CrmRichContent;

/** Reusable private object conversation; adapters declare storage and object admission. */
abstract class ObjectComments
{
    protected const META_PREFIX = '_crm_';
    protected const ROLES = [];
    protected const FILE_NONCE = '';
    protected const ID_FIELD = 'object_id';
    public const MAX_FILES = 5;
    public const MAX_BYTES = 10485760;
    public const MIMES = ['jpg|jpeg' => 'image/jpeg', 'png' => 'image/png', 'gif' => 'image/gif',
        'webp' => 'image/webp', 'pdf' => 'application/pdf', 'mp4' => 'video/mp4', 'webm' => 'video/webm',
        'mp3' => 'audio/mpeg', 'm4a' => 'audio/mp4'];

    public static function boot(): void
    {
        add_action('init', [static::class, 'register']);
        add_action('wp_ajax_triplan_' . static::SLUG . '_comments', [static::class, 'ajax']);
        add_action('admin_post_triplan_' . static::SLUG . '_comment_file', [static::class, 'download']);
    }

    public static function register(): void
    {
        register_post_type(static::POST_TYPE, ['label' => 'Commentaires internes', 'public' => false,
            'publicly_queryable' => false, 'exclude_from_search' => true, 'show_ui' => false,
            'show_in_rest' => false, 'rewrite' => false, 'query_var' => false, 'supports' => [],
            'capabilities' => ['create_posts' => 'do_not_allow'], 'map_meta_cap' => true]);
    }

    public static function authorize(int $objectId): void
    {
        if (!CrmAccess::admitted() || (static::ROLES && !Permissions::currentUserHasAnyRole(static::ROLES))) {
            throw new \RuntimeException('Accès refusé.', 403);
        }
        if ($objectId <= 0 || get_post_type($objectId) !== static::OBJECT_TYPE
            || in_array(get_post_status($objectId), [false, 'trash', 'auto-draft'], true)) {
            throw new \RuntimeException('Cette fiche est indisponible.', 404);
        }
        if (!CrmAccess::any(CrmAjaxAccess::recordPermissions($objectId))) {
            throw new \RuntimeException('Vous n’avez pas accès à cette fiche.', 403);
        }
    }

    /** The same admission as authorize(), for a team member who may not be the current user (#1411). */
    public static function readableBy(int $objectId, \WP_User $user): bool
    {
        if ($objectId <= 0 || get_post_type($objectId) !== static::OBJECT_TYPE
            || in_array(get_post_status($objectId), [false, 'trash', 'auto-draft'], true)) return false;
        return self::admits($user, static::ROLES, CrmAjaxAccess::recordPermissions($objectId));
    }

    /** A thread's admission (roles, then any of its permissions) for any team member, as authorize() checks the current one. */
    public static function admits(\WP_User $user, array $roles, array $permissions): bool
    {
        if (!CrmAccess::admitted($user)) return false;
        $permissions = array_values(array_filter($permissions));
        if (!array_filter($permissions, static fn($permission) => CrmAccess::allows($permission, $user))) return false;
        if (!$roles || array_intersect($roles, (array) $user->roles)) return true;
        // Configured CRM roles reach the module's actions through an explicit grant (Permissions).
        if (count($roles) < 2) return false;
        foreach ($permissions as $permission) if (CrmAccess::explicitlyAllows($permission, $user)) return true;
        return false;
    }

    /**
     * Tells the listeners of hook comments.created (callable(comment id)) that a comment was published, also on a
     * replayed request key so a retry delivers what an interrupted request did not. A listener's failure is logged and
     * never undoes or hides the comment.
     */
    public static function created(int $commentId): void
    {
        foreach (Hooks::all('comments.created') as $listener) {
            try { $listener($commentId); }
            catch (\Throwable $error) { App::log('comment listener: ' . $error->getMessage()); }
        }
    }

    public static function sanitize(string $html): string
    {
        if (strlen($html) > 60000) throw new \InvalidArgumentException('Le commentaire est trop long.');
        return CrmRichContent::sanitize($html);
    }

    /** A configured private directory is mandatory; never fall back to public uploads. */
    private static function storage(): string
    {
        $path = App::privateDirectory() ?? '';
        if (!$path || (!is_dir($path) && !mkdir($path, 0700, true))) {
            throw new \RuntimeException('Le stockage des pièces jointes est indisponible.');
        }
        $path = realpath($path);
        foreach ([ABSPATH, $_SERVER['DOCUMENT_ROOT'] ?? ''] as $publicRoot) {
            $publicRoot = $publicRoot ? realpath($publicRoot) : false;
            if ($publicRoot && ($path === $publicRoot || str_starts_with($path, $publicRoot . DIRECTORY_SEPARATOR))) {
                throw new \RuntimeException('Le stockage des pièces jointes doit être privé.');
            }
        }
        return $path;
    }

    /** Validate the entire batch before creating a comment or moving any file. */
    public static function validateFiles(array $files): array
    {
        if (!$files) return [];
        if (!isset($files['name']) || !is_array($files['name']) || count($files['name']) > static::MAX_FILES) {
            throw new \InvalidArgumentException('Joignez au maximum 5 fichiers.');
        }
        $validated = [];
        foreach ($files['name'] as $i => $name) {
            $error = $files['error'][$i] ?? UPLOAD_ERR_NO_FILE;
            if ($error === UPLOAD_ERR_NO_FILE) continue;
            $tmp = $files['tmp_name'][$i] ?? '';
            if ($error !== UPLOAD_ERR_OK || !is_string($tmp) || !is_uploaded_file($tmp)) {
                throw new \InvalidArgumentException('Un fichier n’a pas été reçu. Réessayez (10 Mo maximum par fichier).');
            }
            $size = filesize($tmp);
            if (!$size || $size > static::MAX_BYTES) throw new \InvalidArgumentException('Chaque fichier doit peser entre 1 octet et 10 Mo.');
            $name = sanitize_file_name((string) $name);
            $type = wp_check_filetype_and_ext($tmp, $name, static::MIMES);
            $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($tmp);
            if (empty($type['ext']) || empty($type['type']) || $type['type'] !== $mime) {
                throw new \InvalidArgumentException('Format non pris en charge : images JPG, PNG, GIF, WebP, PDF, MP4, WebM, MP3 ou M4A.');
            }
            $validated[] = ['tmp' => $tmp, 'name' => $name, 'size' => $size, 'mime' => $mime];
        }
        return $validated;
    }

    public static function create(int $objectId, string $html, string $requestKey, array $files = [], int $replyTo = 0): array
    {
        $comment = self::store($objectId, $html, $requestKey, $files, $replyTo); // Forwarding call: static:: stays the adapter.
        self::created((int) $comment['id']);
        return $comment;
    }

    private static function store(int $objectId, string $html, string $requestKey, array $files, int $replyTo): array
    {
        static::authorize($objectId);
        if (!preg_match('/^[a-zA-Z0-9-]{16,80}$/D', $requestKey)) throw new \InvalidArgumentException('Identifiant de commentaire invalide.');
        $html = static::sanitize($html);
        global $wpdb;
        $key = hash('sha256', $objectId . ':' . get_current_user_id() . ':' . $requestKey);
        $lock = CrmCommentThreads::lockName(static::POST_TYPE, $objectId);
        if ((int) $wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 5)', $lock)) !== 1) {
            throw new \RuntimeException('Un enregistrement est en cours. Réessayez.');
        }
        $moved = []; $commentId = 0;
        try {
            $existing = $wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_type=%s AND post_name=%s AND post_parent=%d AND post_status='private' LIMIT 1", static::POST_TYPE, $key, $objectId));
            if ($existing) return static::present(get_post((int) $existing));
            $reply = CrmCommentThreads::reply(static::POST_TYPE, $objectId, $replyTo);
            $uploads = static::validateFiles($files);
            if (!trim(html_entity_decode(wp_strip_all_tags($html), ENT_QUOTES, 'UTF-8'), " \t\n\r\0\x0B\xC2\xA0") && !$uploads && !preg_match('/<img\s/i', $html)) {
                throw new \InvalidArgumentException('Écrivez un commentaire ou joignez un fichier.');
            }
            $attachments = [];
            if ($uploads) {
                $root = static::storage();
                foreach ($uploads as $file) {
                    $token = bin2hex(random_bytes(24));
                    $target = $root . DIRECTORY_SEPARATOR . $token;
                    if (!move_uploaded_file($file['tmp'], $target)) throw new \RuntimeException('Impossible de conserver la pièce jointe. Réessayez.');
                    $moved[] = $target;
                    chmod($target, 0600);
                    unset($file['tmp']);
                    $attachments[] = array_merge($file, ['token' => $token]);
                }
            }
            // Parent and actor are server-owned; the parent record is never saved here.
            static::authorize($objectId);
            $user = wp_get_current_user();
            $commentId = wp_insert_post(wp_slash(['post_type' => static::POST_TYPE, 'post_status' => 'private',
                'post_parent' => $objectId, 'post_author' => get_current_user_id(), 'post_name' => $key,
                'post_title' => 'Commentaire interne', 'post_content' => $reply['prefix'] . $html,
                'meta_input' => $reply['meta'] + [static::META_PREFIX . 'author' => $user->display_name,
                    static::META_PREFIX . 'files' => $attachments]]), true);
            if (is_wp_error($commentId)) { $commentId = 0; throw new \RuntimeException('Impossible d’enregistrer le commentaire.'); }
            if (!$commentId || count((array) get_post_meta($commentId, static::META_PREFIX . 'files', true)) !== count($attachments)) {
                throw new \RuntimeException('Impossible d’enregistrer les pièces jointes.');
            }
            return static::present(get_post($commentId));
        } catch (\Throwable $error) {
            if ($commentId) wp_delete_post($commentId, true);
            foreach ($moved as $path) if (is_file($path)) unlink($path);
            throw $error;
        } finally {
            $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $lock));
        }
    }

    /** Total thread entries, including replies and retained moderation placeholders. */
    private static function count(int $objectId): int
    {
        global $wpdb;
        return (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type=%s AND post_parent=%d AND post_status='private'", static::POST_TYPE, $objectId));
    }

    public static function listing(int $objectId, int $before = 0): array
    {
        static::authorize($objectId);
        global $wpdb;
        $rows = $wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->posts} WHERE post_type=%s AND post_parent=%d AND post_status='private' AND ID < %d ORDER BY ID DESC LIMIT 31", static::POST_TYPE, $objectId, $before ?: PHP_INT_MAX));
        $more = count($rows) > 30;
        $rows = array_slice($rows, 0, 30);
        return ['rows' => array_map([static::class, 'present'], array_reverse($rows)), 'has_more' => $more,
            'before' => $rows ? (int) end($rows)->ID : 0, 'count' => self::count($objectId)];
    }

    public static function present($post): array
    {
        $deleted = CrmCommentThreads::deleted((int)$post->ID);
        $files = [];
        foreach ((array) get_post_meta($post->ID, static::META_PREFIX . 'files', true) as $i => $file) {
            if ($deleted || !is_array($file)) continue;
            $files[] = ['name' => $file['name'], 'size' => $file['size'], 'mime' => $file['mime'],
                'url' => add_query_arg(['action' => 'triplan_' . static::SLUG . '_comment_file', 'comment_id' => $post->ID,
                    'file' => $i, 'nonce' => wp_create_nonce(static::FILE_NONCE . $post->ID)], admin_url('admin-post.php', 'relative'))];
        }
        return CrmCommentThreads::metadata($post) + ['id' => (int) $post->ID, static::ID_FIELD => (int) $post->post_parent, 'object_id' => (int) $post->post_parent, 'object_type' => static::OBJECT_TYPE,
            'author_id' => (int) $post->post_author, 'author' => (string) get_post_meta($post->ID, static::META_PREFIX . 'author', true),
            'created_at' => get_post_time('c', true, $post), 'created_label' => get_post_time('d/m/Y à H:i', false, $post),
            'html' => $deleted ? '' : static::sanitize($post->post_content), 'files' => $files];
    }

    public static function ajax(): void
    {
        if (!check_ajax_referer('triplan_nonce', 'nonce', false)) { wp_send_json_error(['message' => 'Session expirée. Rechargez la page.'], 403); return; }
        try {
            $objectId = absint($_POST[static::ID_FIELD] ?? 0);
            static::authorize($objectId);
            if (($_POST['operation'] ?? 'list') === 'create') {
                $result = ['comment' => static::create($objectId, (string) wp_unslash($_POST['html'] ?? ''),
                    (string) ($_POST['request_key'] ?? ''), $_FILES['media'] ?? [], absint($_POST['reply_to'] ?? 0))];
            } elseif (in_array($_POST['operation'] ?? '', ['delete','restore'], true)) {
                $result = ['comment'=>static::present(CrmCommentThreads::moderate(static::POST_TYPE, $objectId, absint($_POST['comment_id'] ?? 0), $_POST['operation'] === 'restore'))];
            } else {
                $result = static::listing($objectId, absint($_POST['before'] ?? 0));
                $result['context_rows'] = CrmCommentThreads::contextRows(static::POST_TYPE, $objectId, $result['rows'], CrmCommentThreads::known(), [static::class,'present']);
            }
            $result['count'] ??= self::count($objectId);
            wp_send_json_success($result);
        } catch (\Throwable $error) {
            $code = in_array($error->getCode(), [403, 404], true) ? $error->getCode() : 400;
            wp_send_json_error(['message' => $error instanceof \RuntimeException || $error instanceof \InvalidArgumentException
                ? $error->getMessage() : 'Impossible de traiter le commentaire. Réessayez.'], $code);
        }
    }

    public static function file(int $commentId, int $index): array
    {
        $post = get_post($commentId);
        if (!$post || $post->post_type !== static::POST_TYPE || $post->post_status !== 'private' || CrmCommentThreads::deleted($commentId)) throw new \RuntimeException('Fichier indisponible.', 404);
        static::authorize((int) $post->post_parent);
        $file = ((array) get_post_meta($commentId, static::META_PREFIX . 'files', true))[$index] ?? null;
        if (!$file || !preg_match('/^[a-f0-9]{48}$/D', $file['token'] ?? '')) throw new \RuntimeException('Fichier indisponible.', 404);
        $path = static::storage() . DIRECTORY_SEPARATOR . $file['token'];
        if (!is_file($path) || is_link($path)) throw new \RuntimeException('Fichier indisponible.', 404);
        return array_merge($file, ['path' => $path]);
    }

    public static function download(): void
    {
        $id = absint($_GET['comment_id'] ?? 0);
        if (!wp_verify_nonce($_GET['nonce'] ?? '', static::FILE_NONCE . $id)) { wp_die('Accès refusé.', '', ['response' => 403]); return; }
        try { $file = static::file($id, (int) ($_GET['file'] ?? -1)); }
        catch (\Throwable $error) { wp_die('Fichier indisponible.', '', ['response' => 403]); return; }
        nocache_headers();
        header('Cache-Control: private, no-store');
        header('X-Content-Type-Options: nosniff');
        header('Content-Type: application/octet-stream');
        header("Content-Disposition: attachment; filename*=UTF-8''" . rawurlencode($file['name']));
        header('Content-Length: ' . filesize($file['path']));
        readfile($file['path']);
        exit;
    }
}
