<?php
namespace CrmNext\Modules\RichEditor;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Access\CrmRoles;
use CrmNext\Core\Access\UserAccessStatus;
use CrmNext\Core\App;
use CrmNext\Core\Hooks;

/** Shared rich HTML, staff directory projection and scoped image storage. */
final class CrmRichContent
{
    public const MIMES = ['jpg|jpeg'=>'image/jpeg', 'png'=>'image/png', 'gif'=>'image/gif', 'webp'=>'image/webp'];
    public const MAX_BYTES = 10485760;

    public static function sanitize(string $html): string
    {
        $allowed = array_fill_keys(['p','div','br','strong','b','em','i','u','s','del','ul','ol','li','h1','h2','h3','h4','h5','h6','blockquote','pre','code','sub','sup','hr'], ['style'=>true]);
        $allowed['a'] = ['href'=>true,'title'=>true,'target'=>true,'rel'=>true,'style'=>true];
        $allowed['span'] = ['style'=>true,'class'=>true,'data-mention-id'=>true,'data-mention-label'=>true];
        $allowed['img'] = ['src'=>true,'alt'=>true,'title'=>true,'width'=>true,'height'=>true,'style'=>true];
        // Limit CSS to text/image formatting; newer WordPress versions also allow
        // positioning properties that an internal conversation must not retain.
        $styles = static fn($properties) => array_values(array_intersect($properties, [
            'color','background-color','font-size','font-weight','font-style','font-family',
            'text-decoration','text-align','line-height','letter-spacing','vertical-align',
            'width','height','max-width','margin-left','margin-right','padding-left']));
        add_filter('safe_style_css', $styles);
        try { return trim(wp_kses($html, $allowed, ['https','http','mailto','tel'])); }
        finally { remove_filter('safe_style_css', $styles); }
    }

    public static function members(): array
    {
        if (!CrmAccess::admitted()) throw new \RuntimeException('Accès refusé.', 403);
        $roles = CrmRoles::shown();
        $users = get_users(['role__in'=>array_keys($roles), 'orderby'=>'display_name', 'order'=>'ASC', 'number'=>-1]);
        $rows = [];
        foreach ($users as $user) {
            if (UserAccessStatus::blocked((int) $user->ID)) continue;
            $teamRoles = array_intersect((array) $user->roles, array_keys($roles));
            if (!$teamRoles) continue;
            $rows[] = ['id'=>(int) $user->ID, 'name'=>$user->display_name,
                'role'=>implode(', ', array_map(static fn($role) => $roles[$role], $teamRoles))];
        }
        return $rows; // No logins, e-mail addresses, phone numbers or customer accounts.
    }

    /**
     * Returns true for private images, false for public content images. The application's scope rules
     * decide (hook rich.scopes: callable(scope, id): ?bool, first answer wins, throws to deny); a scope
     * no rule answers is refused.
     */
    public static function authorizeScope(string $scope, int $id = 0): bool
    {
        if (!CrmAccess::admitted()) throw new \RuntimeException('Accès refusé.', 403);
        foreach (Hooks::all('rich.scopes') as $rule) {
            $private = $rule($scope, $id);
            if ($private !== null) return (bool) $private;
        }
        throw new \RuntimeException('Accès refusé.', 403);
    }

    private static function request(callable $callback): void
    {
        if (!check_ajax_referer('triplan-rich-editor', 'nonce', false)) { wp_send_json_error(['message'=>'Session expirée. Rechargez la page.'], 403); return; }
        try { wp_send_json_success($callback()); }
        catch (\Throwable $error) {
            $code = in_array((int) $error->getCode(), [403,404], true) ? (int) $error->getCode() : 400;
            wp_send_json_error(['message'=>$error instanceof \RuntimeException || $error instanceof \InvalidArgumentException ? $error->getMessage() : 'Opération impossible. Réessayez.'], $code);
        }
    }

    public static function membersRequest(): void { self::request(static fn() => ['members'=>self::members()]); }

    public static function profileRequest(): void { self::request(static fn() => self::profile(absint($_POST['user_id'] ?? 0))); }

    /** On-demand CRM badge, never embedded in public HTML or the suggestion directory. */
    public static function profile(int $id): array
    {
        if (!CrmAccess::admitted()) throw new \RuntimeException('Accès refusé.', 403);
        $user = get_userdata($id); $roles = CrmRoles::shown();
        $teamRoles = $user ? array_intersect((array)$user->roles, array_keys($roles)) : [];
        if (!$teamRoles) throw new \RuntimeException('Profil indisponible.', 404);
        $status = UserAccessStatus::get($id);
        return ['id'=>$id, 'name'=>$user->display_name,
            'roles'=>array_values(array_map(static fn($role) => $roles[$role], $teamRoles)),
            'status'=>$status, 'status_label'=>UserAccessStatus::choices()[$status],
            'phone'=>self::phone($id)];
    }

    /** A staff member's phone (hook users.phone: callable(id): string; otherwise the user meta phone). */
    private static function phone(int $id): string
    {
        $phone = Hooks::get('users.phone');
        return $phone ? (string) $phone($id) : (string) get_user_meta($id, 'phone', true);
    }

    public static function validateImage(array $file): array
    {
        $path = $file['tmp_name'] ?? '';
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_string($path) || !is_uploaded_file($path)) throw new \InvalidArgumentException('Image non reçue. Réessayez.');
        $size = filesize($path);
        if (!$size || $size > self::MAX_BYTES) throw new \InvalidArgumentException('L’image doit peser au maximum 10 Mo.');
        $type = wp_check_filetype_and_ext($path, sanitize_file_name((string) ($file['name'] ?? '')), self::MIMES);
        $info = @getimagesize($path);
        if (empty($type['ext']) || !$info || !in_array($info['mime'] ?? '', self::MIMES, true) || $info['mime'] !== $type['type']
            || $info[0] * $info[1] > 40000000) throw new \InvalidArgumentException('Choisissez une image JPG, PNG, GIF ou WebP (40 mégapixels maximum).');
        return ['mime'=>$type['type'],'width'=>$info[0],'height'=>$info[1]];
    }

    private static function storage(): string
    {
        $directory = App::privateDirectory();
        $base = $directory !== null ? realpath($directory) : false;
        if (!$base) throw new \RuntimeException('Le stockage privé des images est indisponible.');
        foreach ([ABSPATH, $_SERVER['DOCUMENT_ROOT'] ?? ''] as $root) {
            $root = $root ? realpath($root) : false;
            if ($root && ($base === $root || str_starts_with($base, $root . DIRECTORY_SEPARATOR))) throw new \RuntimeException('Le stockage des images doit être privé.');
        }
        $path = $base . DIRECTORY_SEPARATOR . 'rich-images';
        if (!is_dir($path) && !mkdir($path, 0700, true)) throw new \RuntimeException('Le stockage des images est indisponible.');
        if (is_link($path)) throw new \RuntimeException('Stockage invalide.');
        return $path;
    }

    public static function uploadRequest(): void
    {
        self::request(static function () {
            $scope = sanitize_key($_POST['scope'] ?? ''); $recordId = absint($_POST['record_id'] ?? 0);
            $private = self::authorizeScope($scope, $recordId);
            $file = $_FILES['image'] ?? [];
            $image = self::validateImage($file);
            if (!$private) {
                require_once ABSPATH . 'wp-admin/includes/file.php';
                require_once ABSPATH . 'wp-admin/includes/media.php';
                require_once ABSPATH . 'wp-admin/includes/image.php';
                $id = media_handle_upload('image', 0, [], ['test_form'=>false, 'mimes'=>self::MIMES]);
                if (is_wp_error($id)) throw new \RuntimeException('Impossible d’enregistrer l’image.');
                return !empty($_POST['media_library']) ? CrmRichMedia::item($id, false, $image) : $image + ['url'=>wp_get_attachment_url($id), 'id'=>$id];
            }
            $token = bin2hex(random_bytes(24)); $path = self::storage() . DIRECTORY_SEPARATOR . $token;
            if (!move_uploaded_file($file['tmp_name'], $path)) throw new \RuntimeException('Impossible d’enregistrer l’image.');
            chmod($path, 0600);
            $id = wp_insert_post(['post_type'=>'crm_rich_image','post_status'=>'private','post_parent'=>$recordId,
                'post_author'=>get_current_user_id(), 'post_title'=>sanitize_file_name($file['name']),
                'meta_input'=>['_rich_image'=>['scope'=>$scope,'token'=>$token,'mime'=>$image['mime']]]], true);
            if (!$id || is_wp_error($id)) { unlink($path); throw new \RuntimeException('Impossible d’enregistrer l’image.'); }
            return !empty($_POST['media_library']) ? CrmRichMedia::item($id, true, $image) : $image + ['id'=>$id, 'url'=>add_query_arg(['action'=>'triplan_rich_image','image_id'=>$id], admin_url('admin-post.php'))];
        });
    }

    /** Scopes whose images are stored privately (hook rich.private_scopes). */
    public static function privateScopes(): array
    {
        return Hooks::all('rich.private_scopes');
    }

    public static function privateImage(int $id): array
    {
        $post = get_post($id);
        if (!$post || $post->post_type !== 'crm_rich_image' || $post->post_status !== 'private') throw new \RuntimeException('Image indisponible.', 404);
        $meta = (array) get_post_meta($id, '_rich_image', true);
        if (!in_array($meta['scope'] ?? '', self::privateScopes(), true)) throw new \RuntimeException('Image indisponible.', 404);
        self::authorizeScope($meta['scope'], (int) $post->post_parent);
        if (!preg_match('/^[a-f0-9]{48}$/D', $meta['token'] ?? '') || !in_array($meta['mime'] ?? '', self::MIMES, true)) throw new \RuntimeException('Image indisponible.', 404);
        $path = self::storage() . DIRECTORY_SEPARATOR . $meta['token'];
        if (!is_file($path) || is_link($path)) throw new \RuntimeException('Image indisponible.', 404);
        return ['path'=>$path, 'mime'=>$meta['mime']];
    }

    public static function serveImage(): void
    {
        try { $file = self::privateImage(absint($_GET['image_id'] ?? 0)); }
        catch (\Throwable $error) { wp_die('Image indisponible.', '', ['response'=>403]); return; }
        nocache_headers();
        header('Cache-Control: private, no-store'); header('X-Content-Type-Options: nosniff');
        header('Content-Type: ' . $file['mime']); header('Content-Disposition: inline');
        header('Content-Length: ' . filesize($file['path'])); readfile($file['path']); exit;
    }
}
