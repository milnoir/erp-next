<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Hooks;
use CrmNext\Modules\Menus\CrmMenus;
use TriplanCRM\Marketing\Inbox\InboxAssignments;
use TriplanCRM\Marketing\Inbox\InboxArrivals;
use TriplanCRM\Marketing\Inbox\InboxDelayAlerts;
use TriplanCRM\Marketing\Inbox\InboxNotes;
use TriplanCRM\Marketing\Inbox\InboxSurvey;
use TriplanCRM\Marketing\LowEvaluationAlert;
use TriplanCRM\Support\Admin\CrmMenu;

/**
 * Marketing section (#959): its rights in the role action catalogue, its page titles and its group in menus
 * that do not show it yet. The pages and their permissions (marketing.<page>) come from CrmMenu. The bell opens an inbox
 * conversation assigned to someone (#981).
 */
final class Marketing
{
    private const TITLES = ['campaigns'=>'Campagnes', 'audiences'=>'Audiences', 'whatsapp-templates'=>'Modèles WhatsApp',
        'marketing-emails'=>'Emails marketing', 'inbox'=>'Boîte de réception', 'marketing-settings'=>'Réglages marketing'];

    public static function register(): void
    {
        Hooks::add('actions.groups', ['marketing'=>['Marketing', [
            'prepare'=>'Préparer une campagne', 'approve'=>'Valider une campagne', 'send'=>'Envoyer une campagne',
            'templates'=>'Gérer les modèles', 'settings'=>'Gérer les réglages marketing',
        ]]]);
        Hooks::add('renderer.titles', self::TITLES);
        Hooks::add('menus.extend', [self::class, 'extend']);
        // The bell notice of a conversation assigned to someone, of a note mentioning them (#981), or of a client who waits
        // too long (#982), opens it, checked again as the reader.
        Hooks::add('tasks.notice_links', InboxAssignments::links());
        Hooks::add('tasks.notice_links', InboxNotes::links());
        Hooks::add('tasks.notice_links', InboxDelayAlerts::links());
        Hooks::add('tasks.notice_links', InboxArrivals::links());
        // A low score given to an exchange (#995).
        Hooks::add('tasks.notice_links', InboxSurvey::links());
        // A trip rated badly (#991).
        Hooks::add('tasks.notice_links', LowEvaluationAlert::links());
    }

    /** The section's pages, in menu order. */
    public static function items(): array
    {
        return CrmMenu::all()['marketing']['items'];
    }

    /**
     * A menu that shows no marketing page gains the « Marketing » group, before Configuration when present,
     * holding only the pages the user may open (administrators until a role's menu shows them).
     */
    public static function extend(array $result, callable $filter, $user): array
    {
        $items = self::items();
        foreach (['desktop', 'mobile'] as $surface) {
            foreach ($items as $item) if (CrmMenus::showsPage($result[$surface], $item['id'])) continue 2;
            $children = array_map(static fn($item) => CrmMenus::item('marketing-' . $item['id'], $item['label'], $item['icon'], 'url', '/CRM/' . $item['id']), $items);
            $group = $filter([CrmMenus::item('marketing', 'Marketing', 'fa-solid fa-bullhorn', 'submenu', '', $children, false)]);
            if (!$group) continue;
            $at = array_search('settings', array_column($result[$surface], 'id'), true);
            array_splice($result[$surface], $at === false ? count($result[$surface]) : $at, 0, $group);
        }
        return $result;
    }
}
