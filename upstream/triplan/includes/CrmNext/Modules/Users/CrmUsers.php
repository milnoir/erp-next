<?php

namespace CrmNext\Modules\Users;

use CrmNext\Core\{App, Hooks};
use CrmNext\Core\I18n\CrmNextLocale;
use CrmNext\Core\Access\{CrmAccess, CrmRoles, UserAccessStatus};
use CrmNext\Modules\Menus\CrmMenus;

/**
 * CRM staff users and roles. The application adds its role settings (hook users.role_settings), phone countries
 * (users.phone_countries) and phone fallback (users.phone_fallback); see docs/crm-next-core.md.
 */
final class CrmUsers
{
    public static function boot(): void
    {
        add_action('wp_ajax_crm_save_user_access', [self::class, 'saveUserRequest']);
        add_action('wp_ajax_crm_delete_role', [self::class, 'deleteRoleRequest']);
        add_action('wp_ajax_crm_archive_user', [self::class, 'archiveRequest']);
        add_action('wp_ajax_crm_user_password', [self::class, 'passwordRequest']);
        add_action('wp_ajax_crm_invite_user', [self::class, 'inviteRequest']);
    }

    public static function canManageRoles(): bool { return CrmRoles::canManage(); }

    /**
     * The application's settings shown and edited on each role (hook users.role_settings: key => {section, fields,
     * option, default, read(role), validate(values), save(role, values)}), in registration order.
     */
    public static function roleSettings(): array
    {
        return array_merge(...Hooks::all('users.role_settings'));
    }

    /** Phone country choices of the identity forms (hook users.phone_countries: callable(): array). */
    public static function phoneCountries(): array
    {
        $countries = Hooks::get('users.phone_countries');
        return $countries ? $countries() : [];
    }

    public static function payload(): array
    {
        $roles = CrmRoles::manageable();
        // No silent 300-user truncation; this page is the existing CRM staff scope.
        $users = get_users(['role__in' => array_keys($roles), 'orderby' => 'display_name', 'order' => 'ASC', 'number' => -1]);
        $rows = [];
        $counts = $activeCounts = array_fill_keys(array_keys($roles), 0);
        foreach ($users as $user) {
            $selected = array_values(array_intersect(array_keys($roles), (array) $user->roles));
            foreach ($selected as $role) $counts[$role]++;
            if (UserAccessStatus::archived((int) $user->ID)) continue;
            foreach ($selected as $role) $activeCounts[$role]++;
            $phone = CrmUserIdentity::phone((int) $user->ID);
            $last = (int) get_user_meta($user->ID, UserAccessStatus::LAST_LOGIN, true);
            $rows[] = [
                'id' => (int) $user->ID,
                'name' => trim($user->first_name . ' ' . $user->last_name) ?: ($user->display_name ?: $user->user_login),
                'first_name' => $user->first_name, 'last_name' => $user->last_name,
                'username' => $user->user_login, 'email' => $user->user_email, 'phone' => $phone,
                'roles' => $selected, 'role' => CrmRoles::primary_role($user),
                'avatar' => get_avatar_url($user->ID, ['size' => 48]),
                'status' => UserAccessStatus::get((int) $user->ID),
                'last_login' => $last ?: null, 'last_login_label' => $last ? wp_date('d/m/Y H:i', $last) : CrmNextLocale::t('Non enregistrée'),
                'can_archive' => self::canArchive((int) $user->ID),
                'is_self' => (int) $user->ID === get_current_user_id(),
                'can_reset_password' => self::canResetPassword($user),
                'can_change_password' => self::canResetPassword($user) && current_user_can('manage_options'),
                'can_edit' => current_user_can('promote_users') && current_user_can('edit_user', $user->ID)
                    && (!in_array('administrator', (array) $user->roles, true) || current_user_can('manage_options')),
            ];
        }
        $roleRows = [];
        $menus = CrmMenus::payload();
        $shown = CrmRoles::shown();
        foreach ($roles as $slug => $label) $roleRows[] = ['id' => $slug, 'name' => $shown[$slug] ?? $label, 'users_count' => $counts[$slug], 'active_users_count' => $activeCounts[$slug], 'system' => isset(CrmRoles::core()[$slug]), 'access' => CrmAccess::role($slug), 'menu_id'=>CrmMenus::assignment($slug)] + array_map(static fn($setting) => $setting['read']($slug), self::roleSettings());
        return ['menu_library'=>$menus, 'menu_conflicts'=>self::canManageRoles() ? CrmMenus::conflicts() : [], 'phone_countries' => self::phoneCountries(), 'permission_tree' => array_values(CrmAccess::menuTree()), 'users' => $rows, 'roles' => $shown, 'role_rows' => $roleRows, 'statuses' => UserAccessStatus::choices(), 'can_manage_roles' => self::canManageRoles()];
    }

    /** Serialize assignment/deletion and last-active-administrator checks. */
    public static function locked(callable $operation)
    {
        return CrmRoles::locked($operation);
    }

    public static function saveUser(int $id, array $roles, string $status, ?array $identity = null): void
    {
        if (!current_user_can('promote_users') || !current_user_can('edit_user', $id)) throw new \DomainException('Accès refusé.', 403);
        $user = get_userdata($id);
        if (!$user || UserAccessStatus::archived($id) || !array_intersect((array) $user->roles, array_keys(CrmRoles::manageable()))) throw new \InvalidArgumentException('Utilisateur introuvable.');
        $roles = array_values(array_unique($roles));
        if (!$roles || array_diff($roles, array_keys(CrmRoles::manageable()))) throw new \InvalidArgumentException('Sélectionnez au moins un rôle disponible.');
        if (!isset(UserAccessStatus::choices()[$status])) throw new \InvalidArgumentException('Statut invalide.');
        if (in_array('administrator', $roles, true) && !current_user_can('manage_options')) throw new \DomainException('Seul un administrateur peut attribuer ce rôle.', 403);
        $wasAdmin = in_array('administrator', (array) $user->roles, true);
        if ($wasAdmin && !current_user_can('manage_options')) throw new \DomainException('Seul un administrateur peut modifier ce compte.', 403);
        if ($id === get_current_user_id() && (UserAccessStatus::blocksStatus($status) || !CrmAccess::rolesAdmitted($roles) || ($wasAdmin && !in_array('administrator', $roles, true)))) throw new \InvalidArgumentException('Vous ne pouvez pas retirer votre propre accès.');
        if ($wasAdmin && (UserAccessStatus::blocksStatus($status) || !in_array('administrator', $roles, true))) {
            $others = array_filter(get_users(['role' => 'administrator', 'fields' => 'ID']), static fn($other) => (int) $other !== $id && !UserAccessStatus::blocked((int) $other));
            if (!$others) throw new \InvalidArgumentException('Conservez au moins un administrateur actif (Team ou Freelance).');
        }
        if ($identity !== null) CrmUserIdentity::save($id, $identity);
        // Keep non-CRM memberships; updating this workspace must not erase them.
        $desired = array_values(array_unique(array_merge(array_diff((array) $user->roles, array_keys(CrmRoles::manageable())), $roles)));
        foreach (array_diff((array) $user->roles, $desired) as $role) $user->remove_role($role);
        foreach (array_diff($desired, (array) $user->roles) as $role) $user->add_role($role);
        UserAccessStatus::set($id, $status);
    }

    public static function canArchive(int $id): bool
    {
        return $id !== get_current_user_id() && CrmAccess::allows('configuration.users')
            && current_user_can('manage_options') && current_user_can('delete_users') && current_user_can('delete_user', $id);
    }

    public static function archiveUser(int $id): void
    {
        if (!self::canArchive($id)) throw new \DomainException('Vous ne pouvez pas archiver ce compte.', 403);
        $user = get_userdata($id);
        if (!$user || !array_intersect((array) $user->roles, array_keys(CrmRoles::manageable()))) throw new \InvalidArgumentException('Utilisateur introuvable.');
        if (in_array('administrator', (array) $user->roles, true)) {
            $others = array_filter(get_users(['role'=>'administrator', 'fields'=>'ID']), static fn($other) => (int) $other !== $id && !UserAccessStatus::blocked((int) $other));
            if (!$others) throw new \InvalidArgumentException('Conservez au moins un administrateur actif.');
        }
        update_user_meta($id, UserAccessStatus::ARCHIVED, time());
        if (!UserAccessStatus::archived($id)) throw new \RuntimeException('Le compte n’a pas pu être archivé.');
        \WP_Session_Tokens::get_instance($id)->destroy_all();
    }

    public static function archiveRequest(): void
    {
        self::request(static function () {
            self::archiveUser(absint($_POST['user_id'] ?? 0));
            return ['message'=>'Compte archivé. Ses sessions sont fermées et son historique est conservé.'];
        }, true);
    }

    /** Runs a write of the classic endpoints under the lock and answers it (also used by the application's own). */
    public static function request(callable $operation, bool $rolesOnly = false): void
    {
        check_ajax_referer('triplan_nonce', 'nonce');
        if ($rolesOnly ? !self::canManageRoles() : !current_user_can('promote_users')) { wp_send_json_error(['message' => 'Accès refusé.'], 403); return; }
        try { $result = self::locked($operation); wp_send_json_success((is_array($result) ? $result : []) + ['message' => 'Modifications enregistrées.']); }
        catch (\DomainException $error) { wp_send_json_error(['message' => $error->getMessage()], 403); }
        catch (\InvalidArgumentException $error) { wp_send_json_error(['message' => $error->getMessage()], 400); }
        catch (\RuntimeException $error) { wp_send_json_error(['message' => $error->getMessage()], 409); }
    }

    public static function saveUserRequest(): void
    {
        self::request(static function () {
            $roles = json_decode((string) wp_unslash($_POST['roles'] ?? '[]'), true);
            if (!is_array($roles) || array_filter($roles, static fn($role) => !is_string($role))) throw new \InvalidArgumentException('Rôles invalides.');
            $id = absint($_POST['user_id'] ?? 0);
            $before = get_userdata($id);
            $oldLogin = $before ? $before->user_login : '';
            $identity = array_intersect_key(wp_unslash($_POST), array_flip(['first_name', 'last_name', 'email', 'username', 'phone']));
            self::saveUser($id, $roles, sanitize_key($_POST['status'] ?? ''), $identity ?: null);
            return ['reauthenticate' => $id === get_current_user_id() && isset($identity['username']) && trim($identity['username']) !== $oldLogin];
        });
    }

    public static function deleteRoleRequest(): void
    {
        self::request(static fn() => CrmRoles::deleteEmpty(sanitize_key($_POST['role_id'] ?? '')), true);
    }

    private static function canResetPassword(\WP_User $user): bool
    {
        return current_user_can('list_users') && current_user_can('edit_user', $user->ID)
            && (!in_array('administrator', (array) $user->roles, true) || current_user_can('manage_options'));
    }

    /** Recipient and permissions always come from the current server-side account. */
    public static function password(int $id, string $operation, string $password = ''): array
    {
        $user = get_userdata($id);
        if (!$user || UserAccessStatus::archived($id) || !array_intersect((array) $user->roles, array_keys(CrmRoles::manageable()))) throw new \InvalidArgumentException('Utilisateur introuvable.');
        if (!self::canResetPassword($user)) throw new \DomainException('Accès refusé.', 403);
        if ($operation === 'reset') {
            $key = 'triplan_user_reset_' . $id;
            if (get_transient($key)) throw new \RuntimeException('Un email vient d’être envoyé. Patientez une minute avant de réessayer.');
            $result = retrieve_password($user->user_login);
            if (is_wp_error($result)) throw new \RuntimeException('Impossible d’envoyer l’email de réinitialisation. Réessayez.');
            set_transient($key, 1, 60);
            return ['message' => 'Email de réinitialisation envoyé à ' . $user->user_email . '.'];
        }
        if ($operation !== 'change') throw new \InvalidArgumentException('Action invalide.');
        if (!current_user_can('manage_options')) throw new \DomainException('Seul un administrateur peut changer le mot de passe.', 403);
        if (strlen($password) < 12 || strlen($password) > 4096 || trim($password) !== $password) throw new \InvalidArgumentException('Utilisez au moins 12 caractères, sans espace au début ni à la fin.');
        $result = wp_update_user(['ID' => $id, 'user_pass' => $password]);
        if (is_wp_error($result)) throw new \RuntimeException('Le mot de passe n’a pas pu être modifié.');
        \WP_Session_Tokens::get_instance($id)->destroy_all();
        return ['message' => 'Mot de passe modifié. Les sessions de cet utilisateur ont été fermées.', 'reauthenticate' => $id === get_current_user_id()];
    }

    public static function passwordRequest(): void
    {
        check_ajax_referer('triplan_nonce', 'nonce');
        if (!current_user_can('list_users')) { wp_send_json_error(['message' => 'Accès refusé.'], 403); return; }
        try {
            $result = self::locked(static fn() => self::password(absint($_POST['user_id'] ?? 0), sanitize_key($_POST['operation'] ?? ''), (string) wp_unslash($_POST['password'] ?? '')));
            wp_send_json_success($result);
        } catch (\DomainException $error) { wp_send_json_error(['message' => $error->getMessage()], 403); }
        catch (\InvalidArgumentException $error) { wp_send_json_error(['message' => $error->getMessage()], 400); }
        catch (\RuntimeException $error) { wp_send_json_error(['message' => $error->getMessage()], 409); }
    }

    /** Invites a staff member by email to set a password (crm_invite_user). */
    public static function inviteRequest(): void
    {
        check_ajax_referer('triplan_nonce', 'nonce');
        if (!current_user_can('create_users')) {
            wp_send_json_error(['message' => 'Acces refuse'], 403);
        }

        $email = sanitize_email((string) ($_POST['email'] ?? ''));
        $role = sanitize_key((string) ($_POST['role'] ?? ''));
        $firstName = sanitize_text_field((string) ($_POST['first_name'] ?? ''));
        $lastName = sanitize_text_field((string) ($_POST['last_name'] ?? ''));

        if (!is_email($email)) {
            wp_send_json_error(['message' => 'Adresse email invalide'], 400);
        }
        if ($role === 'administrator' && !current_user_can('manage_options')) {
            wp_send_json_error(['message' => 'Accès refusé'], 403);
            return;
        }
        // Invite only existing roles explicitly admitted to the CRM.
        if (!get_role($role) || !CrmAccess::role($role)['allowed']) {
            wp_send_json_error(['message' => 'Role invalide'], 400);
        }
        if (email_exists($email) || username_exists($email)) {
            wp_send_json_error(['message' => 'Un utilisateur avec cet email existe deja'], 400);
        }

        CrmRoles::ensure_roles();

        $displayName = trim($firstName . ' ' . $lastName);
        $userId = wp_insert_user([
            'user_login' => $email,
            'user_email' => $email,
            'user_pass' => wp_generate_password(24, true, true),
            'first_name' => $firstName,
            'last_name' => $lastName,
            'display_name' => $displayName !== '' ? $displayName : $email,
            'role' => $role,
        ]);

        if (is_wp_error($userId)) {
            wp_send_json_error(['message' => $userId->get_error_message()], 500);
        }

        // Send a "set your password" link (WordPress reset-key flow).
        $user = get_userdata($userId);
        $sent = false;
        $resetKey = get_password_reset_key($user);
        if (!is_wp_error($resetKey)) {
            $resetUrl = network_site_url(
                'wp-login.php?action=rp&key=' . rawurlencode($resetKey) . '&login=' . rawurlencode($user->user_login),
                'login'
            );

            $subject = 'Votre acces au CRM ' . App::name();
            $body = "Bonjour" . ($firstName !== '' ? ' ' . $firstName : '') . ",\n\n"
                . "Un compte " . CrmRoles::label($role) . " vient de vous etre cree sur le CRM " . App::name() . ".\n"
                . "Definissez votre mot de passe via ce lien :\n" . $resetUrl . "\n\n"
                . "Identifiant : " . $user->user_login . "\n\n"
                . "A bientot,\nL'equipe " . App::name();
            $sent = (bool) wp_mail($email, $subject, $body);
        }

        wp_send_json_success([
            'message' => $sent
                ? 'Utilisateur invite. Un email de definition du mot de passe a ete envoye.'
                : 'Utilisateur cree. L\'envoi de l\'email a echoue, communiquez le lien manuellement.',
            'user' => [
                'id' => $userId,
                'name' => $user->display_name,
                'email' => $email,
                'role' => $role,
                'avatar' => get_avatar_url($userId, ['size' => 48]),
                'is_self' => false,
            ],
        ]);
    }
}
