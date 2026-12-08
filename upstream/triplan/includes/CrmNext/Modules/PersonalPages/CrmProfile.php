<?php
namespace CrmNext\Modules\PersonalPages;

use CrmNext\Core\{App, Hooks};
use CrmNext\Core\Access\CrmAccess;
use CrmNext\Modules\Users\{CrmUserIdentity, CrmUsers};

/** A pending identity never replaces the active address/number until its owner confirms it. */
final class CrmProfile
{
    public const TTL = 1800;
    public static function boot(): void
    {
        add_action('wp_ajax_crm_profile_request', [self::class, 'request']);
        add_action('wp_ajax_crm_profile_cancel', [self::class, 'cancel']);
        add_action('wp_ajax_crm_profile_confirm_phone', [self::class, 'confirmPhoneRequest']);
    }

    public static function pending(int $id, string $channel): array
    {
        $pending = get_user_meta($id, '_triplan_profile_pending_' . $channel, true);
        return is_array($pending) ? $pending : [];
    }

    public static function whatsappReady(): bool
    {
        $verification = Hooks::get('personal.phone_verification');
        return $verification ? $verification::ready() : false;
    }

    /**
     * The application's phone verification (hook personal.phone_verification: a class with static ready(),
     * pending(user, purpose), request(user, purpose, phone, original) and confirm(user, purpose, challenge, code,
     * original)). Phone changes are refused without one.
     */
    private static function phoneVerification(): string
    {
        $verification = Hooks::get('personal.phone_verification');
        if (!$verification) throw new \RuntimeException('La vérification du téléphone est indisponible.');
        return $verification;
    }

    /** The account's pending phone change, without its secrets ([] without phone verification). */
    public static function phonePending(int $id): array
    {
        $verification = Hooks::get('personal.phone_verification');
        return $verification ? $verification::pending($id, 'profile') : [];
    }

    public static function start(int $id, string $channel, string $value): array
    {
        if ($id !== get_current_user_id() || !CrmAccess::admitted()) throw new \DomainException('Accès refusé.');
        if (!in_array($channel, ['email', 'phone'], true)) throw new \InvalidArgumentException('Vérification inconnue.');
        if ($channel === 'phone') {
            $value = preg_replace('/[ ().-]/', '', trim($value));
            if (!preg_match('/^\+[1-9][0-9]{7,14}$/', $value)) throw new \InvalidArgumentException('Indiquez le numéro international avec + et l’indicatif pays.');
        }
        $value = CrmUserIdentity::validate($id, [$channel => $value])[$channel];
        $original = $channel === 'email' ? get_userdata($id)->user_email : CrmUserIdentity::phone($id);
        $verified = get_user_meta($id, '_triplan_profile_verified_phone', true);
        if (strcasecmp($value, $original) === 0 && ($channel === 'email' || (is_array($verified) && ($verified['value'] ?? '') === $value))) throw new \InvalidArgumentException($channel === 'phone' ? 'Ce numéro est déjà enregistré et vérifié.' : 'Cette adresse email est déjà enregistrée.');
        $key = '_triplan_profile_pending_' . $channel;
        if ($channel === 'phone') {
            $verification = self::phoneVerification();
            $pending = $verification::request($id, 'profile', $value, $original);
            return ['message' => $pending['state'] === 'configuration'
                ? 'Demande conservée. La vérification WhatsApp sera disponible après configuration du modèle approuvé.'
                : 'Code transmis à WhatsApp. Saisissez les 6 chiffres sous 10 minutes pour vérifier votre numéro.',
                'state' => $pending['state'], 'pending' => $pending];
        }
        $rateKey = '_triplan_profile_attempts_' . $channel;
        $attempts = array_values(array_filter((array) get_user_meta($id, $rateKey, true), static fn($time) => (int) $time > time() - 3600));
        if (count($attempts) >= 5 || ($attempts && max($attempts) > time() - 60)) throw new \RuntimeException('Patientez avant de demander un autre lien (une minute entre les envois, cinq par heure).');
        $attempts[] = time(); update_user_meta($id, $rateKey, $attempts);
        $token = bin2hex(random_bytes(32));
        $proof = $id . '.' . $channel . '.' . $token;
        $url = add_query_arg('proof', $proof, home_url('/CRM/profile-verify'));
        $pending = ['value' => $value, 'original' => $original, 'state' => 'sent', 'hash' => hash('sha256', $token), 'expires' => time() + self::TTL];
        update_user_meta($id, $key, $pending);
        if (self::pending($id, $channel) !== $pending) throw new \RuntimeException('La demande n’a pas pu être enregistrée.');
        try {
            $sent = wp_mail($value, 'Confirmez votre nouvelle adresse email — ' . App::name(), "Vous avez demandé à modifier l’adresse email de votre profil " . App::name() . ".\n\nConnectez-vous à votre compte, puis confirmez cette demande :\n" . $url . "\n\nCe lien expire dans 30 minutes. Si vous n’avez pas fait cette demande, ignorez cet email.");
            if (!$sent) throw new \RuntimeException('L’email n’a pas pu être envoyé. Votre adresse actuelle reste inchangée.');
        } catch (\Throwable $error) {
            delete_user_meta($id, $key);
            throw $error;
        }
        return ['message' => 'Lien de vérification envoyé à la nouvelle adresse. Validez-le sous 30 minutes.', 'state' => 'sent'];
    }

    public static function confirmPhone(int $id, string $challenge, string $code): array
    {
        if ($id !== get_current_user_id() || !CrmAccess::admitted()) throw new \DomainException('Accès refusé.');
        $verification = self::phoneVerification();
        $phone = $verification::confirm($id, 'profile', $challenge, $code, CrmUserIdentity::phone($id));
        CrmUserIdentity::save($id, ['phone' => $phone]);
        update_user_meta($id, '_triplan_profile_verified_phone', ['value' => $phone, 'at' => time()]);
        return ['message' => 'Votre numéro WhatsApp a été vérifié et mis à jour.', 'state' => 'verified', 'value' => $phone, 'pending' => []];
    }

    /**
     * The email change confirmation on the sign-in card (CrmNext::signInPages(), hook renderer.sign_in_pages): a guest
     * signs in first and comes back; the change applies on the confirming POST.
     */
    public static function verifyPage(): array
    {
        $proof = isset($_REQUEST['proof']) && is_string($_REQUEST['proof']) ? wp_unslash($_REQUEST['proof']) : '';
        if (!is_user_logged_in()) {
            $return = add_query_arg('proof', $proof, home_url('/CRM/profile-verify'));
            wp_safe_redirect(add_query_arg('redirect_to', $return, home_url('/CRM/login'))); exit;
        }
        if (!CrmAccess::admitted()) { wp_safe_redirect(home_url('/?crm_access_denied=1')); exit; }
        $auth = ['proof'=>$proof, 'message'=>'', 'failed'=>false];
        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
            if (!wp_verify_nonce($_POST['_wpnonce'] ?? '', 'crm_profile_confirm')) {
                $auth['message'] = 'Votre session a expiré. Rechargez cette page.'; $auth['failed'] = true;
            } else {
                try { $auth['message'] = CrmUsers::locked(static fn() => self::verify($proof)); }
                catch (\Exception $error) { $auth['message'] = $error->getMessage(); $auth['failed'] = true; }
            }
        }
        return ['title' => 'Vérifier mes coordonnées', 'auth' => $auth, 'form' => __DIR__ . '/Views/profile-verify-form.php'];
    }

    public static function verify(string $proof): string
    {
        if (!preg_match('/^([1-9][0-9]*)\.(email)\.([a-f0-9]{64})$/D', $proof, $parts)) throw new \InvalidArgumentException('Lien invalide ou expiré. Pour le téléphone, demandez un code depuis votre profil.');
        $id = (int) $parts[1]; $channel = $parts[2];
        if ($id !== get_current_user_id() || !CrmAccess::admitted()) throw new \DomainException('Connectez-vous avec le compte qui a demandé cette modification.');
        $pending = self::pending($id, $channel);
        if (($pending['state'] ?? '') !== 'sent' || ($pending['expires'] ?? 0) <= time() || !hash_equals((string) ($pending['hash'] ?? ''), hash('sha256', $parts[3]))) throw new \InvalidArgumentException('Lien invalide, déjà utilisé ou expiré. Demandez un nouveau lien depuis votre profil.');
        $original = get_userdata($id)->user_email;
        if ($original !== $pending['original']) throw new \InvalidArgumentException('Vos coordonnées ont changé depuis cette demande. Demandez un nouveau lien.');
        // Rechecks uniqueness at confirmation time, under the same lock as staff editing.
        CrmUserIdentity::save($id, [$channel => $pending['value']]);
        update_user_meta($id, '_triplan_profile_verified_' . $channel, ['value' => $pending['value'], 'at' => time()]);
        return 'Votre adresse email a été vérifiée et mise à jour.';
    }

    public static function verificationReturn(string $url, int $userId): string
    {
        $expected = home_url('/CRM/profile-verify');
        $parts = wp_parse_url($url); $base = wp_parse_url($expected);
        if (!$parts || isset($parts['user']) || isset($parts['pass']) || ($parts['host'] ?? '') !== ($base['host'] ?? '') || ($parts['path'] ?? '') !== ($base['path'] ?? '')) return '';
        parse_str($parts['query'] ?? '', $query);
        $proof = $query['proof'] ?? '';
        return is_string($proof) && preg_match('/^' . $userId . '\.email\.[a-f0-9]{64}$/D', $proof) ? add_query_arg('proof', $proof, $expected) : '';
    }

    private static function ajax(callable $operation): void
    {
        check_ajax_referer('triplan_nonce', 'nonce');
        if (!CrmAccess::admitted()) { wp_send_json_error(['message' => 'Accès refusé.'], 403); return; }
        try { wp_send_json_success(CrmUsers::locked($operation)); }
        catch (\DomainException $e) { wp_send_json_error(['message' => $e->getMessage()], 403); }
        catch (\InvalidArgumentException $e) { wp_send_json_error(self::errorData($e), 400); }
        catch (\RuntimeException $e) { wp_send_json_error(self::errorData($e), 409); }
    }

    private static function errorData(\Throwable $error): array
    {
        $data = ['message' => $error->getMessage()];
        if (($_POST['channel'] ?? '') === 'phone' || ($_POST['action'] ?? '') === 'crm_profile_confirm_phone') $data['pending'] = self::phonePending(get_current_user_id());
        return $data;
    }

    public static function confirmPhoneRequest(): void
    {
        self::ajax(static fn() => self::confirmPhone(get_current_user_id(), (string) wp_unslash($_POST['challenge'] ?? ''), trim((string) wp_unslash($_POST['code'] ?? ''))));
    }

    public static function request(): void
    {
        self::ajax(static fn() => self::start(get_current_user_id(), sanitize_key($_POST['channel'] ?? ''), (string) wp_unslash($_POST['value'] ?? '')));
    }

    public static function cancel(): void
    {
        self::ajax(static function () {
            $channel = sanitize_key($_POST['channel'] ?? '');
            if (!in_array($channel, ['email', 'phone'], true)) throw new \InvalidArgumentException('Vérification inconnue.');
            delete_user_meta(get_current_user_id(), '_triplan_profile_pending_' . $channel);
            return ['message' => 'Demande annulée.'];
        });
    }
}
