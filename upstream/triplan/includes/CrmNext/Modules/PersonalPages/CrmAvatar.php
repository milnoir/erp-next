<?php
namespace CrmNext\Modules\PersonalPages;

/**
 * CRM staff profile pictures. Each upload is decoded and re-encoded as a 512 px square
 * outside the media library; only the owner's account can replace or remove it.
 */
final class CrmAvatar
{
    public const META = '_triplan_crm_avatar';
    public const SIZE = 512;
    public const MAX_BYTES = 5242880;
    private const DIRECTORY = 'triplan-crm-avatars';
    private const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    /** Makes get_avatar_url() and get_avatar() return the CRM picture wherever WordPress shows one. */
    public static function boot(): void
    {
        add_filter('pre_get_avatar_data', [self::class, 'avatarData'], 10, 2);
    }

    public static function avatarData($args, $subject)
    {
        $id = self::subjectId($subject);
        $url = $id ? self::url($id) : '';
        if ($url !== '' && is_array($args)) {
            $args['url'] = $url;
            $args['found_avatar'] = true;
        }
        return $args;
    }

    public static function url(int $userId): string
    {
        $stored = self::stored($userId);
        $uploads = wp_upload_dir();
        if (!$stored || !empty($uploads['error']) || empty($uploads['baseurl'])) return '';
        return rtrim((string) $uploads['baseurl'], '/') . '/' . self::DIRECTORY . '/' . rawurlencode($stored['file']) . '?v=' . (int) $stored['version'];
    }

    /** @param array<string,mixed> $file One entry of $_FILES. */
    public static function save(int $userId, array $file): string
    {
        if ($userId <= 0) throw new \DomainException('Compte introuvable.', 404);
        $tmp = (string) ($file['tmp_name'] ?? '');
        if ((int) ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || $tmp === '' || !is_uploaded_file($tmp)) {
            throw new \InvalidArgumentException('Choisissez une image à envoyer.');
        }
        $size = (int) ($file['size'] ?? 0);
        if ($size <= 0 || $size > self::MAX_BYTES) throw new \InvalidArgumentException('L’image doit peser moins de 5 Mo.');
        $info = @getimagesize($tmp);
        if (!is_array($info) || !in_array($info['mime'] ?? '', self::TYPES, true)) {
            throw new \InvalidArgumentException('Format accepté : JPEG, PNG ou WebP.');
        }
        $directory = self::directory();
        $editor = wp_get_image_editor($tmp);
        if (is_wp_error($editor)) throw new \RuntimeException('Image illisible. Essayez un autre fichier.');
        $dimensions = $editor->get_size();
        $side = (int) min($dimensions['width'] ?? 0, $dimensions['height'] ?? 0);
        if ($side < 64) throw new \InvalidArgumentException('L’image doit mesurer au moins 64 px de côté.');
        // The editor already sends a square; crop the centre for any other client.
        $x = (int) floor((($dimensions['width'] ?? $side) - $side) / 2);
        $y = (int) floor((($dimensions['height'] ?? $side) - $side) / 2);
        $target = min(self::SIZE, $side);
        $cropped = $editor->crop($x, $y, $side, $side, $target, $target);
        if (is_wp_error($cropped)) throw new \RuntimeException('Recadrage impossible. Réessayez.');
        $editor->set_quality(86);
        $extension = $editor->supports_mime_type('image/webp') ? 'webp' : 'jpg';
        $name = $userId . '-' . strtolower(wp_generate_password(12, false, false)) . '.' . $extension;
        $saved = $editor->save($directory . '/' . $name, $extension === 'webp' ? 'image/webp' : 'image/jpeg');
        if (is_wp_error($saved) || empty($saved['path'])) throw new \RuntimeException('Enregistrement de la photo impossible.');
        $previous = self::stored($userId);
        update_user_meta($userId, self::META, ['file' => basename((string) $saved['path']), 'version' => time()]);
        if ($previous && $previous['file'] !== basename((string) $saved['path'])) self::unlink($previous['file']);
        return self::url($userId);
    }

    public static function delete(int $userId): void
    {
        $previous = self::stored($userId);
        delete_user_meta($userId, self::META);
        if ($previous) self::unlink($previous['file']);
    }

    /** @return array{file:string,version:int}|null */
    private static function stored(int $userId): ?array
    {
        $value = $userId > 0 ? get_user_meta($userId, self::META, true) : null;
        $file = is_array($value) ? (string) ($value['file'] ?? '') : '';
        // Only names this service generated can be served or deleted.
        if (!preg_match('/^' . $userId . '-[a-z0-9]{12}\.(?:webp|jpg)$/', $file)) return null;
        return ['file' => $file, 'version' => (int) ($value['version'] ?? 0)];
    }

    private static function directory(): string
    {
        $uploads = wp_upload_dir();
        if (!empty($uploads['error']) || empty($uploads['basedir'])) throw new \RuntimeException('Stockage des photos indisponible.');
        $directory = rtrim((string) $uploads['basedir'], '/') . '/' . self::DIRECTORY;
        if (!wp_mkdir_p($directory)) throw new \RuntimeException('Stockage des photos indisponible.');
        if (!file_exists($directory . '/index.php')) @file_put_contents($directory . '/index.php', "<?php\n// Silence is golden.\n");
        return $directory;
    }

    private static function unlink(string $file): void
    {
        $uploads = wp_upload_dir();
        if (empty($uploads['error']) && !empty($uploads['basedir'])) {
            $path = rtrim((string) $uploads['basedir'], '/') . '/' . self::DIRECTORY . '/' . basename($file);
            if (is_file($path)) wp_delete_file($path);
        }
    }

    private static function subjectId($subject): int
    {
        if (is_numeric($subject)) return (int) $subject;
        if ($subject instanceof \WP_User) return (int) $subject->ID;
        if ($subject instanceof \WP_Post) return (int) $subject->post_author;
        if ($subject instanceof \WP_Comment) return (int) $subject->user_id;
        if (is_string($subject) && is_email($subject)) {
            $user = get_user_by('email', $subject);
            return $user ? (int) $user->ID : 0;
        }
        return 0;
    }
}
