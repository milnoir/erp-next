<?php
namespace CrmNext\Modules\Users;

use CrmNext\Core\{App, Hooks};
use CrmNext\Core\Access\{CrmAccess, CrmRoles};

/** Staff password changes share WordPress credentials, reset keys and security hooks. */
final class CrmPassword
{
    private const INVALID = 'Ce lien est invalide, déjà utilisé ou expiré. Demandez un nouveau lien.';

    public static function boot(): void
    {
        add_filter('retrieve_password_notification_email', [self::class, 'resetEmail'], 30, 4);
        add_action('login_init', [self::class, 'legacyResetLink']);
    }

    /** The password page on the sign-in card (CrmNext::signInPages(), hook renderer.sign_in_pages). */
    public static function page(): array
    {
        $auth = self::pageState();
        return [
            'title' => ['change'=>'Changer mon mot de passe', 'reset'=>'Choisir un mot de passe', 'request'=>'Mot de passe oublié', 'invalid'=>'Lien expiré', 'success'=>'Mot de passe modifié'][$auth['mode']],
            'auth' => $auth,
            'form' => __DIR__ . '/Views/password-form.php',
        ];
    }

    public static function url(array $query = []): string
    {
        $url = home_url('/CRM/password');
        return $query ? add_query_arg($query, $url) : $url;
    }

    public static function staff($user): bool
    {
        return $user instanceof \WP_User && (bool) array_intersect((array)$user->roles, array_keys(CrmRoles::manageable()));
    }

    /**
     * A staff reset email links to the CRM password page. The application writes it (hook users.reset_email:
     * callable(user, link): the email array); otherwise WordPress's email is kept (its link reaches the page too).
     */
    public static function resetEmail(array $email, string $key, string $login, \WP_User $user): array
    {
        if (!self::staff($user)) return $email;
        $link = self::url(['reset'=>'1', 'key'=>$key, 'login'=>$login]);
        $write = Hooks::get('users.reset_email');
        return $write ? $write($user, $link) : $email;
    }

    /** Older WordPress reset/invitation links can still reach the staff page. */
    public static function legacyResetLink(): void
    {
        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET' || !in_array(self::scalar($_GET, 'action'), ['rp','resetpass'], true)) return;
        $login = self::scalar($_GET, 'login'); $key = self::scalar($_GET, 'key');
        if ($key === '' || !self::staff(get_user_by('login', $login))) return;
        self::privateHeaders();
        wp_safe_redirect(self::url(['reset'=>'1', 'key'=>$key, 'login'=>$login])); exit;
    }

    public static function validatePassword(string $password, string $confirmation): void
    {
        if (strlen($password) < 12 || strlen($password) > 4096 || trim($password) !== $password || str_contains($password, "\0")) throw new \InvalidArgumentException('Utilisez au moins 12 caractères, sans espace au début ni à la fin.');
        if (!hash_equals($password, $confirmation)) throw new \InvalidArgumentException('Les mots de passe ne correspondent pas.');
    }

    public static function change(string $current, string $password, string $confirmation): int
    {
        $id = (int)get_current_user_id();
        if (!is_user_logged_in() || !CrmAccess::admitted()) throw new \DomainException('Connectez-vous à votre compte pour modifier votre mot de passe.');
        self::validatePassword($password, $confirmation);
        return CrmUsers::locked(static function () use ($id,$current,$password) {
            clean_user_cache($id); $user = get_userdata($id);
            if (!$user || !CrmAccess::admitted($user)) throw new \DomainException('Accès refusé.');
            $rate = 'tp_password_fail_' . $id;
            if ((int)get_transient($rate) >= 5) throw new \RuntimeException('Trop de tentatives. Réessayez dans 15 minutes ou utilisez le lien de réinitialisation.');
            if ($current === '' || strlen($current)>4096 || !wp_check_password($current, $user->user_pass, $id)) {
                set_transient($rate, (int)get_transient($rate)+1, 900);
                throw new \InvalidArgumentException('Le mot de passe actuel est incorrect.');
            }
            $result = wp_update_user(['ID'=>$id, 'user_pass'=>$password, 'user_activation_key'=>'']);
            if (is_wp_error($result)) throw new \RuntimeException('Le mot de passe n’a pas pu être modifié. Réessayez.');
            delete_transient($rate);
            \WP_Session_Tokens::get_instance($id)->destroy_all();
            return $id;
        });
    }

    public static function resetUser(string $login, string $key): \WP_User
    {
        if ($login === '' || strlen($login)>60 || !preg_match('/^[a-zA-Z0-9]{1,64}$/D', $key)) throw new \InvalidArgumentException(self::INVALID);
        $user = check_password_reset_key($key, $login);
        if (is_wp_error($user) || !self::staff($user) || !CrmAccess::admitted($user)) throw new \InvalidArgumentException(self::INVALID);
        return $user;
    }

    public static function reset(string $login, string $key, string $password, string $confirmation): int
    {
        self::validatePassword($password, $confirmation);
        return CrmUsers::locked(static function () use ($login,$key,$password) {
            $known = get_user_by('login',$login);
            if ($known) clean_user_cache((int)$known->ID);
            $user = self::resetUser($login,$key);
            $errors = new \WP_Error();
            do_action('validate_password_reset',$errors,$user);
            if ($errors->has_errors()) throw new \InvalidArgumentException($errors->get_error_message());
            reset_password($user,$password);
            clean_user_cache((int)$user->ID); $saved=get_userdata((int)$user->ID);
            if (!$saved || !wp_check_password($password,$saved->user_pass,(int)$user->ID)) throw new \RuntimeException('Le mot de passe n’a pas pu être modifié. Réessayez.');
            \WP_Session_Tokens::get_instance((int)$user->ID)->destroy_all();
            delete_transient('tp_password_fail_' . $user->ID);
            return (int)$user->ID;
        });
    }

    /** Unknown, disabled and throttled accounts receive the same acknowledgement. */
    public static function requestReset(string $login): void
    {
        $ipKey = 'tp_password_ip_' . hash_hmac('sha256', (string)($_SERVER['REMOTE_ADDR'] ?? ''), wp_salt('nonce'));
        $attempts=(int)get_transient($ipKey);
        if ($attempts>=10) return;
        set_transient($ipKey,$attempts+1,900);
        $login=trim($login); if ($login==='' || strlen($login)>254) return;
        $user=get_user_by(str_contains($login,'@')?'email':'login',$login);
        if (!self::staff($user) || !CrmAccess::admitted($user)) return;
        CrmUsers::locked(static function () use ($user) {
            $rate='triplan_user_reset_' . $user->ID;
            if (get_transient($rate)) return;
            set_transient($rate,1,60);
            retrieve_password($user->user_login);
        });
    }

    public static function cookieName(): string { return 'tp_team_reset_' . substr(hash('sha256',self::url()),0,12); }
    public static function proof(string $value): array
    {
        $proof = strlen($value)<=1024 ? json_decode((string)base64_decode($value,true),true) : null;
        return is_array($proof) && isset($proof['login'],$proof['key']) && is_string($proof['login']) && is_string($proof['key']) ? $proof : ['login'=>'','key'=>''];
    }
    public static function nonceAction(string $mode, string $proof = ''): string { return 'tp_password_' . $mode . ($mode==='reset' ? '_'.hash('sha256',$proof) : ''); }
    private static function scalar(array $data, string $key): string { return isset($data[$key]) && is_string($data[$key]) ? (string)wp_unslash($data[$key]) : ''; }
    private static function cookie(string $value): void
    {
        setcookie(self::cookieName(),$value,['expires'=>$value===''?time()-3600:time()+1800,'path'=>(string)wp_parse_url(self::url(),PHP_URL_PATH),'secure'=>is_ssl(),'httponly'=>true,'samesite'=>'Lax']);
    }
    private static function privateHeaders(): void
    {
        if (!defined('DONOTCACHEPAGE')) define('DONOTCACHEPAGE',true);
        nocache_headers(); do_action('litespeed_control_set_nocache',App::name().' password');
        if (!headers_sent()) { header('Referrer-Policy: no-referrer'); header('X-Robots-Tag: noindex, nofollow, noarchive'); header('X-Frame-Options: DENY'); }
    }

    /** Runs before any page markup; credentials never reach the DOM or navigation memory. */
    public static function pageState(): array
    {
        self::privateHeaders();
        $method=$_SERVER['REQUEST_METHOD'] ?? 'GET';
        if (in_array($method,['GET','HEAD'],true) && (isset($_GET['key']) || isset($_GET['login']))) {
            $login=self::scalar($_GET,'login'); $key=self::scalar($_GET,'key');
            try { self::resetUser($login,$key); self::cookie(base64_encode(wp_json_encode(['login'=>$login,'key'=>$key]))); $query=['reset'=>'1']; }
            catch (\InvalidArgumentException $e) { self::cookie(''); $query=['invalid'=>'1']; }
            wp_safe_redirect(self::url($query)); exit;
        }
        if (isset($_GET['success'])) return ['mode'=>'success'];
        $mode=isset($_GET['forgot'])?'request':((isset($_GET['reset'])||isset($_GET['invalid']))?'reset':'change');
        $state=['mode'=>$mode,'error'=>'','notice'=>isset($_GET['requested'])?'Si un compte actif de l’équipe correspond, un email de réinitialisation lui sera envoyé. Vérifiez aussi vos courriers indésirables.':''];
        $proofValue=self::scalar($_COOKIE,self::cookieName()); $proof=self::proof($proofValue);
        if ($mode==='reset') {
            try { if(isset($_GET['invalid'])) throw new \InvalidArgumentException(self::INVALID); $user=self::resetUser($proof['login'],$proof['key']); $state['email']=$user->user_email; }
            catch (\InvalidArgumentException $e) { self::cookie(''); return ['mode'=>'invalid','error'=>$e->getMessage()]; }
        } elseif ($mode==='change' && (!is_user_logged_in() || !CrmAccess::admitted())) {
            wp_safe_redirect(home_url('/CRM/login')); exit;
        }
        $action=self::nonceAction($mode,$proofValue);
        if ($method==='POST') {
            try {
                if (!wp_verify_nonce(self::scalar($_POST,'password_nonce'),$action)) throw new \DomainException('La session a expiré. Rechargez la page avant de réessayer.');
                if ($mode==='request') { self::requestReset(self::scalar($_POST,'login')); wp_safe_redirect(self::url(['forgot'=>'1','requested'=>'1'])); exit; }
                $id=$mode==='reset' ? self::reset($proof['login'],$proof['key'],self::scalar($_POST,'password'),self::scalar($_POST,'confirmation')) : self::change(self::scalar($_POST,'current_password'),self::scalar($_POST,'password'),self::scalar($_POST,'confirmation'));
                self::cookie('');
                if ($id===(int)get_current_user_id()) wp_logout();
                wp_safe_redirect(self::url(['success'=>'1'])); exit;
            } catch (\DomainException|\InvalidArgumentException|\RuntimeException $e) { $state['error']=$e->getMessage(); }
        }
        $state['nonce']=wp_create_nonce($action);
        return $state;
    }
}
