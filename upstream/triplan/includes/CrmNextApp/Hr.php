<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Hooks;
use CrmNext\Modules\Menus\CrmMenus;
use CrmNext\Modules\PersonalPages\CrmNextPersonal;
use TriplanCRM\Hr\Experience;
use TriplanCRM\Hr\HrAccess;
use TriplanCRM\Hr\PayStatements;
use TriplanCRM\Support\Admin\CrmMenu;

/**
 * « RH » section (#1367, #1368, #1373, #1371, #1372): its rights in the role action catalogue, its page titles, its group in
 * menus that do not show it yet and the page rules of its pages. The pages and their permissions (rh.<page>) come from
 * CrmMenu; the rights are described in HrAccess and docs/HR.md. Also « Ma paie » (#1372), a personal page every admitted
 * account may open: it shows only the signed-in person's own approved statements.
 */
final class Hr
{
    private const TITLES = ['employees' => 'Employés', 'cash' => 'Caisses', 'trip-pay' => 'Paie des voyages', 'pay-statements' => 'Relevés de paie', 'my-pay' => 'Ma paie', 'my-experience' => 'Mon expérience'];
    /** « Ma paie » (#1372): a personal page, like « Mon calendrier ». */
    public const MY_PAY = 'my-pay';
    /** « Mon expérience » (#1431): a personal page too, the person's own trips per destination. */
    public const MY_EXPERIENCE = 'my-experience';

    public static function register(): void
    {
        Hooks::add('actions.groups', ['hr' => ['RH', HrAccess::ACTIONS]]);
        Hooks::add('renderer.titles', self::TITLES);
        Hooks::add('menus.extend', [self::class, 'extend']);
        // The page also needs the « RH » action: a role whose action is switched off is refused like one without the page.
        Hooks::add('access.page_rule', [self::class, 'pageRule']);
        // « Ma paie » (#1372): open to every admitted account, which sees only its own statements (personal operation
        // my_pay of triplan_next_personal, which refuses any user_id); the menu builder places it like « Terrain ».
        Hooks::add('access.open_pages', self::MY_PAY);
        Hooks::add('menus.open_pages', self::MY_PAY);
        Hooks::add('personal.operations', ['my_pay' => [self::class, 'myPay']]);
        Hooks::add('menus.migrations', ['my_pay_version' => [self::class, 'addMyPayPage']]);
        // « Mon expérience » (#1431): the same rules as « Ma paie », with the personal operation my_experience.
        Hooks::add('access.open_pages', self::MY_EXPERIENCE);
        Hooks::add('menus.open_pages', self::MY_EXPERIENCE);
        Hooks::add('personal.operations', ['my_experience' => [self::class, 'myExperience']]);
        Hooks::add('menus.migrations', ['my_experience_version' => [self::class, 'addMyExperiencePage']]);
    }

    /** « Ma paie »: the signed-in person's approved and paid statements, read only. */
    public static function myPay(array $input = []): array
    {
        CrmNextPersonal::authorize();
        return PayStatements::mine(get_current_user_id());
    }

    public static function myPayItem(): array
    {
        return CrmMenus::item(self::MY_PAY, 'Ma paie', 'fa-solid fa-wallet', 'url', '/CRM/' . self::MY_PAY);
    }

    /**
     * « Ma paie » joins, once, the saved menus assigned to the Accompagnateur role, at the end of the computer menu, which
     * the phone dock's « Menu » also opens; the dock itself keeps its shortcuts. Nothing is added when the menu already links
     * to it. Afterwards the menu builder moves or removes it like any page.
     */
    public static function addMyPayPage(array &$menu): void
    {
        $saved = get_option(CrmMenus::OPTION, null);
        $roles = is_array($saved) ? array_keys((array) ($saved['roles'] ?? []), $menu['id'] ?? null, true) : [];
        if (!in_array('accompagnateur', $roles, true)) return;
        $item = self::myPayItem();
        $linked = static function (array $items) use (&$linked, $item): bool {
            foreach ($items as $row) if (($row['target'] ?? '') === $item['target'] || $linked($row['children'] ?? [])) return true;
            return false;
        };
        $items = $menu['surfaces']['desktop'] ?? [];
        if ($linked($items) || in_array($item['id'], array_column($items, 'id'), true)) return;
        $items[] = $item;
        $menu['surfaces']['desktop'] = $items;
    }

    /** « Mon expérience »: the signed-in person's own trips per destination, read only (any user_id is ignored). */
    public static function myExperience(array $input = []): array
    {
        CrmNextPersonal::authorize();
        return ['destinations' => Experience::of(get_current_user_id())];
    }

    public static function myExperienceItem(): array
    {
        return CrmMenus::item(self::MY_EXPERIENCE, 'Mon expérience', 'fa-solid fa-route', 'url', '/CRM/' . self::MY_EXPERIENCE);
    }

    /** « Mon expérience » joins the end of the Accompagnateur role's saved menus once, as addMyPayPage() does for « Ma paie ». */
    public static function addMyExperiencePage(array &$menu): void
    {
        $saved = get_option(CrmMenus::OPTION, null);
        $roles = is_array($saved) ? array_keys((array) ($saved['roles'] ?? []), $menu['id'] ?? null, true) : [];
        if (!in_array('accompagnateur', $roles, true)) return;
        $item = self::myExperienceItem();
        $linked = static function (array $items) use (&$linked, $item): bool {
            foreach ($items as $row) if (($row['target'] ?? '') === $item['target'] || $linked($row['children'] ?? [])) return true;
            return false;
        };
        $items = $menu['surfaces']['desktop'] ?? [];
        if ($linked($items) || in_array($item['id'], array_column($items, 'id'), true)) return;
        $items[] = $item;
        $menu['surfaces']['desktop'] = $items;
    }

    public static function pageRule(string $page): ?bool
    {
        if ($page === 'employees' && !HrAccess::mayManageFiles()) return false;
        if ($page === 'cash' && !HrAccess::mayManageCash()) return false;
        if ($page === 'trip-pay' && !HrAccess::mayManageTripPay()) return false;
        if ($page === 'pay-statements' && !HrAccess::mayApprovePay()) return false;
        return null;
    }

    /** The section's pages, in menu order. */
    public static function items(): array
    {
        return CrmMenu::all()['rh']['items'];
    }

    /**
     * A menu that shows no RH page gains the « RH » group, before Configuration when present, holding only the pages
     * the user may open (administrators until a role's menu shows them), as the Marketing group does.
     */
    public static function extend(array $result, callable $filter, $user): array
    {
        $items = self::items();
        foreach (['desktop', 'mobile'] as $surface) {
            foreach ($items as $item) if (CrmMenus::showsPage($result[$surface], $item['id'])) continue 2;
            $children = array_map(static fn($item) => CrmMenus::item('rh-' . $item['id'], $item['label'], $item['icon'], 'url', '/CRM/' . $item['id']), $items);
            $group = $filter([CrmMenus::item('rh', 'RH', 'fa-solid fa-id-card', 'submenu', '', $children, false)]);
            if (!$group) continue;
            $at = array_search('settings', array_column($result[$surface], 'id'), true);
            array_splice($result[$surface], $at === false ? count($result[$surface]) : $at, 0, $group);
        }
        return $result;
    }
}
