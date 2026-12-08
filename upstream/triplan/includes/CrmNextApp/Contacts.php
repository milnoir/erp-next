<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Hooks;
use TriplanCRM\Services\TeamBlacklistRequests;
use TriplanCRM\Support\ContactPhoneNumber;
use TriplanCRM\Support\Contacts\ContactEmailOwnership;
use TriplanCRM\Support\Fields\FieldManager;
use TriplanCRM\Website\Booking\BookingPhoneNumber;
use TriplanCRM\Website\Forms\PhoneCountryCatalog;

/**
 * Triplan's contacts for the CRM Next contacts module (CrmNext\Modules\Contacts, #1117): the post type `contact`,
 * its ACF keys, the field store, the phone catalogue and rules, and the other fields its contact save writes.
 */
final class Contacts
{
    /** Contact fields the contact save may write besides the channels, captured for its rollback. */
    private const SAVED_FIELDS = ['email_not_owner','notes','first_name','last_name','blacklist','blacklist_reason','blacklist_source_type','blacklist_source_lead_id','city','adress','cin','birthday','gender','zip_code','types','type','company','position'];

    public static function register(): void
    {
        Hooks::provide('contacts.post_type', 'contact');
        Hooks::provide('contacts.field_keys', 'triplan_contact');
        Hooks::provide('contacts.field_store', ['get' => [FieldManager::class, 'get'], 'update' => [FieldManager::class, 'update']]);
        Hooks::provide('contacts.phone_countries', [PhoneCountryCatalog::class, 'all']);
        Hooks::provide('contacts.phone_number', [BookingPhoneNumber::class, 'normalize']);
        Hooks::provide('contacts.phone_parts', [ContactPhoneNumber::class, 'fields']);
        Hooks::provide('contacts.status_taxonomy', 'contact_status');
        Hooks::add('contacts.saved_fields', static function (array $request): array {
            $fields = array_map(static fn($key) => 'contact_' . $key, self::SAVED_FIELDS);
            $fields[] = TeamBlacklistRequests::PROVENANCE;
            if (array_key_exists('inside_notes', $request)) $fields[] = 'contact_inside_notes';
            if (array_key_exists('marketing_consent', $request)) array_push($fields, 'contact_marketing_consent', 'contact_marketing_consent_source');
            return $fields;
        });
        // The ownership mark belongs to the reviewed address: a new primary address drops it.
        Hooks::add('contacts.email_changed', static function (int $id): void {
            delete_post_meta($id, ContactEmailOwnership::META_KEY);
            if (metadata_exists('post', $id, ContactEmailOwnership::META_KEY)) throw new \RuntimeException('Le statut de l’adresse e-mail doit être vérifié.');
        });
    }
}
