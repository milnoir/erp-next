<?php
namespace CrmNext\Modules\Users;

use CrmNext\Core\Hooks;

/** WordPress identity writes, shared by staff editing and verified self-service changes. */
final class CrmUserIdentity
{
    public static function phone(int $id): string
    {
        if (metadata_exists('user', $id, 'phone')) return (string) get_user_meta($id, 'phone', true);
        // Without its own phone, the application's (hook users.phone_fallback: callable(id): string).
        $fallback = Hooks::get('users.phone_fallback');
        return $fallback ? (string) $fallback($id) : '';
    }

    public static function validate(int $id, array $input): array
    {
        $user = get_userdata($id);
        if (!$user) throw new \InvalidArgumentException('Utilisateur introuvable.');
        $data = [];
        foreach (['first_name', 'last_name'] as $key) if (array_key_exists($key, $input)) {
            $value = trim(sanitize_text_field($input[$key]));
            if (mb_strlen($value) > 100) throw new \InvalidArgumentException('Les noms doivent contenir au maximum 100 caractères.');
            $data[$key] = $value;
        }
        if (array_key_exists('username', $input)) {
            $value = trim((string) $input['username']);
            if ($value === '' || strlen($value) > 60 || sanitize_user($value, true) !== $value || !validate_username($value)) throw new \InvalidArgumentException('Nom d’utilisateur invalide (60 caractères maximum).');
            $existing = username_exists($value);
            if ($existing && (int) $existing !== $id) throw new \InvalidArgumentException('Ce nom d’utilisateur est déjà utilisé.');
            $data['username'] = $value;
        }
        if (array_key_exists('email', $input)) {
            $value = trim((string) $input['email']);
            if (!is_email($value) || strlen($value) > 100) throw new \InvalidArgumentException('Adresse email invalide.');
            $existing = email_exists($value);
            if ($existing && (int) $existing !== $id) throw new \InvalidArgumentException('Cette adresse email est déjà utilisée.');
            $data['email'] = $value;
        }
        if (array_key_exists('phone', $input)) {
            $value = trim((string) $input['phone']);
            if ($value !== '' && !preg_match('/^\+?[0-9 ().-]{6,30}$/', $value)) throw new \InvalidArgumentException('Numéro de téléphone invalide.');
            $data['phone'] = $value;
        }
        return $data;
    }

    /** Call under CrmUsers::locked; WordPress does not support changing user_login through wp_update_user. */
    public static function save(int $id, array $input): bool
    {
        global $wpdb;
        $data = self::validate($id, $input);
        $user = get_userdata($id);
        $renamed = isset($data['username']) && $data['username'] !== $user->user_login;
        $update = ['ID' => $id];
        foreach (['first_name', 'last_name'] as $key) if (isset($data[$key])) $update[$key] = $data[$key];
        if (isset($data['email'])) $update['user_email'] = $data['email'];
        if (isset($data['first_name']) || isset($data['last_name'])) {
            $update['display_name'] = trim(($data['first_name'] ?? $user->first_name) . ' ' . ($data['last_name'] ?? $user->last_name)) ?: ($data['username'] ?? $user->user_login);
        }
        if ($renamed) {
            clean_user_cache($user); // Removes the old login's cache key before changing it.
            if ($wpdb->update($wpdb->users, ['user_login' => $data['username']], ['ID' => $id], ['%s'], ['%d']) === false) throw new \RuntimeException('Le nom d’utilisateur n’a pas pu être modifié.');
            clean_user_cache($id);
        }
        $result = wp_update_user($update);
        if (is_wp_error($result)) {
            if ($renamed) { $wpdb->update($wpdb->users, ['user_login' => $user->user_login], ['ID' => $id]); clean_user_cache($id); }
            throw new \RuntimeException($result->get_error_message());
        }
        if (isset($data['phone'])) {
            update_user_meta($id, 'phone', $data['phone']);
            if (!metadata_exists('user', $id, 'phone') || get_user_meta($id, 'phone', true) !== $data['phone']) throw new \RuntimeException('Le numéro n’a pas pu être enregistré.');
        }
        // An administrator edit supersedes any old confirmation link for that field.
        foreach (['email', 'phone'] as $field) if (isset($data[$field])) delete_user_meta($id, '_triplan_profile_pending_' . $field);
        if ($renamed) \WP_Session_Tokens::get_instance($id)->destroy_all();
        return $renamed;
    }
}
