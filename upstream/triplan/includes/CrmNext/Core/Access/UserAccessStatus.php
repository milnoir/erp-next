<?php

namespace CrmNext\Core\Access;

/** Account access is independent of the user's business roles. */
final class UserAccessStatus
{
    public const META = '_triplan_user_status';
    public const ARCHIVED = '_triplan_user_archived_at';
    public static function archived(int $id): bool { return (bool) get_user_meta($id, self::ARCHIVED, true); }

    public const LAST_LOGIN = '_triplan_last_login';

    public static function boot(): void
    {
        add_filter('authenticate', [self::class, 'authenticate'], PHP_INT_MAX);
        add_filter('determine_current_user', [self::class, 'currentUser'], PHP_INT_MAX);
        add_filter('send_auth_cookies', [self::class, 'sendCookies'], PHP_INT_MAX, 4);
        add_action('set_current_user', [self::class, 'checkCurrentUser'], PHP_INT_MAX);
        add_action('init', [self::class, 'checkCurrentUser'], 0);
        add_action('wp_authenticate_application_password_errors', [self::class, 'applicationPassword'], PHP_INT_MAX, 2);
        add_action('wp_login', [self::class, 'recordLogin'], 10, 2);
        add_action('set_logged_in_cookie', [self::class, 'recordCookieLogin'], 10, 4);
        add_action('two_factor_user_authenticated', [self::class, 'recordSecondFactor']);
        add_action('wp_2fa_user_authenticated', [self::class, 'recordSecondFactor']);
    }

    public static function choices(): array { return ['team' => 'Team', 'freelance' => 'Freelance', 'former' => 'Former', 'banned' => 'Banned']; }

    public static function blocksStatus(string $status): bool { return in_array($status, ['former', 'banned'], true); }

    public static function get(int $id): string
    {
        $status = (string) get_user_meta($id, self::META, true);
        return isset(self::choices()[$status]) ? $status : 'team';
    }

    /** A customer account merged into another one (duplicate client): it can no longer sign in. */
    public const MERGED_INTO = '_triplan_account_merged_into';
    public static function mergedInto(int $id): int { return $id > 0 ? (int) get_user_meta($id, self::MERGED_INTO, true) : 0; }

    public static function blocked(int $id): bool { return $id > 0 && (self::archived($id) || self::mergedInto($id) > 0 || self::blocksStatus(self::get($id))); }

    /** A merged account points the person to the main account's (masked) address. */
    public static function error(int $id = 0): \WP_Error
    {
        $main = self::mergedInto($id);
        $user = $main > 0 ? get_user_by('id', $main) : null;
        $email = is_object($user) ? (string) ($user->user_email ?? '') : '';
        if (strpos($email, '@') !== false) {
            [$local, $domain] = explode('@', $email, 2);
            return new \WP_Error('triplan_account_merged', sprintf('Ce compte a été regroupé avec votre compte principal (%s•••@%s). Connectez-vous avec cette adresse.', mb_substr($local, 0, 2), $domain), ['status' => 403]);
        }
        return new \WP_Error('triplan_account_inactive', 'Ce compte ne peut plus se connecter. Contactez un administrateur.', ['status' => 403]);
    }

    public static function authenticate($user)
    {
        return $user instanceof \WP_User && self::blocked((int) $user->ID) ? self::error((int) $user->ID) : $user;
    }

    public static function currentUser($id) { return self::blocked((int) $id) ? 0 : $id; }

    public static function sendCookies($send, $expire = 0, $expiration = 0, $id = 0): bool
    {
        return (bool) $send && !self::blocked((int) $id);
    }

    public static function checkCurrentUser(): void
    {
        // Also cover existing custom login/activation flows calling wp_set_current_user.
        if (self::blocked((int) get_current_user_id())) wp_set_current_user(0);
    }

    public static function applicationPassword($error, $user): void
    {
        if (self::blocked((int) $user->ID)) $error->add('triplan_account_inactive', self::error((int) $user->ID)->get_error_message());
    }

    public static function recordLogin($login, $user): void
    {
        self::recordSecondFactor($user);
    }

    public static function recordCookieLogin($cookie, $expire, $expiration, $id): void
    {
        self::recordSecondFactor((int) $id);
    }

    public static function recordSecondFactor($user): void
    {
        $id = $user instanceof \WP_User ? (int) $user->ID : (int) $user;
        if ($id && !self::blocked($id)) update_user_meta($id, self::LAST_LOGIN, time());
    }

    public static function set(int $id, string $status): void
    {
        if (!isset(self::choices()[$status])) throw new \InvalidArgumentException('Statut invalide.');
        update_user_meta($id, self::META, $status);
        if (self::get($id) !== $status) throw new \RuntimeException('Le statut n’a pas pu être enregistré.');
        if (self::blocksStatus($status)) \WP_Session_Tokens::get_instance($id)->destroy_all();
    }
}
