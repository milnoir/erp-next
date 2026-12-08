<?php
namespace CrmNext\Modules\Media;

use CrmNext\Modules\RichEditor\CrmRichContent;

/** A selected-file import. OAuth tokens exist only for this request. */
final class CrmNextDrive
{
    private const OPTION = 'triplan_crm_next_drive';
    private const SCOPE = 'https://www.googleapis.com/auth/drive.file';

    public static function configuration(): array
    {
        $saved = get_option(self::OPTION, []);
        $saved = is_array($saved) ? $saved : [];
        $values = [];
        foreach (['clientId', 'developerKey', 'appId'] as $key) {
            $values[$key] = is_string($saved[$key] ?? null) ? $saved[$key] : '';
        }
        $missing = array_keys(array_filter($values, static fn($value) => $value === ''));
        return $values + ['configured' => !$missing, 'missing' => $missing, 'canConfigure' => current_user_can('manage_options')];
    }

    public static function configure(array $input): array
    {
        if (!current_user_can('manage_options')) throw new \DomainException('Configuration réservée aux administrateurs.', 403);
        if (array_diff(array_keys($input), ['clientId', 'developerKey', 'appId'])) throw new \InvalidArgumentException('Configuration inconnue.');
        $patterns = ['clientId' => '/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/D', 'developerKey' => '/^AIza[a-zA-Z0-9_-]{35}$/D', 'appId' => '/^[0-9]{6,20}$/D'];
        $values = [];
        foreach ($patterns as $key => $pattern) {
            $value = is_string($input[$key] ?? null) ? trim($input[$key]) : '';
            if (strlen($value) > 250 || !preg_match($pattern, $value)) throw new \InvalidArgumentException('Vérifiez la configuration Google : '.$key.'.');
            $values[$key] = $value;
        }
        if (explode('-', $values['clientId'], 2)[0] !== $values['appId']) throw new \InvalidArgumentException('Le client OAuth et le numéro de projet doivent appartenir au même projet Google.');
        update_option(self::OPTION, $values, false);
        if (get_option(self::OPTION) !== $values) throw new \RuntimeException('Configuration non enregistrée.');
        return self::configuration();
    }

    private static function json($response, string $failure): array
    {
        if (is_wp_error($response) || wp_remote_retrieve_response_code($response) !== 200) throw new \DomainException($failure, 403);
        $data = json_decode(wp_remote_retrieve_body($response), true);
        if (!is_array($data)) throw new \RuntimeException('Réponse Google invalide.');
        return $data;
    }

    public static function download(string $fileId, string $accessToken, string $resourceKey = ''): array
    {
        $config = self::configuration();
        if (!$config['configured']) throw new \DomainException('Configurez la connexion Google Drive avant de choisir une image.', 409);
        if (!preg_match('/^[a-zA-Z0-9_-]{10,200}$/D', $fileId) || ($resourceKey !== '' && !preg_match('/^[a-zA-Z0-9_-]{1,200}$/D', $resourceKey))) throw new \InvalidArgumentException('Fichier Google Drive invalide.');
        if (!preg_match('/^[a-zA-Z0-9._~+\/-]{20,4096}=*$/D', $accessToken)) throw new \DomainException('Reconnectez Google Drive.', 403);
        $headers = ['Authorization' => 'Bearer '.$accessToken];
        $options = ['timeout' => 20, 'redirection' => 0, 'sslverify' => true, 'headers' => $headers, 'limit_response_size' => 32768];
        // Same header-only POST as Google's OAuth2 client; never put a token in a URL.
        $token = self::json(wp_remote_post('https://oauth2.googleapis.com/tokeninfo', $options), 'La connexion Google a expiré. Reconnectez Google Drive.');
        $audience = $token['aud'] ?? $token['audience'] ?? $token['issued_to'] ?? '';
        if (!is_string($audience) || !hash_equals($config['clientId'], $audience) || (isset($token['issued_to']) && $token['issued_to'] !== $config['clientId']) || (int)($token['expires_in'] ?? 0) <= 0 || !in_array(self::SCOPE, explode(' ', (string)($token['scope'] ?? '')), true)) throw new \DomainException('Cette connexion Google ne permet pas cet import. Reconnectez Google Drive.', 403);
        if ($resourceKey !== '') $options['headers']['X-Goog-Drive-Resource-Keys'] = $fileId.'/'.$resourceKey;
        $url = 'https://www.googleapis.com/drive/v3/files/'.rawurlencode($fileId);
        $meta = self::json(wp_remote_get($url.'?supportsAllDrives=true&fields=id,name,mimeType,size,trashed,capabilities(canDownload)', $options), 'Cette image n’est plus accessible dans Google Drive.');
        $size = filter_var($meta['size'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => CrmRichContent::MAX_BYTES]]);
        if (($meta['id'] ?? '') !== $fileId || !empty($meta['trashed']) || ($meta['capabilities']['canDownload'] ?? false) !== true || !$size || !in_array($meta['mimeType'] ?? '', CrmRichContent::MIMES, true)) throw new \InvalidArgumentException('Choisissez une image JPG, PNG, GIF ou WebP téléchargeable de 10 Mo maximum.');
        $name = sanitize_file_name((string)($meta['name'] ?? ''));
        if ($name === '') throw new \InvalidArgumentException('Le fichier doit avoir un nom.');
        if (!function_exists('wp_tempnam')) require_once ABSPATH.'wp-admin/includes/file.php';
        $path = wp_tempnam($name);
        if (!$path) throw new \RuntimeException('Le fichier temporaire ne peut pas être créé.');
        try {
            $response = wp_remote_get($url.'?alt=media&supportsAllDrives=true', array_replace($options, ['timeout' => 60, 'stream' => true, 'filename' => $path, 'limit_response_size' => CrmRichContent::MAX_BYTES + 1]));
            clearstatcache(true, $path);
            if (is_wp_error($response) || wp_remote_retrieve_response_code($response) !== 200 || !is_file($path) || filesize($path) !== $size) throw new \RuntimeException('Le téléchargement est incomplet. Réessayez l’import.');
            return ['path' => $path, 'name' => $name, 'mime' => $meta['mimeType'], 'sourceId' => $fileId];
        } catch (\Throwable $error) {
            if (is_file($path)) unlink($path);
            throw $error;
        }
    }
}
