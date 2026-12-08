<?php

namespace CrmNext\Core\Auth;

final class GoogleIdentityVerifier
{
    /**
     * Verify a Google Identity Services credential against the expected OAuth
     * Web client. Authentication decisions must only use the returned claims.
     *
     * @return array<string, mixed>|\WP_Error
     */
    public static function verify(string $credential, string $clientId)
    {
        $credential = trim($credential);
        $clientId = trim($clientId);

        if ($credential === '' || $clientId === '') {
            return new \WP_Error('google_unavailable', 'La connexion Google est momentanément indisponible.');
        }

        $response = wp_remote_get(
            add_query_arg(
                ['id_token' => $credential],
                'https://oauth2.googleapis.com/tokeninfo'
            ),
            [
                'timeout' => 12,
                'redirection' => 0,
            ]
        );

        if (is_wp_error($response)) {
            return new \WP_Error(
                'google_unavailable',
                'Google est temporairement indisponible. Veuillez réessayer.'
            );
        }

        if ((int) wp_remote_retrieve_response_code($response) !== 200) {
            return new \WP_Error('google_invalid_token', 'La connexion Google a expiré. Veuillez réessayer.');
        }

        $claims = json_decode((string) wp_remote_retrieve_body($response), true);
        if (!is_array($claims)) {
            return new \WP_Error('google_invalid_response', 'La réponse Google est invalide.');
        }

        $issuer = (string) ($claims['iss'] ?? '');
        $audience = (string) ($claims['aud'] ?? '');
        $expiresAt = (int) ($claims['exp'] ?? 0);
        $emailVerified = filter_var($claims['email_verified'] ?? false, FILTER_VALIDATE_BOOLEAN);

        if (
            !in_array($issuer, ['accounts.google.com', 'https://accounts.google.com'], true)
            || !hash_equals($clientId, $audience)
            || $expiresAt <= time()
            || !$emailVerified
        ) {
            return new \WP_Error('google_invalid_claims', 'Impossible de valider ce compte Google.');
        }

        return $claims;
    }
}
