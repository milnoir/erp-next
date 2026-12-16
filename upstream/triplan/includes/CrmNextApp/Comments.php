<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Hooks;
use TriplanCRM\Services\{ContactComments, EditionComments, PrestataireComments};
use TriplanCRM\Support\Business\LeadComments;

/**
 * Triplan's comment threads whose « @ » tags notify in the bell (#1411, hook tasks.mention_threads): lead, contact,
 * edition and provider threads, each with its own admission. Room-map threads are not listed: a tag there notifies
 * no one yet.
 */
final class Comments
{
    public static function register(): void
    {
        Hooks::add('tasks.mention_threads', [
            LeadComments::POST_TYPE => ['type' => 'lead', 'label' => 'Lead', 'readable' => [LeadComments::class, 'readableBy'], 'title' => [self::class, 'leadName']],
            ContactComments::POST_TYPE => ['type' => 'contact', 'label' => 'Contact', 'readable' => [ContactComments::class, 'readableBy']],
            EditionComments::POST_TYPE => ['type' => 'edition', 'label' => 'Édition', 'readable' => [EditionComments::class, 'readableBy']],
            PrestataireComments::TYPE => ['type' => 'prestataire', 'label' => 'Prestataire', 'readable' => [PrestataireComments::class, 'readableBy']],
        ]);
    }

    /** The client's name as the lead panel shows it (linked contact first, then the booking snapshot), else the title. */
    public static function leadName(int $id): string
    {
        try { $identity = \Models\Lead::get_identity_payload($id)['display'] ?? []; } catch (\Throwable $error) { $identity = []; }
        $name = trim(($identity['first_name'] ?? '') . ' ' . ($identity['last_name'] ?? ''));
        return $name !== '' ? $name : (string) get_the_title($id);
    }
}
