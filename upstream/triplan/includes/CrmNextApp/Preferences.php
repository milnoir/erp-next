<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Hooks;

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
            'destination'=>['identity','photos','offer','classification','logistics','content','program','lists','faq','providers','field','editions','whatsapp','form'],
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
    }

    public static function transportPriceGrid($value)
    {
        return is_array($value)?\TriplanCRM\Services\TransportPriceGrid::layout($value):null;
    }
}
