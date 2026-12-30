<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Hooks;
use CrmNext\Modules\Tasks\TaskAccess;
use TriplanCRM\Hr\Experience;
use TriplanCRM\Services\PrivateTrips;

/** Triplan's record sections and table keys for the core account preferences (CrmNext\Core\Preferences), moved unchanged (#1048). */
final class Preferences
{
    public static function register(): void
    {
        Hooks::add('preferences.sections', [
            'user'=>['identity','access','security'],
            'role'=>['identity','team','access','menu','actions'],
            'lead'=>['reservation','payments','notes','messages','additional','contact','comments','metadata'],
            'contact'=>['identity','channels','overview','notes','segment','history','comments'],
            // The field blocks (#832–#837) and the destination « Terrain » (#1057) are collapsible like the others.
            'edition'=>['details','private','pricing','team','transport','hebergement','chambres','guide','communication','form','notes','appels','programme','encaissements','activites','depenses','bilan','travelers','placement','rooming','comments'],
            'evaluation'=>['context','scores','answers','comments'],
            'destination'=>['identity','photos','offer','classification','logistics','content','program','lists','faq','videos','providers','field','editions','whatsapp','form'],
            'activity'=>['identity','offer','options','content','program','faq','seo','providers'],
            'provider'=>['identity','applicability','pricing','rooms','convention','contacts','comments'],
            'task'=>['mission','description','specs','relations','capacity','status','history','comments'],
            'task-type'=>['identity','fields','objects','title','automation','preview'],
        ]);
        // The leads prototype kept its pre-« next » table keys.
        Hooks::add('preferences.table_keys', 'prototypeLeadsCols(?:-[a-z0-9_]{1,40})?');
        Hooks::add('preferences.page_size_keys', 'prototypeLeads');
        // Prestataires « Tarifs transport » layout (#871): same contract as the classic transportPriceGrid preference.
        Hooks::add('preferences.table_values', ['nextTransportPriceGrid' => [self::class, 'transportPriceGrid']]);
        // Names of the records in saved tab groups (#1677); the other kinds show their type and number until opened.
        $titles = [self::class, 'tabTitles'];
        Hooks::add('tabs.names', ['' => $titles, 'contact' => $titles, 'edition' => $titles, 'destination' => $titles, 'activity' => $titles, 'provider' => $titles, 'product' => $titles]);
    }

    /** id => the name its tab shows, for the live records the user may open. */
    public static function tabTitles(array $ids): array
    {
        $ids = array_filter(array_map('intval', $ids));
        if (function_exists('_prime_post_caches')) _prime_post_caches($ids, true, true);
        $names = [];
        foreach ($ids as $id) {
            if (!TaskAccess::record($id)) continue;
            $type = get_post_type($id);
            $names[$id] = match ($type) {
                'lead' => Comments::leadName($id),
                'edition' => self::editionTitle($id),
                default => '',
            } ?: html_entity_decode((string) get_the_title($id), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }
        return $names;
    }

    /** As the editions table: the trip's short title, or the place of a private trip. */
    private static function editionTitle(int $id): string
    {
        if (PrivateTrips::is($id)) return (string) (PrivateTrips::details($id)['place'] ?? '');
        $trip = (new \Models\Edition($id))->get_trip_id();
        return $trip ? Experience::shortTitle($trip) : '';
    }

    public static function transportPriceGrid($value)
    {
        return is_array($value)?\TriplanCRM\Services\TransportPriceGrid::layout($value):null;
    }
}
