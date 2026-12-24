<?php

namespace CrmNext\Core\Auth;

use CrmNext\Core\{App, Hooks};
use CrmNext\Core\Access\CrmAccess;

/**
 * The CRM sign-in at /CRM/login: password, Google sign-in for administrators and the two-step verification of the
 * Two-Factor, WP 2FA and Wordfence Login Security plugins. The application gives the Google client id
 * (hook signin.google_client_id), its logger (App::record()) and any second CRM address (hooks
 * signin.alternate_login and signin.alternate_url).
 */
final class CrmLoginFlow
{
    private const SECOND_FACTOR_ACTIONS = [
        'validate_2fa',
        'backup_2fa',
    ];

    private const WORDFENCE_PROVIDER = 'wordfence';
    private const WORDFENCE_CHALLENGE_PREFIX = 'triplan_crm_wf2fa_';
    private const WORDFENCE_CHALLENGE_TTL = 300;
    private const WORDFENCE_MAX_ATTEMPTS = 5;
    private const GOOGLE_ACTION = 'google';
    private const GOOGLE_NONCE_ACTION = 'triplan_crm_google_login';
    private const GOOGLE_SUB_META = '_triplan_crm_google_sub';

    public static function boot(): void
    {
        add_filter('login_url', [self::class, 'filterLoginUrl'], 20, 3);
        add_filter('site_url', [self::class, 'filterSiteUrl'], 20, 4);
        add_action('login_form_validate_2fa', [self::class, 'redirectCoreTwoFactorGetToCrm'], 0);
        add_action('login_form_backup_2fa', [self::class, 'redirectCoreTwoFactorGetToCrm'], 0);
        add_action('wp_loaded', [self::class, 'handleCrmLoginRequest'], 0);
        add_action('template_redirect', [self::class, 'handleCrmLoginRequest'], 0);
    }

    public static function handleCrmLoginRequest(): void
    {
        if (!self::isCrmLoginRequest()) {
            return;
        }

        self::sendNoCacheHeaders();

        if (!self::isPostRequest()) {
            return;
        }

        $action = self::requestAction();
        if ($action === self::GOOGLE_ACTION) {
            self::handleGooglePost();
            return;
        }

        if (in_array($action, self::SECOND_FACTOR_ACTIONS, true)) {
            self::handleTwoFactorPost();
            return;
        }

        self::handlePasswordPost();
    }

    public static function state(): array
    {
        self::sendNoCacheHeaders();

        $state = [
            'mode' => 'password',
            'title' => 'Se connecter',
            'subtitle' => 'Ravi de vous revoir. Entrez vos identifiants pour accéder à votre espace.',
            'alert' => self::alertFromRequest(),
            'login_url' => self::loginUrl(),
            'dashboard_url' => self::dashboardUrl(),
            'redirect_to' => self::redirectTo(),
            'google_client_id' => self::googleClientId(),
            'google_nonce' => wp_create_nonce(self::GOOGLE_NONCE_ACTION),
        ];

        if (!in_array(self::requestAction(), self::SECOND_FACTOR_ACTIONS, true)) {
            return $state;
        }

        $twoFactorState = self::twoFactorStateFromRequest();
        if (!$twoFactorState) {
            $state['alert'] = [
                'type' => 'error',
                'message' => 'La session de vérification a expiré. Merci de vous reconnecter.',
            ];

            return $state;
        }

        return array_merge($state, $twoFactorState);
    }

    public static function filterLoginUrl($loginUrl, $redirect = '', $forceReauth = false): string
    {
        if (!self::isCrmContext($redirect)) {
            return (string) $loginUrl;
        }

        $args = [];
        $action = self::queryArgFromUrl((string) $loginUrl, 'action');
        if (is_string($action) && in_array($action, self::SECOND_FACTOR_ACTIONS, true)) {
            $args['action'] = $action;
        }

        if (is_string($redirect) && $redirect !== '') {
            $args['redirect_to'] = self::safeRedirect($redirect);
        }

        if ($forceReauth) {
            $args['reauth'] = '1';
        }

        return self::loginUrl($args);
    }

    public static function filterSiteUrl($url, $path, $scheme, $blogId): string
    {
        $path = (string) $path;
        if (stripos($path, 'wp-login.php') === false) {
            return (string) $url;
        }

        $action = self::queryArgFromUrl((string) $url, 'action');
        if (!is_string($action) || !in_array($action, self::SECOND_FACTOR_ACTIONS, true)) {
            return (string) $url;
        }

        $redirectTo = self::queryArgFromUrl((string) $url, 'redirect_to');
        if (!self::isCrmContext(is_string($redirectTo) ? $redirectTo : '')) {
            return (string) $url;
        }

        return self::loginUrl(self::whitelistedRequestArgsFromUrl((string) $url));
    }

    public static function redirectCoreTwoFactorGetToCrm(): void
    {
        if (self::isCrmLoginRequest() || self::isPostRequest()) {
            return;
        }

        $args = self::whitelistedRequestArgs($_REQUEST);
        if (empty($args['action']) || !in_array((string) $args['action'], self::SECOND_FACTOR_ACTIONS, true)) {
            $args['action'] = 'validate_2fa';
        }

        wp_safe_redirect(self::loginUrl($args));
        exit;
    }

    private static function handlePasswordPost(): void
    {
        $login = isset($_POST['log']) && is_scalar($_POST['log']) ? trim((string) wp_unslash((string) $_POST['log'])) : '';
        $password = isset($_POST['pwd']) && is_scalar($_POST['pwd']) ? (string) wp_unslash((string) $_POST['pwd']) : '';
        $remember = self::rememberMe();
        $redirectTo = self::redirectTo();

        if ($login === '' || $password === '') {
            wp_safe_redirect(self::loginUrl(['login' => 'failed']));
            exit;
        }

        [$outcome, $user] = self::passwordOutcome($login, $password);
        if ($outcome === 'wordfence') {
            self::redirectToWordfenceStep($user, $remember, $redirectTo);
            return;
        }
        if ($outcome === 'wp2fa') {
            self::redirectToWp2faStep($user, $remember, $redirectTo);
            return;
        }
        if ($outcome === 'two_factor') {
            self::redirectToTwoFactorStep($user, $remember, $redirectTo);
            return;
        }
        if ($outcome !== 'ok') {
            wp_safe_redirect(self::loginUrl(['login' => $outcome]));
            exit;
        }

        wp_set_auth_cookie($user->ID, $remember, is_ssl());
        do_action('wp_login', $user->user_login, $user);

        $redirectTo = apply_filters('login_redirect', self::safeRedirect($redirectTo), self::safeRedirect($redirectTo), $user);
        wp_safe_redirect(self::safeRedirect($redirectTo));
        exit;
    }

    /**
     * Every decision about a password, for the sign-in page and for an application's own form (checkPassword()).
     *
     * @return array{0:string,1:?\WP_User} « ok », « failed », « forbidden », or the plugin that asks for a second step:
     *                                     « wordfence », « wp2fa », « two_factor ». The user is given unless it failed.
     */
    private static function passwordOutcome(string $login, string $password): array
    {
        $user = wp_authenticate($login, $password);
        if (is_wp_error($user)) {
            $passwordUser = self::canInspectPasswordAfterAuthError($user) ? self::userFromValidPassword($login, $password) : null;
            if ($passwordUser instanceof \WP_User && self::userCanAccessCrm($passwordUser)) {
                if (self::isWordfenceTwoFactorRequired($user) && self::isWordfenceUserUsingTwoFactor($passwordUser)) {
                    return ['wordfence', $passwordUser];
                }

                if (self::isWp2faUserUsingTwoFactor($passwordUser)) {
                    return ['wp2fa', $passwordUser];
                }

                if (class_exists('\Two_Factor_Core') && \Two_Factor_Core::is_user_using_two_factor($passwordUser)) {
                    return ['two_factor', $passwordUser];
                }
            }

            self::logAuthFailure($login, $user, $passwordUser instanceof \WP_User);
            do_action('wp_login_failed', $login, $user);
            return ['failed', null];
        }

        if (!$user instanceof \WP_User) {
            return ['failed', null];
        }

        if (!self::userCanAccessCrm($user)) {
            return ['forbidden', $user];
        }

        if (self::isWp2faUserUsingTwoFactor($user)) {
            return ['wp2fa', $user];
        }

        if (class_exists('\Two_Factor_Core') && \Two_Factor_Core::is_user_using_two_factor($user)) {
            return ['two_factor', $user];
        }

        return ['ok', $user];
    }

    /**
     * The password step of an application's own sign-in form: the page's decisions, without a page, a redirect or a
     * cookie. Only Wordfence's second step can be finished this way (checkCode()); an account that uses another plugin
     * is refused rather than let in without its second step.
     *
     * @return array{outcome:string,user:?\WP_User,challenge:string} outcome: « ok », « failed », « forbidden »,
     *                                                               « second_factor » (with a challenge) or « 2fa_unavailable ».
     */
    public static function checkPassword(string $login, string $password): array
    {
        [$outcome, $user] = $login === '' || $password === '' ? ['failed', null] : self::passwordOutcome($login, $password);
        $challenge = $outcome === 'wordfence' ? self::createWordfenceChallenge($user, false, self::dashboardUrl()) : '';
        if ($challenge !== '') {
            $outcome = 'second_factor';
        } elseif (in_array($outcome, ['wordfence', 'wp2fa', 'two_factor'], true)) {
            $outcome = '2fa_unavailable';
        }

        return ['outcome' => $outcome, 'user' => $outcome === 'ok' ? $user : null, 'challenge' => $challenge];
    }

    /**
     * The second step of an application's own sign-in form.
     *
     * @return array{outcome:string,user:?\WP_User} outcome: « ok », « 2fa_failed », « 2fa_expired » or « 2fa_unavailable ».
     */
    public static function checkCode(string $challenge, string $code): array
    {
        $token = preg_match('/^[a-f0-9]{64}$/', $challenge) ? $challenge : '';
        [$outcome, $user] = self::wordfenceCodeOutcome($token, preg_replace('/\s+/', '', $code) ?: '');

        return ['outcome' => $outcome, 'user' => $outcome === 'ok' ? $user : null];
    }

    /**
     * Google is the second factor for this narrowly scoped administrator path.
     * No transient or cookie is ever accepted as proof of the bypass: every
     * login request must contain a fresh Google credential verified server-side.
     */
    private static function handleGooglePost(): void
    {
        $nonce = isset($_POST['crm_google_nonce']) && is_scalar($_POST['crm_google_nonce'])
            ? sanitize_text_field((string) wp_unslash($_POST['crm_google_nonce']))
            : '';
        $credential = isset($_POST['credential']) && is_scalar($_POST['credential'])
            ? trim((string) wp_unslash($_POST['credential']))
            : '';

        if ($nonce === '' || !wp_verify_nonce($nonce, self::GOOGLE_NONCE_ACTION)) {
            self::redirectGoogleFailure('google_failed');
            return;
        }

        $clientId = self::googleClientId();
        if ($clientId === '' || $credential === '' || strlen($credential) > 8192) {
            self::redirectGoogleFailure($clientId === '' ? 'google_unavailable' : 'google_failed');
            return;
        }

        $claims = GoogleIdentityVerifier::verify($credential, $clientId);
        if (is_wp_error($claims)) {
            $code = method_exists($claims, 'get_error_code') ? (string) $claims->get_error_code() : '';
            self::logGoogleEvent('crm_google_verification_failed', 0, $code);
            self::redirectGoogleFailure($code === 'google_unavailable' ? 'google_unavailable' : 'google_failed');
            return;
        }

        $user = self::administratorFromGoogleClaims($claims);
        if (is_wp_error($user)) {
            $code = method_exists($user, 'get_error_code') ? (string) $user->get_error_code() : '';
            self::logGoogleEvent('crm_google_login_rejected', 0, $code);
            self::redirectGoogleFailure($code === 'google_identity_mismatch' ? 'google_mismatch' : 'google_forbidden');
            return;
        }

        $redirectTo = self::redirectTo();
        $sessionInformationCallback = static function ($session, $userId) use ($user) {
            if ((int) $user->ID === (int) $userId) {
                $session['triplan-google-login'] = time();
                $session['triplan-second-factor'] = 'google_identity';
            }

            return $session;
        };

        add_filter('attach_session_information', $sessionInformationCallback, 10, 2);
        wp_set_current_user($user->ID);
        wp_set_auth_cookie($user->ID, self::rememberMe(), is_ssl());
        remove_filter('attach_session_information', $sessionInformationCallback, 10);
        do_action('wp_login', $user->user_login, $user);
        self::logGoogleEvent('crm_google_login_success', (int) $user->ID);

        $redirectTo = apply_filters('login_redirect', self::safeRedirect($redirectTo), self::safeRedirect($redirectTo), $user);
        wp_safe_redirect(self::safeRedirect((string) $redirectTo));
        exit;
    }

    /**
     * @return \WP_User|\WP_Error
     */
    private static function administratorFromGoogleClaims(array $claims)
    {
        $email = sanitize_email((string) ($claims['email'] ?? ''));
        $googleId = sanitize_text_field((string) ($claims['sub'] ?? ''));
        if ($email === '' || $googleId === '') {
            return new \WP_Error('google_identity_incomplete', 'Google identity is incomplete.');
        }

        $user = get_user_by('email', $email);
        if (!$user instanceof \WP_User || !in_array('administrator', (array) $user->roles, true)) {
            return new \WP_Error('google_admin_required', 'An existing administrator account is required.');
        }

        $linkedGoogleId = (string) get_user_meta($user->ID, self::GOOGLE_SUB_META, true);
        if ($linkedGoogleId !== '' && !hash_equals($linkedGoogleId, $googleId)) {
            return new \WP_Error('google_identity_mismatch', 'The administrator is linked to another Google identity.');
        }

        if ($linkedGoogleId === '') {
            update_user_meta($user->ID, self::GOOGLE_SUB_META, $googleId);
        }

        return $user;
    }

    private static function googleClientId(): string
    {
        $clientId = Hooks::get('signin.google_client_id');
        return sanitize_text_field((string) ($clientId ? $clientId() : ''));
    }

    private static function redirectGoogleFailure(string $notice): void
    {
        wp_safe_redirect(self::loginUrl(['login' => $notice]));
        exit;
    }

    private static function logGoogleEvent(string $event, int $userId = 0, string $reason = ''): void
    {
        App::record('crm_auth', array_filter([
            'event' => $event,
            'user_id' => $userId,
            'reason' => $reason,
        ], static fn($value): bool => $value !== '' && $value !== 0));
    }

    private static function redirectToTwoFactorStep(\WP_User $user, bool $remember, string $redirectTo): void
    {
        $loginNonce = \Two_Factor_Core::create_login_nonce($user->ID);
        if (!$loginNonce || empty($loginNonce['key'])) {
            wp_safe_redirect(self::loginUrl(['login' => '2fa_unavailable']));
            exit;
        }

        $provider = \Two_Factor_Core::get_provider_for_user($user);
        $args = [
            'action' => 'validate_2fa',
            'wp-auth-id' => $user->ID,
            'wp-auth-nonce' => (string) $loginNonce['key'],
            'redirect_to' => self::safeRedirect($redirectTo),
        ];

        if ($remember) {
            $args['rememberme'] = '1';
        }

        if (is_object($provider) && method_exists($provider, 'get_key')) {
            $args['provider'] = (string) $provider->get_key();
        }

        wp_safe_redirect(self::loginUrl($args));
        exit;
    }

    private static function redirectToWp2faStep(\WP_User $user, bool $remember, string $redirectTo): void
    {
        $loginNonce = \WP2FA\Authenticator\Login::create_login_nonce($user->ID);
        if (!$loginNonce || empty($loginNonce['key'])) {
            wp_safe_redirect(self::loginUrl(['login' => '2fa_unavailable']));
            exit;
        }

        $provider = self::wp2faProviderForUser($user);
        $args = [
            'action' => 'validate_2fa',
            'wp-auth-id' => $user->ID,
            'wp-auth-nonce' => (string) $loginNonce['key'],
            'redirect_to' => self::safeRedirect($redirectTo),
        ];

        if ($provider !== '') {
            $args['provider'] = $provider;
        }

        if ($remember) {
            $args['rememberme'] = '1';
        }

        wp_safe_redirect(self::loginUrl($args));
        exit;
    }

    private static function handleTwoFactorPost(): void
    {
        self::copyGenericCodeToKnownProviderFields();

        if (self::shouldHandleWordfenceRequest()) {
            self::handleWordfenceTwoFactorPost();
            return;
        }

        if (self::shouldHandleWp2faRequest()) {
            self::handleWp2faTwoFactorPost();
            return;
        }

        if (!class_exists('\Two_Factor_Core')) {
            do_action('login_form_validate_2fa');
            wp_safe_redirect(self::loginUrl(['login' => '2fa_failed']));
            exit;
        }

        $userId = isset($_REQUEST['wp-auth-id']) ? absint($_REQUEST['wp-auth-id']) : 0;
        $nonce = isset($_REQUEST['wp-auth-nonce']) && is_scalar($_REQUEST['wp-auth-nonce'])
            ? sanitize_text_field(wp_unslash((string) $_REQUEST['wp-auth-nonce']))
            : '';
        $providerKey = isset($_REQUEST['provider']) && is_scalar($_REQUEST['provider'])
            ? self::sanitizeProviderKey((string) wp_unslash($_REQUEST['provider']))
            : '';
        $redirectTo = self::redirectTo();
        $user = $userId > 0 ? get_user_by('id', $userId) : false;

        if (!$user instanceof \WP_User || !$nonce || true !== \Two_Factor_Core::verify_login_nonce($user->ID, $nonce)) {
            wp_safe_redirect(self::loginUrl(['login' => '2fa_expired']));
            exit;
        }

        if (!self::userCanAccessCrm($user)) {
            wp_safe_redirect(self::loginUrl(['login' => 'forbidden']));
            exit;
        }

        $provider = \Two_Factor_Core::get_provider_for_user($user, $providerKey);
        if (!is_object($provider)) {
            wp_safe_redirect(self::loginUrl(['login' => '2fa_unavailable']));
            exit;
        }

        $result = \Two_Factor_Core::process_provider($provider, $user, true);
        if (true === $result) {
            self::completeTwoFactorLogin($user, $provider, self::rememberMe(), $redirectTo);
            return;
        }

        if (is_wp_error($result)) {
            do_action('wp_login_failed', $user->user_login, $result);
        }

        $loginNonce = \Two_Factor_Core::create_login_nonce($user->ID);
        if (!$loginNonce || empty($loginNonce['key'])) {
            wp_safe_redirect(self::loginUrl(['login' => '2fa_unavailable']));
            exit;
        }

        $args = [
            'action' => 'validate_2fa',
            'wp-auth-id' => $user->ID,
            'wp-auth-nonce' => (string) $loginNonce['key'],
            'provider' => method_exists($provider, 'get_key') ? (string) $provider->get_key() : $providerKey,
            'redirect_to' => self::safeRedirect($redirectTo),
            'login' => is_wp_error($result) ? '2fa_failed' : '2fa_sent',
        ];

        if (self::rememberMe()) {
            $args['rememberme'] = '1';
        }

        wp_safe_redirect(self::loginUrl($args));
        exit;
    }

    private static function completeTwoFactorLogin(\WP_User $user, object $provider, bool $remember, string $redirectTo): void
    {
        \Two_Factor_Core::delete_login_nonce($user->ID);
        delete_user_meta($user->ID, \Two_Factor_Core::USER_RATE_LIMIT_KEY);
        delete_user_meta($user->ID, \Two_Factor_Core::USER_FAILED_LOGIN_ATTEMPTS_KEY);

        $sessionInformationCallback = static function ($session, $userId) use ($provider, $user) {
            if ((int) $user->ID === (int) $userId) {
                $session['two-factor-login'] = time();
                $session['two-factor-provider'] = method_exists($provider, 'get_key') ? (string) $provider->get_key() : get_class($provider);
            }

            return $session;
        };

        add_filter('attach_session_information', $sessionInformationCallback, 10, 2);
        remove_filter('send_auth_cookies', '__return_false', PHP_INT_MAX);

        wp_set_auth_cookie($user->ID, $remember);
        do_action('two_factor_user_authenticated', $user, $provider);

        remove_filter('attach_session_information', $sessionInformationCallback, 10);

        $redirectTo = apply_filters('login_redirect', self::safeRedirect($redirectTo), self::safeRedirect($redirectTo), $user);
        wp_safe_redirect(self::safeRedirect($redirectTo));
        exit;
    }

    private static function handleWp2faTwoFactorPost(): void
    {
        $userId = isset($_REQUEST['wp-auth-id']) ? absint($_REQUEST['wp-auth-id']) : 0;
        $nonce = isset($_REQUEST['wp-auth-nonce']) && is_scalar($_REQUEST['wp-auth-nonce'])
            ? sanitize_text_field(wp_unslash((string) $_REQUEST['wp-auth-nonce']))
            : '';
        $redirectTo = self::redirectTo();
        $user = $userId > 0 ? get_user_by('id', $userId) : false;

        if (!$user instanceof \WP_User || !$nonce || true !== \WP2FA\Authenticator\Login::verify_login_nonce($user->ID, $nonce)) {
            wp_safe_redirect(self::loginUrl(['login' => '2fa_expired']));
            exit;
        }

        if (!self::userCanAccessCrm($user)) {
            wp_safe_redirect(self::loginUrl(['login' => 'forbidden']));
            exit;
        }

        self::copyGenericCodeToKnownProviderFields();

        $provider = self::wp2faProviderFromRequest($user);
        $authenticated = false;
        $resend = false;

        if ($provider === self::wp2faTotpProvider()) {
            $authenticated = class_exists('\WP2FA\Methods\TOTP') && \WP2FA\Methods\TOTP::validate_totp_authentication($user);
        } elseif ($provider === self::wp2faEmailProvider()) {
            if (isset($_REQUEST[\WP2FA\Authenticator\Login::INPUT_NAME_RESEND_CODE])) {
                \WP2FA\Authenticator\Login::pre_process_email_authentication($user);
                $resend = true;
            } else {
                $authenticated = \WP2FA\Authenticator\Login::validate_email_authentication($user);
            }
        } elseif ($provider === self::wp2faBackupProvider()) {
            $authenticated = class_exists('\WP2FA\Methods\Backup_Codes') && \WP2FA\Methods\Backup_Codes::validate_backup_codes($user);
        } else {
            do_action(defined('WP_2FA_PREFIX') ? WP_2FA_PREFIX . 'validate_login_form' : 'wp_2fa_validate_login_form', $user, $provider);
            $authenticated = (bool) apply_filters(defined('WP_2FA_PREFIX') ? WP_2FA_PREFIX . 'authenticated_login_form' : 'wp_2fa_authenticated_login_form', true, $user, $provider);
        }

        if ($authenticated) {
            \WP2FA\Authenticator\Login::delete_login_nonce($user->ID);
            wp_set_auth_cookie($user->ID, self::rememberMe());
            do_action(defined('WP_2FA_PREFIX') ? WP_2FA_PREFIX . 'user_authenticated' : 'wp_2fa_user_authenticated', $user);

            $redirectTo = apply_filters('login_redirect', self::safeRedirect($redirectTo), self::safeRedirect($redirectTo), $user);
            wp_safe_redirect(self::safeRedirect($redirectTo));
            exit;
        }

        $loginNonce = \WP2FA\Authenticator\Login::create_login_nonce($user->ID);
        if (!$loginNonce || empty($loginNonce['key'])) {
            wp_safe_redirect(self::loginUrl(['login' => '2fa_unavailable']));
            exit;
        }

        $args = [
            'action' => 'validate_2fa',
            'wp-auth-id' => $user->ID,
            'wp-auth-nonce' => (string) $loginNonce['key'],
            'provider' => $provider,
            'redirect_to' => self::safeRedirect($redirectTo),
            'login' => $resend ? '2fa_sent' : '2fa_failed',
        ];

        if (self::rememberMe()) {
            $args['rememberme'] = '1';
        }

        wp_safe_redirect(self::loginUrl($args));
        exit;
    }

    private static function handleWordfenceTwoFactorPost(): void
    {
        $token = self::wordfenceChallengeTokenFromRequest();
        [$outcome, $user, $challenge] = self::wordfenceCodeOutcome($token, self::twoFactorCodeFromRequest());

        if ($outcome === '2fa_failed') {
            wp_safe_redirect(self::loginUrl([
                'action' => 'validate_2fa',
                'provider' => self::WORDFENCE_PROVIDER,
                'crm_2fa_challenge' => $token,
                'login' => '2fa_failed',
            ]));
            exit;
        }

        if ($outcome !== 'ok') {
            wp_safe_redirect(self::loginUrl(['login' => $outcome]));
            exit;
        }

        if (!empty($_POST['wfls-remember-device'])) {
            $_POST['wfls-remember-device'] = '1';
        }

        wp_set_auth_cookie($user->ID, !empty($challenge['remember']), is_ssl());
        do_action('wp_login', $user->user_login, $user);

        $redirectTo = self::safeRedirect((string) $challenge['redirect_to']);
        $redirectTo = apply_filters('login_redirect', $redirectTo, $redirectTo, $user);
        wp_safe_redirect(self::safeRedirect((string) $redirectTo));
        exit;
    }

    /**
     * Checks a Wordfence code against its challenge: five tries, five minutes, one use.
     *
     * @return array{0:string,1:?\WP_User,2:array} « ok », « 2fa_failed » (another try is left), « 2fa_expired » or « 2fa_unavailable ».
     */
    private static function wordfenceCodeOutcome(string $token, string $code): array
    {
        $challenge = self::wordfenceChallenge($token);
        if (!$challenge) {
            return ['2fa_expired', null, []];
        }

        $user = get_user_by('id', (int) $challenge['user_id']);
        if (!$user instanceof \WP_User || !self::userCanAccessCrm($user) || !self::isWordfenceUserUsingTwoFactor($user)) {
            self::deleteWordfenceChallenge($token);
            return ['2fa_expired', null, []];
        }

        $attemptsRemaining = max(0, (int) $challenge['attempts_remaining'] - 1);
        $challenge['attempts_remaining'] = $attemptsRemaining;
        if (!self::saveWordfenceChallenge($token, $challenge)) {
            self::deleteWordfenceChallenge($token);
            return ['2fa_unavailable', null, []];
        }

        if ($code !== '') {
            try {
                if (true === \WordfenceLS\Controller_TOTP::shared()->validate_2fa($user, $code, true)) {
                    self::deleteWordfenceChallenge($token);
                    return ['ok', $user, $challenge];
                }
            } catch (\Throwable $error) {
                self::logWordfenceChallengeError($user, $error);
                self::deleteWordfenceChallenge($token);
                return ['2fa_unavailable', null, []];
            }
        }

        if ($attemptsRemaining <= 0) {
            self::deleteWordfenceChallenge($token);
            return ['2fa_expired', null, []];
        }

        return ['2fa_failed', $user, $challenge];
    }

    private static function twoFactorStateFromRequest(): ?array
    {
        if (self::shouldHandleWordfenceRequest()) {
            return self::wordfenceStateFromRequest();
        }

        if (self::isWp2faRequest()) {
            $state = self::wp2faStateFromRequest();
            if ($state !== null) {
                return $state;
            }
        }

        if (!class_exists('\Two_Factor_Core')) {
            return self::genericTwoFactorStateFromRequest();
        }

        $userId = isset($_REQUEST['wp-auth-id']) ? absint($_REQUEST['wp-auth-id']) : 0;
        $nonce = isset($_REQUEST['wp-auth-nonce']) && is_scalar($_REQUEST['wp-auth-nonce'])
            ? sanitize_text_field(wp_unslash((string) $_REQUEST['wp-auth-nonce']))
            : '';
        $providerKey = isset($_REQUEST['provider']) && is_scalar($_REQUEST['provider'])
            ? self::sanitizeProviderKey((string) wp_unslash($_REQUEST['provider']))
            : '';

        if ($userId <= 0 || $nonce === '') {
            return null;
        }

        $user = get_user_by('id', $userId);
        if (!$user instanceof \WP_User || true !== \Two_Factor_Core::verify_login_nonce($user->ID, $nonce)) {
            return null;
        }

        $provider = \Two_Factor_Core::get_provider_for_user($user, $providerKey);
        if (!is_object($provider)) {
            return null;
        }

        $providerKey = method_exists($provider, 'get_key') ? (string) $provider->get_key() : get_class($provider);
        $providerLabel = method_exists($provider, 'get_label') ? (string) $provider->get_label() : '2FA';
        $GLOBALS['triplan_crm_wp_assets_page'] = true;

        do_action('login_enqueue_scripts');

        ob_start();
        $provider->authentication_page($user);
        $providerHtml = trim((string) ob_get_clean());

        return [
            'mode' => '2fa',
            'title' => 'Vérification en deux étapes',
            'subtitle' => sprintf('Confirmez votre identité avec %s pour accéder au CRM.', $providerLabel),
            'provider_label' => $providerLabel,
            'provider_html' => $providerHtml,
            'provider_links' => self::providerSwitchLinks($user, $providerKey, $nonce),
            'hidden' => [
                'action' => 'validate_2fa',
                'crm_login_action' => 'validate_2fa',
                'provider' => $providerKey,
                'wp-auth-id' => (string) $user->ID,
                'wp-auth-nonce' => $nonce,
                'redirect_to' => self::safeRedirect(self::redirectTo()),
                'rememberme' => self::rememberMe() ? '1' : '',
            ],
            'alert' => self::alertFromRequest(),
        ];
    }

    private static function wordfenceStateFromRequest(): ?array
    {
        $token = self::wordfenceChallengeTokenFromRequest();
        $challenge = self::wordfenceChallenge($token);
        if (!$challenge) {
            return null;
        }

        $user = get_user_by('id', (int) $challenge['user_id']);
        if (!$user instanceof \WP_User || !self::userCanAccessCrm($user) || !self::isWordfenceUserUsingTwoFactor($user)) {
            self::deleteWordfenceChallenge($token);
            return null;
        }

        return [
            'mode' => '2fa',
            'title' => 'Vérification en deux étapes',
            'subtitle' => 'Entrez le code de votre application d’authentification ou un code de secours.',
            'provider_label' => 'Wordfence Authenticator',
            'provider_html' => '',
            'provider_links' => [],
            'show_trust_device' => self::wordfenceRememberDeviceEnabled(),
            'hidden' => [
                'action' => 'validate_2fa',
                'crm_login_action' => 'validate_2fa',
                'provider' => self::WORDFENCE_PROVIDER,
                'crm_2fa_challenge' => $token,
            ],
            'alert' => self::alertFromRequest(),
        ];
    }

    private static function wp2faStateFromRequest(): ?array
    {
        $userId = isset($_REQUEST['wp-auth-id']) ? absint($_REQUEST['wp-auth-id']) : 0;
        $nonce = isset($_REQUEST['wp-auth-nonce']) && is_scalar($_REQUEST['wp-auth-nonce'])
            ? sanitize_text_field(wp_unslash((string) $_REQUEST['wp-auth-nonce']))
            : '';

        if ($userId <= 0 || $nonce === '') {
            return null;
        }

        $user = get_user_by('id', $userId);
        if (!$user instanceof \WP_User || true !== \WP2FA\Authenticator\Login::verify_login_nonce($user->ID, $nonce)) {
            return null;
        }

        $provider = self::wp2faProviderFromRequest($user);
        $GLOBALS['triplan_crm_wp_assets_page'] = true;

        ob_start();
        \WP2FA\Authenticator\Login::login_html($user, $nonce, self::safeRedirect(self::redirectTo()), '', $provider);
        $providerHtml = self::extractWp2faFormInner((string) ob_get_clean());

        return [
            'mode' => '2fa',
            'title' => 'Vérification en deux étapes',
            'subtitle' => 'Entrez votre code de sécurité pour accéder au CRM.',
            'provider_label' => self::wp2faProviderLabel($provider),
            'provider_html' => $providerHtml,
            'provider_links' => [],
            'hidden' => [
                'action' => 'validate_2fa',
                'crm_login_action' => 'validate_2fa',
                'provider' => $provider,
                'wp-auth-id' => (string) $user->ID,
                'wp-auth-nonce' => $nonce,
                'redirect_to' => self::safeRedirect(self::redirectTo()),
                'rememberme' => self::rememberMe() ? '1' : '',
            ],
            'alert' => self::alertFromRequest(),
        ];
    }

    private static function genericTwoFactorStateFromRequest(): ?array
    {
        $args = self::whitelistedRequestArgs($_REQUEST);
        if (empty($args['wp-auth-id']) && empty($args['wp-auth-nonce'])) {
            return null;
        }

        $hidden = array_merge($args, [
            'action' => 'validate_2fa',
            'crm_login_action' => 'validate_2fa',
            'redirect_to' => self::safeRedirect(self::redirectTo()),
        ]);

        return [
            'mode' => '2fa',
            'title' => 'Vérification en deux étapes',
            'subtitle' => 'Entrez le code de sécurité généré ou reçu pour continuer.',
            'provider_label' => '2FA',
            'provider_html' => '',
            'provider_links' => [],
            'hidden' => $hidden,
            'alert' => self::alertFromRequest(),
        ];
    }

    private static function providerSwitchLinks(\WP_User $user, string $activeProviderKey, string $nonce): array
    {
        $availableProviders = \Two_Factor_Core::get_available_providers_for_user($user);
        if (!is_array($availableProviders)) {
            return [];
        }

        $links = [];
        foreach ($availableProviders as $providerKey => $provider) {
            if ((string) $providerKey === $activeProviderKey || !is_object($provider)) {
                continue;
            }

            $label = method_exists($provider, 'get_alternative_provider_label')
                ? (string) $provider->get_alternative_provider_label()
                : sprintf('Utiliser %s', method_exists($provider, 'get_label') ? (string) $provider->get_label() : (string) $providerKey);

            $args = [
                'action' => 'validate_2fa',
                'wp-auth-id' => $user->ID,
                'wp-auth-nonce' => $nonce,
                'provider' => (string) $providerKey,
                'redirect_to' => self::safeRedirect(self::redirectTo()),
            ];

            if (self::rememberMe()) {
                $args['rememberme'] = '1';
            }

            $links[] = [
                'url' => self::loginUrl($args),
                'label' => $label,
            ];
        }

        return $links;
    }

    private static function redirectToWordfenceStep(\WP_User $user, bool $remember, string $redirectTo): void
    {
        $token = self::createWordfenceChallenge($user, $remember, $redirectTo);
        if ($token === '') {
            wp_safe_redirect(self::loginUrl(['login' => '2fa_unavailable']));
            exit;
        }

        wp_safe_redirect(self::loginUrl([
            'action' => 'validate_2fa',
            'provider' => self::WORDFENCE_PROVIDER,
            'crm_2fa_challenge' => $token,
        ]));
        exit;
    }

    /** The token of a new Wordfence challenge, or an empty string when it could not be kept. */
    private static function createWordfenceChallenge(\WP_User $user, bool $remember, string $redirectTo): string
    {
        try {
            $token = bin2hex(random_bytes(32));
        } catch (\Throwable $error) {
            self::logWordfenceChallengeError($user, $error);
            return '';
        }

        return self::saveWordfenceChallenge($token, [
            'user_id' => (int) $user->ID,
            'redirect_to' => self::safeRedirect($redirectTo),
            'remember' => $remember,
            'attempts_remaining' => self::WORDFENCE_MAX_ATTEMPTS,
            'expires_at' => time() + self::WORDFENCE_CHALLENGE_TTL,
        ]) ? $token : '';
    }

    private static function isWordfenceAvailable(): bool
    {
        return class_exists('\WordfenceLS\Controller_Users')
            && class_exists('\WordfenceLS\Controller_TOTP');
    }

    private static function isWordfenceUserUsingTwoFactor(\WP_User $user): bool
    {
        if (!self::isWordfenceAvailable()) {
            return false;
        }

        try {
            return (bool) \WordfenceLS\Controller_Users::shared()->has_2fa_active($user);
        } catch (\Throwable $error) {
            return false;
        }
    }

    private static function isWordfenceTwoFactorRequired(\WP_Error $error): bool
    {
        $codes = $error->get_error_codes();

        return in_array('wfls_twofactor_required', $codes, true)
            && empty(array_diff($codes, ['wfls_twofactor_required']));
    }

    private static function shouldHandleWordfenceRequest(): bool
    {
        if (!self::isWordfenceAvailable()) {
            return false;
        }

        $provider = isset($_REQUEST['provider']) && is_scalar($_REQUEST['provider'])
            ? sanitize_key((string) wp_unslash($_REQUEST['provider']))
            : '';

        return $provider === self::WORDFENCE_PROVIDER
            || self::wordfenceChallengeTokenFromRequest() !== '';
    }

    private static function wordfenceRememberDeviceEnabled(): bool
    {
        if (!class_exists('\WordfenceLS\Controller_Settings')) {
            return false;
        }

        try {
            return (bool) \WordfenceLS\Controller_Settings::shared()->get_bool(
                \WordfenceLS\Controller_Settings::OPTION_REMEMBER_DEVICE_ENABLED
            );
        } catch (\Throwable $error) {
            return false;
        }
    }

    private static function wordfenceChallengeTokenFromRequest(): string
    {
        if (empty($_REQUEST['crm_2fa_challenge']) || !is_scalar($_REQUEST['crm_2fa_challenge'])) {
            return '';
        }

        $token = strtolower(trim((string) wp_unslash($_REQUEST['crm_2fa_challenge'])));

        return preg_match('/^[a-f0-9]{64}$/', $token) ? $token : '';
    }

    private static function wordfenceChallengeKey(string $token): string
    {
        return self::WORDFENCE_CHALLENGE_PREFIX . hash('sha256', $token);
    }

    private static function wordfenceChallenge(string $token): ?array
    {
        if ($token === '') {
            return null;
        }

        $challenge = get_transient(self::wordfenceChallengeKey($token));
        if (!is_array($challenge)
            || empty($challenge['user_id'])
            || empty($challenge['redirect_to'])
            || empty($challenge['expires_at'])
            || (int) $challenge['expires_at'] <= time()
            || empty($challenge['attempts_remaining'])) {
            self::deleteWordfenceChallenge($token);
            return null;
        }

        return $challenge;
    }

    private static function saveWordfenceChallenge(string $token, array $challenge): bool
    {
        if ($token === '' || empty($challenge['expires_at'])) {
            return false;
        }

        $ttl = max(1, (int) $challenge['expires_at'] - time());

        return (bool) set_transient(self::wordfenceChallengeKey($token), $challenge, $ttl);
    }

    private static function deleteWordfenceChallenge(string $token): void
    {
        if ($token !== '') {
            delete_transient(self::wordfenceChallengeKey($token));
        }
    }

    private static function twoFactorCodeFromRequest(): string
    {
        foreach (['crm_2fa_code', 'wfls-token'] as $field) {
            if (!empty($_REQUEST[$field]) && is_scalar($_REQUEST[$field])) {
                return preg_replace('/\s+/', '', trim((string) wp_unslash($_REQUEST[$field]))) ?: '';
            }
        }

        return '';
    }

    private static function logWordfenceChallengeError(\WP_User $user, \Throwable $error): void
    {
        App::record('crm_auth', [
            'event' => 'crm_wordfence_2fa_error',
            'user_id' => (int) $user->ID,
            'error_class' => get_class($error),
        ]);
    }

    private static function isWp2faRequest(): bool
    {
        return class_exists('\WP2FA\Authenticator\Login')
            && class_exists('\WP2FA\Admin\Helpers\User_Helper');
    }

    private static function shouldHandleWp2faRequest(): bool
    {
        if (!self::isWp2faRequest()) {
            return false;
        }

        if (self::requestAction() === 'backup_2fa') {
            return true;
        }

        $provider = isset($_REQUEST['provider']) && is_scalar($_REQUEST['provider'])
            ? self::sanitizeProviderKey((string) wp_unslash($_REQUEST['provider']))
            : '';

        if (in_array($provider, [self::wp2faTotpProvider(), self::wp2faEmailProvider(), self::wp2faBackupProvider()], true)) {
            return true;
        }

        return !class_exists('\Two_Factor_Core');
    }

    private static function isWp2faUserUsingTwoFactor(\WP_User $user): bool
    {
        if (!self::isWp2faRequest()) {
            return false;
        }

        try {
            return (bool) \WP2FA\Admin\Helpers\User_Helper::is_user_using_two_factor($user->ID);
        } catch (\Throwable $error) {
            return false;
        }
    }

    private static function wp2faProviderForUser(\WP_User $user): string
    {
        if (!self::isWp2faRequest()) {
            return '';
        }

        try {
            $provider = \WP2FA\Admin\Helpers\User_Helper::get_enabled_method_for_user($user);
        } catch (\Throwable $error) {
            return '';
        }

        return is_scalar($provider) ? self::sanitizeProviderKey((string) $provider) : '';
    }

    private static function wp2faProviderFromRequest(\WP_User $user): string
    {
        $action = self::requestAction();
        if ($action === 'backup_2fa') {
            return self::wp2faBackupProvider();
        }

        $provider = isset($_REQUEST['provider']) && is_scalar($_REQUEST['provider'])
            ? self::sanitizeProviderKey((string) wp_unslash($_REQUEST['provider']))
            : '';

        return $provider !== '' ? $provider : self::wp2faProviderForUser($user);
    }

    private static function wp2faTotpProvider(): string
    {
        return class_exists('\WP2FA\Methods\TOTP') ? (string) \WP2FA\Methods\TOTP::METHOD_NAME : 'totp';
    }

    private static function wp2faEmailProvider(): string
    {
        return class_exists('\WP2FA\Methods\Email') ? (string) \WP2FA\Methods\Email::METHOD_NAME : 'email';
    }

    private static function wp2faBackupProvider(): string
    {
        return class_exists('\WP2FA\Methods\Backup_Codes') ? (string) \WP2FA\Methods\Backup_Codes::METHOD_NAME : 'backup_codes';
    }

    private static function wp2faProviderLabel(string $provider): string
    {
        $labels = [
            self::wp2faTotpProvider() => 'Application d’authentification',
            self::wp2faEmailProvider() => 'Code par email',
            self::wp2faBackupProvider() => 'Code de secours',
        ];

        return $labels[$provider] ?? '2FA';
    }

    private static function extractWp2faFormInner(string $html): string
    {
        $formInner = $html;
        if (preg_match('/<form\b[^>]*id=["\']loginform["\'][^>]*>(.*?)<\/form>/is', $html, $matches)) {
            $formInner = (string) $matches[1];
        } elseif (preg_match('/<form\b[^>]*name=["\']validate_2fa_form["\'][^>]*>(.*?)<\/form>/is', $html, $matches)) {
            $formInner = (string) $matches[1];
        }

        $formInner = preg_replace('/<input\b[^>]*type=["\']hidden["\'][^>]*>/i', '', $formInner) ?: $formInner;

        if (preg_match('/<div\b[^>]*class=["\'][^"\']*backup-methods-wrap[^"\']*["\'][^>]*>.*?<\/div>/is', $html, $matches)) {
            $formInner .= "\n" . (string) $matches[0];
        }

        return trim($formInner);
    }

    private static function userFromValidPassword(string $login, string $password): ?\WP_User
    {
        $user = get_user_by('login', $login);
        if (!$user && strpos($login, '@') !== false) {
            $user = get_user_by('email', $login);
        }

        if (!$user instanceof \WP_User || !wp_check_password($password, $user->user_pass, $user->ID)) {
            return null;
        }

        return $user;
    }

    private static function canInspectPasswordAfterAuthError(\WP_Error $error): bool
    {
        $blockedCodes = [
            'account_locked',
            'invalid_application_credentials',
        ];

        return empty(array_intersect($blockedCodes, $error->get_error_codes()));
    }

    private static function logAuthFailure(string $login, \WP_Error $error, bool $passwordMatched): void
    {
        App::record('crm_auth', [
            'event' => 'crm_login_auth_error',
            'login' => $login !== '' ? wp_hash($login) : '',
            'login_length' => strlen($login),
            'error_codes' => $error->get_error_codes(),
            'password_matched' => $passwordMatched,
            'wp2fa_loaded' => class_exists('\WP2FA\Authenticator\Login'),
            'two_factor_loaded' => class_exists('\Two_Factor_Core'),
        ]);
    }

    private static function copyGenericCodeToKnownProviderFields(): void
    {
        $code = '';
        foreach (['crm_2fa_code', 'authcode', 'two-factor-email-code', 'two-factor-backup-code', 'wp-2fa-code', 'wp-2fa-backup-code'] as $field) {
            if (!empty($_REQUEST[$field]) && is_scalar($_REQUEST[$field])) {
                $code = (string) wp_unslash($_REQUEST[$field]);
                break;
            }
        }

        if ($code === '') {
            return;
        }

        foreach (['authcode', 'two-factor-email-code', 'two-factor-backup-code', 'wp-2fa-code', 'wp-2fa-backup-code', 'wp_2fa_code', 'wp_2fa_backup_code'] as $field) {
            if (empty($_REQUEST[$field])) {
                $_REQUEST[$field] = $code;
            }
            if (empty($_POST[$field])) {
                $_POST[$field] = $code;
            }
        }
    }

    private static function alertFromRequest(): ?array
    {
        $login = isset($_GET['login']) && is_scalar($_GET['login']) ? sanitize_key((string) wp_unslash($_GET['login'])) : '';

        $messages = [
            'failed' => 'Identifiants incorrects. Merci de réessayer.',
            'forbidden' => 'Ce compte n’a pas accès au CRM ' . App::name() . '.',
            '2fa_failed' => 'Code de vérification incorrect. Merci de réessayer.',
            '2fa_expired' => 'La session de vérification a expiré. Merci de vous reconnecter.',
            '2fa_unavailable' => 'La vérification en deux étapes est momentanément indisponible.',
            '2fa_sent' => 'Un nouveau code de vérification a été envoyé.',
            'google_failed' => 'La connexion Google n’a pas pu être vérifiée. Merci de réessayer.',
            'google_forbidden' => 'Ce compte Google ne correspond pas à un administrateur CRM existant.',
            'google_mismatch' => 'Ce compte administrateur est déjà lié à une autre identité Google.',
            'google_unavailable' => 'La connexion Google est momentanément indisponible.',
        ];

        if (!isset($messages[$login])) {
            return null;
        }

        return [
            'type' => $login === '2fa_sent' ? 'success' : 'error',
            'message' => $messages[$login],
        ];
    }

    private static function requestAction(): string
    {
        foreach (['crm_login_action', 'action'] as $key) {
            if (!empty($_REQUEST[$key]) && is_scalar($_REQUEST[$key])) {
                return sanitize_key((string) wp_unslash($_REQUEST[$key]));
            }
        }

        return 'login';
    }

    private static function rememberMe(): bool
    {
        if (empty($_REQUEST['rememberme'])) {
            return false;
        }

        $remember = is_scalar($_REQUEST['rememberme']) ? (string) wp_unslash($_REQUEST['rememberme']) : '';

        return $remember !== '' && $remember !== '0' && strtolower($remember) !== 'false';
    }

    private static function redirectTo(): string
    {
        $redirectTo = isset($_REQUEST['redirect_to']) && is_scalar($_REQUEST['redirect_to'])
            ? (string) wp_unslash($_REQUEST['redirect_to'])
            : self::dashboardUrl();

        return self::safeRedirect($redirectTo);
    }

    private static function safeRedirect(string $redirectTo): string
    {
        return wp_validate_redirect($redirectTo, self::dashboardUrl());
    }

    private static function dashboardUrl(): string
    {
        return home_url('/CRM/dashboard');
    }

    private static function loginUrl(array $args = []): string
    {
        $url = home_url('/CRM/login');
        $args = array_filter($args, static fn($value): bool => $value !== null && $value !== '');
        if (isset($args['redirect_to'])) {
            $args['redirect_to'] = rawurlencode((string) $args['redirect_to']);
        }

        return $args ? add_query_arg($args, $url) : $url;
    }

    public static function userCanAccessCrm(\WP_User $user): bool
    {
        return CrmAccess::admitted($user);
    }

    private static function isCrmLoginRequest(): bool
    {
        $page = function_exists('get_query_var') ? (string) get_query_var('triplan_crm_page') : '';
        if ($page === 'login') {
            return true;
        }

        $path = self::requestPath();

        return (bool) preg_match('#/CRM/login/?$#i', $path)
            || self::alternate('signin.alternate_login', $path);
    }

    private static function isCrmContext(string $redirectTo = ''): bool
    {
        if (self::isCrmLoginRequest()) {
            return true;
        }

        if ($redirectTo !== '' && self::isCrmUrl($redirectTo)) {
            return true;
        }

        return self::isCrmUrl(self::currentUrl());
    }

    private static function isCrmUrl(string $url): bool
    {
        $path = (string) wp_parse_url($url, PHP_URL_PATH);

        return (bool) preg_match('#/CRM(?:/|$)#i', $path)
            || self::alternate('signin.alternate_url', strtolower((string) wp_parse_url($url, PHP_URL_HOST)), $path);
    }

    /** A second CRM address of the application (hooks signin.alternate_login: callable(path), signin.alternate_url: callable(host, path)). */
    private static function alternate(string $hook, string ...$arguments): bool
    {
        $rule = Hooks::get($hook);
        return $rule ? (bool) $rule(...$arguments) : false;
    }

    private static function requestPath(): string
    {
        $uri = isset($_SERVER['REQUEST_URI']) && is_scalar($_SERVER['REQUEST_URI']) ? (string) wp_unslash($_SERVER['REQUEST_URI']) : '';
        $path = wp_parse_url($uri, PHP_URL_PATH);

        return is_string($path) ? $path : '';
    }

    private static function currentUrl(): string
    {
        $scheme = is_ssl() ? 'https://' : 'http://';
        $host = isset($_SERVER['HTTP_HOST']) && is_scalar($_SERVER['HTTP_HOST']) ? (string) wp_unslash($_SERVER['HTTP_HOST']) : '';
        $uri = isset($_SERVER['REQUEST_URI']) && is_scalar($_SERVER['REQUEST_URI']) ? (string) wp_unslash($_SERVER['REQUEST_URI']) : '';

        return $scheme . $host . $uri;
    }

    private static function isPostRequest(): bool
    {
        return isset($_SERVER['REQUEST_METHOD']) && strtoupper((string) $_SERVER['REQUEST_METHOD']) === 'POST';
    }

    private static function sendNoCacheHeaders(): void
    {
        if (!defined('DONOTCACHEPAGE')) {
            define('DONOTCACHEPAGE', true);
        }

        if (function_exists('nocache_headers') && !headers_sent()) {
            nocache_headers();
        }
    }

    private static function sanitizeProviderKey(string $providerKey): string
    {
        return preg_replace('/[^A-Za-z0-9_\\\\-]/', '', $providerKey) ?: '';
    }

    private static function queryArgFromUrl(string $url, string $key)
    {
        $query = (string) wp_parse_url($url, PHP_URL_QUERY);
        if ($query === '') {
            return null;
        }

        parse_str($query, $args);

        return $args[$key] ?? null;
    }

    private static function whitelistedRequestArgsFromUrl(string $url): array
    {
        $query = (string) wp_parse_url($url, PHP_URL_QUERY);
        if ($query === '') {
            return [];
        }

        parse_str($query, $args);

        return self::whitelistedRequestArgs($args);
    }

    private static function whitelistedRequestArgs(array $source): array
    {
        $allowed = [
            'action',
            'provider',
            'wp-auth-id',
            'wp-auth-nonce',
            'redirect_to',
            'rememberme',
            'interim-login',
            'customize-login',
        ];
        $args = [];

        foreach ($allowed as $key) {
            if (!isset($source[$key]) || !is_scalar($source[$key])) {
                continue;
            }

            $value = (string) wp_unslash($source[$key]);
            if ($key === 'wp-auth-id') {
                $value = (string) absint($value);
            } elseif ($key === 'redirect_to') {
                $value = self::safeRedirect($value);
            } elseif ($key === 'provider') {
                $value = self::sanitizeProviderKey($value);
            } else {
                $value = sanitize_text_field($value);
            }

            if ($value !== '') {
                $args[$key] = $value;
            }
        }

        return $args;
    }
}
