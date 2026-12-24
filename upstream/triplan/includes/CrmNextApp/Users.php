<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\{App, Hooks};
use TriplanCRM\Mobile\{MobileApp, PhoneKeys};
use TriplanCRM\Services\EditionTeamRoles;

/** Triplan's parts of the CRM Next users module: edition team colours per role, phone countries and contact phones. */
final class Users
{
    public static function register(): void
    {
        Hooks::provide('users.phone_countries', [\TriplanCRM\Website\Forms\PhoneCountryCatalog::class, 'all']);
        Hooks::provide('users.phone_fallback', [self::class, 'phone']);
        Hooks::provide('users.reset_email', [\TriplanCRM\Services\TeamPasswordEmail::class, 'write']);
        // The phones of the staff app (#1634), in the user's « Sécurité » section.
        if (MobileApp::enabled()) Hooks::provide('users.devices', ['list' => [self::class, 'phones'], 'revoke' => [self::class, 'cutPhone']]);
        // The staff password page, on the sign-in card and from its « Mot de passe oublié ? » link.
        Hooks::add('renderer.sign_in_pages', ['password' => [\CrmNext\Modules\Users\CrmPassword::class, 'page']]);
        Hooks::provide('signin.forgot_url', static fn() => \CrmNext\Modules\Users\CrmPassword::url(['forgot' => '1']));
        // « Affectations »: whether a role is assigned to editions, and its colours (role section `team`).
        Hooks::add('users.role_settings', ['edition_team' => [
            'section' => 'team',
            'fields' => ['enabled', 'color', 'scoutColor'],
            'option' => EditionTeamRoles::OPTION,
            'default' => ['enabled' => false, 'color' => '#7c3aed', 'scoutColor' => '#2563eb'],
            'read' => [EditionTeamRoles::class, 'setting'],
            'validate' => [EditionTeamRoles::class, 'validate'],
            'save' => [EditionTeamRoles::class, 'save'],
        ]]);
    }

    /** @return list<array{id:string,name:string,seen:string}> The phones that can still sign in, last used first. */
    public static function phones(int $id): array
    {
        return array_map(static fn($phone) => ['id' => $phone['id'], 'name' => $phone['name'], 'seen' => wp_date('d/m/Y H:i', $phone['seen'])],
            array_values(array_filter(PhoneKeys::all($id), static fn($phone) => $phone['active'])));
    }

    public static function cutPhone(int $id, string $phone): void
    {
        if (PhoneKeys::revoke($id, $phone)) App::record('crm_auth', ['event' => 'app_phone_cut', 'user_id' => $id, 'by' => get_current_user_id()]);
    }

    /** A staff member without a phone of their own: their linked contact's phone, then the billing phone. */
    public static function phone(int $id): string
    {
        $contact = (int) get_user_meta($id, 'contact_id', true);
        $phone = $contact ? (string) get_post_meta($contact, 'contact_formatted_phone', true) : '';
        if ($phone === '' && $contact) $phone = trim((string) get_post_meta($contact, 'contact_country_code', true) . ' ' . (string) get_post_meta($contact, 'contact_phone', true));
        return $phone !== '' ? $phone : (string) get_user_meta($id, 'billing_phone', true);
    }
}
