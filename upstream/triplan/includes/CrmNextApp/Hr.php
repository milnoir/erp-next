<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Hooks;
use CrmNext\Modules\Menus\CrmMenus;
use CrmNext\Modules\PersonalPages\CrmNextPersonal;
use TriplanCRM\Hr\Availability;
use TriplanCRM\Hr\AvailabilityNotices;
use TriplanCRM\Hr\EmployeeFiles;
use TriplanCRM\Hr\Equipment;
use TriplanCRM\Hr\EquipmentNotices;
use TriplanCRM\Hr\Experience;
use TriplanCRM\Hr\HrAccess;
use TriplanCRM\Hr\LeaveNotices;
use TriplanCRM\Hr\Leaves;
use TriplanCRM\Hr\PayStatements;
use TriplanCRM\Hr\Payroll;
use TriplanCRM\Support\Admin\CrmMenu;

/**
 * « RH » section (#1367, #1368, #1373, #1371, #1372, #1375): its rights in the role action catalogue, its page titles, its group in
 * menus that do not show it yet and the page rules of its pages. The pages and their permissions (rh.<page>) come from
 * CrmMenu; the rights are described in HrAccess and docs/HR.md. Also « Ma paie » (#1372), a personal page every admitted
 * account may open: it shows only the signed-in person's own approved statements. And availability (#1432): « Mes
 * disponibilités » for the accompagnateurs and « Disponibilités » (?user_id=) for the organisers, both over the REST routes
 * of TriplanCRM\Hr\AvailabilityRest, which check every call. And leave (#1377): « Mes congés » for the office staff and
 * « RH › Congés » for the administrators, both over triplan_next_leave, which checks every call. And equipment (#1587): « Mon
 * matériel » for the whole staff and « RH › Matériel » for the organisers and administrators, both over triplan_next_equipment,
 * which checks every call.
 */
final class Hr
{
    private const TITLES = ['employees' => 'Employés', 'cash' => 'Caisses', 'trip-pay' => 'Paie des voyages', 'pay-statements' => 'Relevés de paie', 'payroll' => 'Paie des salariés', 'my-pay' => 'Ma paie', 'my-experience' => 'Mon expérience',
        'my-availability' => 'Mes disponibilités', 'availability' => 'Disponibilités', 'my-leave' => 'Mes congés', 'leave' => 'Congés', 'my-equipment' => 'Mon matériel', 'equipment' => 'Matériel'];
    /** « Ma paie » (#1372): a personal page, like « Mon calendrier ». */
    public const MY_PAY = 'my-pay';
    /** « Mon expérience » (#1431): a personal page too, the person's own trips per destination. */
    public const MY_EXPERIENCE = 'my-experience';
    /** « Mes disponibilités » (#1432): a Team or Freelance accompagnateur's own days. */
    public const MY_AVAILABILITY = 'my-availability';
    /** « Disponibilités » (#1432): an organiser reads and changes any accompagnateur's days (?user_id=). */
    public const AVAILABILITY = 'availability';
    /** « Mes congés » (#1377): an office colleague's own leaves and balance. */
    public const MY_LEAVE = 'my-leave';
    /** « RH › Congés » (#1377): requests, balances and settings, administrators only. */
    public const LEAVE = 'leave';
    /** « Mon matériel » (#1587): the objects a person holds or must confirm. */
    public const MY_EQUIPMENT = 'my-equipment';
    /** « RH › Matériel » (#1587): the inventory, organisers and administrators. */
    public const EQUIPMENT = 'equipment';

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
        // Payslips (#1376): « Ma paie » also serves the salaried staff, so it joins the other staff menus.
        Hooks::add('menus.migrations', ['my_pay_staff_version' => [self::class, 'addMyPayPageForStaff']]);
        // « Mon expérience » (#1431): the same rules as « Ma paie », with the personal operation my_experience.
        Hooks::add('access.open_pages', self::MY_EXPERIENCE);
        Hooks::add('menus.open_pages', self::MY_EXPERIENCE);
        Hooks::add('personal.operations', ['my_experience' => [self::class, 'myExperience']]);
        Hooks::add('menus.migrations', ['my_experience_version' => [self::class, 'addMyExperiencePage']]);
        // Availability (#1432): no module permission; the page rule admits accompagnateurs to « Mes disponibilités » and
        // organisers (organisateur and administrator roles) to « Disponibilités ». The REST routes check every call again.
        Hooks::add('access.open_pages', self::MY_AVAILABILITY);
        Hooks::add('access.open_pages', self::AVAILABILITY);
        Hooks::add('menus.open_pages', self::MY_AVAILABILITY);
        Hooks::add('menus.open_pages', self::AVAILABILITY);
        Hooks::add('menus.migrations', ['availability_version' => [self::class, 'addAvailabilityPages']]);
        // #1434: the bell opens the reminders, requests and decisions on these pages, rechecked as the reader.
        Hooks::add('tasks.notice_links', AvailabilityNotices::links());
        // Leave (#1377): « Mes congés » has no module permission, its page rule admits the office staff; « Congés » is the
        // administrators' page rh.leave (Access keeps it out of every role).
        Hooks::add('access.open_pages', self::MY_LEAVE);
        Hooks::add('menus.open_pages', self::MY_LEAVE);
        Hooks::add('menus.migrations', ['leave_version' => [self::class, 'addLeavePages'], 'agenda_version' => [self::class, 'addAgendaPage']]);
        Hooks::add('tasks.notice_links', LeaveNotices::links());
        // Approved leaves in « Agenda »: who is absent and when, in one colour, never the kind or the reason (D-36).
        Hooks::add('calendar.sources', ['key' => 'absences', 'label' => 'Absences', 'color' => '#7a4f8c', 'icon' => 'umbrella-beach',
            'available' => static fn(): bool => Leaves::isOffice(get_current_user_id()), 'items' => [self::class, 'absences']]);
        // Equipment (#1587): « Mon matériel » has no module permission, its page rule admits the staff; « Matériel » is the page
        // rh.equipment, which only the organisers' menus can give (Access::menuRole()).
        Hooks::add('access.open_pages', self::MY_EQUIPMENT);
        Hooks::add('menus.open_pages', self::MY_EQUIPMENT);
        Hooks::add('menus.migrations', ['equipment_version' => [self::class, 'addEquipmentPages']]);
        Hooks::add('tasks.notice_links', EquipmentNotices::links());
        Hooks::add('renderer.config', [self::class, 'config']);
    }

    /**
     * Availability (#1432) in TriplanNextConfig: whether the person organises (the « Disponibilités » action on an
     * accompagnateur's record) and, on the two pages, the REST address with a renewable nonce, as the field app has.
     */
    public static function config(array $config): array
    {
        $page = (string) ($config['route']['page'] ?? '');
        $userId = get_current_user_id();
        // `leave`: whether the person manages leave (the « Congés » card of an employee file).
        return ['leave' => ['administrator' => Leaves::isAdministrator($userId)], 'availability' => [
            'organiser' => Availability::mayUse($userId) && Availability::isOrganiser($userId),
            'rest' => in_array($page, [self::MY_AVAILABILITY, self::AVAILABILITY], true) ? [
                'url' => esc_url_raw(rest_url(\TriplanCRM\Hr\AvailabilityRest::NS . '/')),
                'nonce' => wp_create_nonce('wp_rest'),
                // WordPress's own renewal endpoint (admin-ajax « rest-nonce »), for pages left open overnight.
                'nonceUrl' => admin_url('admin-ajax.php?action=rest-nonce'),
            ] : null,
        ]];
    }

    /**
     * Availability (#1432) joins saved menus once: « Mes disponibilités » right after « Ma paie » (else at the end of the
     * computer menu) in the menus of the Accompagnateur role; « Disponibilités » right after « Accompagnateurs », else
     * « Éditions », in the Administrateur menu and the menus of the Organisateur role (a menu with neither is left alone:
     * the record action and the menu builder still reach it). Nothing is added where the menu already links to the page.
     * Afterwards the menu builder moves or removes them like any page.
     */
    public static function addAvailabilityPages(array &$menu): void
    {
        $saved = get_option(CrmMenus::OPTION, null);
        $roles = is_array($saved) ? array_keys((array) ($saved['roles'] ?? []), $menu['id'] ?? null, true) : [];
        $items = $menu['surfaces']['desktop'] ?? [];
        if (in_array('accompagnateur', $roles, true)) {
            $items = self::insertAfter($items, CrmMenus::item(self::MY_AVAILABILITY, 'Mes disponibilités', 'fa-solid fa-calendar-check', 'url', '/CRM/' . self::MY_AVAILABILITY), ['/CRM/' . self::MY_PAY], true);
        }
        if (($menu['id'] ?? '') === CrmMenus::ADMIN_MENU || in_array('organisateur', $roles, true)) {
            $items = self::insertAfter($items, CrmMenus::item(self::AVAILABILITY, 'Disponibilités', 'fa-solid fa-calendar-check', 'url', '/CRM/' . self::AVAILABILITY), ['/CRM/accompagnateurs', '/CRM/editions'], false);
        }
        $menu['surfaces']['desktop'] = $items;
    }

    /**
     * The approved leaves that meet [start, end) as agenda items: « Absent · Nom », all day, the end exclusive. A half day at
     * either end is said in the title of a single day, else in the details. The kind and the reason never leave the server;
     * only an administrator and the person get the link to the leave.
     */
    public static function absences(string $start, string $end, array $filters = []): array
    {
        $reader = get_current_user_id();
        if (!Leaves::isOffice($reader)) return [];
        $administrator = Leaves::isAdministrator($reader);
        $items = [];
        foreach (Leaves::absences($start, (new \DateTimeImmutable($end))->modify('-1 day')->format('Y-m-d'), ($filters['scope'] ?? '') === 'mine' ? [$reader] : null) as $leave) {
            if (!get_userdata($leave['user_id'])) continue;
            $single = $leave['from'] === $leave['to'];
            $half = !$single || $leave['from_half'] !== $leave['to_half'] ? '' : ($leave['from_half'] === 'am' ? ' (matin)' : ' (après-midi)');
            $page = $leave['user_id'] === $reader ? self::MY_LEAVE : ($administrator ? self::LEAVE : '');
            $items[] = ['id' => $leave['id'], 'title' => 'Absent' . $half . ' · ' . Availability::name($leave['user_id']), 'allDay' => true, 'start' => $leave['from'],
                'end' => (new \DateTimeImmutable($leave['to']))->modify('+1 day')->format('Y-m-d'),
                'url' => $page === '' ? '' : $page . '?' . http_build_query(['leave_id' => $leave['id'], 'annee' => substr($leave['from'], 0, 4)]),
                'details' => [['Premier jour', !$single && $leave['from_half'] === 'pm' ? 'Après-midi' : ''], ['Dernier jour', !$single && $leave['to_half'] === 'am' ? 'Matin' : '']]];
        }
        return $items;
    }

    /** « Agenda » joins every menu an office role uses once (#1377, D-36), after « Mon calendrier »; the link gives the page. */
    public static function addAgendaPage(array &$menu): void
    {
        $saved = get_option(CrmMenus::OPTION, null);
        $roles = is_array($saved) ? array_keys((array) ($saved['roles'] ?? []), $menu['id'] ?? null, true) : [];
        if (($menu['id'] ?? '') !== CrmMenus::ADMIN_MENU && !array_intersect($roles, Leaves::officeRoles())) return;
        $menu['surfaces']['desktop'] = self::insertAfter($menu['surfaces']['desktop'] ?? [], CrmMenus::item('agenda', 'Agenda', 'fa-solid fa-calendar-week', 'url', '/CRM/agenda'), ['/CRM/calendar'], true);
    }

    /**
     * Leave (#1377) joins saved menus once: « Mes congés » after « Mon calendrier » (else at the end of the computer menu)
     * in every menu an office role uses; « Congés » after « Employés » in an Administrateur menu that already lists the
     * « RH » pages (extend() adds the whole group to the others).
     */
    public static function addLeavePages(array &$menu): void
    {
        $saved = get_option(CrmMenus::OPTION, null);
        $roles = is_array($saved) ? array_keys((array) ($saved['roles'] ?? []), $menu['id'] ?? null, true) : [];
        $admin = ($menu['id'] ?? '') === CrmMenus::ADMIN_MENU;
        $items = $menu['surfaces']['desktop'] ?? [];
        if ($admin || array_intersect($roles, Leaves::officeRoles())) {
            $items = self::insertAfter($items, CrmMenus::item(self::MY_LEAVE, 'Mes congés', 'fa-solid fa-umbrella-beach', 'url', '/CRM/' . self::MY_LEAVE), ['/CRM/calendar'], true);
        }
        if ($admin) $items = self::insertAfter($items, CrmMenus::item('rh-' . self::LEAVE, 'Congés', 'fa-solid fa-umbrella-beach', 'url', '/CRM/' . self::LEAVE), ['/CRM/employees'], false);
        $menu['surfaces']['desktop'] = $items;
    }

    /**
     * Equipment (#1587) joins saved menus once: « Mon matériel » after « Ma paie » (else at the end of the computer menu) in every
     * menu a staff role uses; « Matériel » after « Congés » or « Employés » in an Administrateur menu that lists the « RH » pages
     * (extend() adds the whole group to the others), and after « Disponibilités », « Accompagnateurs » or « Éditions », else at
     * the end, in the menus of the Organisateur role: the link gives them the page.
     */
    public static function addEquipmentPages(array &$menu): void
    {
        $saved = get_option(CrmMenus::OPTION, null);
        $roles = is_array($saved) ? array_keys((array) ($saved['roles'] ?? []), $menu['id'] ?? null, true) : [];
        $admin = ($menu['id'] ?? '') === CrmMenus::ADMIN_MENU;
        $items = $menu['surfaces']['desktop'] ?? [];
        if ($admin || array_intersect($roles, EmployeeFiles::staffRoles())) {
            $items = self::insertAfter($items, CrmMenus::item(self::MY_EQUIPMENT, 'Mon matériel', 'fa-solid fa-toolbox', 'url', '/CRM/' . self::MY_EQUIPMENT), ['/CRM/' . self::MY_PAY], true);
        }
        $item = CrmMenus::item('rh-' . self::EQUIPMENT, 'Matériel', 'fa-solid fa-toolbox', 'url', '/CRM/' . self::EQUIPMENT);
        if ($admin) $items = self::insertAfter($items, $item, ['/CRM/' . self::LEAVE, '/CRM/employees'], false);
        if (in_array('organisateur', $roles, true)) $items = self::insertAfter($items, $item, ['/CRM/' . self::AVAILABILITY, '/CRM/accompagnateurs', '/CRM/editions'], true);
        $menu['surfaces']['desktop'] = $items;
    }

    /**
     * $item after the first link to the first of $anchors found at any depth, else at the end (before Configuration) when
     * $append; unchanged when a link to $item already exists.
     */
    private static function insertAfter(array $items, array $item, array $anchors, bool $append): array
    {
        $linked = static function (array $rows) use (&$linked, $item): bool {
            foreach ($rows as $row) if (($row['target'] ?? '') === $item['target'] || $linked($row['children'] ?? [])) return true;
            return false;
        };
        if ($linked($items)) return $items;
        $place = static function (array $rows, string $after) use (&$place, $item): ?array {
            foreach ($rows as $index => $row) {
                if (($row['target'] ?? '') === $after) {
                    if (in_array($item['id'], array_column($rows, 'id'), true)) $item['id'] .= '-' . substr(md5($after), 0, 6);
                    array_splice($rows, $index + 1, 0, [$item]);
                    return $rows;
                }
                if (($row['children'] ?? []) && ($children = $place($row['children'], $after)) !== null) {
                    $rows[$index]['children'] = $children;
                    return $rows;
                }
            }
            return null;
        };
        foreach ($anchors as $after) if (($placed = $place($items, $after)) !== null) return $placed;
        if (!$append) return $items;
        if (in_array($item['id'], array_column($items, 'id'), true)) $item['id'] .= '-' . substr(md5($item['target']), 0, 6);
        $settings = array_search('settings', array_column($items, 'id'), true);
        array_splice($items, $settings === false ? count($items) : $settings, 0, [$item]);
        return $items;
    }

    /** « Ma paie »: the signed-in person's approved and paid statements (#1372) and their payslips (#1376), read only. */
    public static function myPay(array $input = []): array
    {
        CrmNextPersonal::authorize();
        return PayStatements::mine(get_current_user_id()) + ['bulletins' => Payroll::mine(get_current_user_id())];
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

    /**
     * « Ma paie » joins, once, every other menu assigned to a role and the Administrateur menu (#1376): after « Mon
     * calendrier » when the menu has it, else at the end. Afterwards the menu builder moves or removes it like any page.
     */
    public static function addMyPayPageForStaff(array &$menu): void
    {
        $saved = get_option(CrmMenus::OPTION, null);
        $assigned = is_array($saved) && in_array($menu['id'] ?? null, (array) ($saved['roles'] ?? []), true);
        if (!$assigned && ($menu['id'] ?? '') !== CrmMenus::ADMIN_MENU) return;
        $menu['surfaces']['desktop'] = self::insertAfter($menu['surfaces']['desktop'] ?? [], self::myPayItem(), ['/CRM/calendar'], true);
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
        if ($page === 'payroll' && !HrAccess::mayManagePayroll()) return false;
        $userId = get_current_user_id();
        if ($page === self::MY_AVAILABILITY) return Availability::mayUse($userId) && Availability::isAccompagnateur($userId);
        if ($page === self::AVAILABILITY) return Availability::mayUse($userId) && Availability::isOrganiser($userId);
        if ($page === self::MY_LEAVE) return Leaves::isOffice($userId);
        if ($page === self::LEAVE && !Leaves::isAdministrator($userId)) return false;
        if ($page === self::MY_EQUIPMENT) return Equipment::isStaff($userId);
        if ($page === self::EQUIPMENT && !Equipment::isManager($userId)) return false;
        return null;
    }

    /** The section's pages, in menu order. */
    public static function items(): array
    {
        return CrmMenu::all()['rh']['items'];
    }

    /**
     * A menu that shows no RH page gains the « RH » group, before Configuration when present, holding only the pages
     * the user may open (administrators until a role's menu shows them), as the Marketing group does. « Matériel » (#1587) is
     * also a link of its own in the organisers' menus: alone, it does not stand for the group, and the group never repeats it.
     * And « Mes congés » or « Mon matériel » leaves the menu of a person who has none, when roles share a menu (#1377, #1587).
     */
    public static function extend(array $result, callable $filter, $user): array
    {
        $hidden = array_merge(Leaves::isOffice((int) $user->ID) ? [] : ['/CRM/' . self::MY_LEAVE], Equipment::isStaff((int) $user->ID) ? [] : ['/CRM/' . self::MY_EQUIPMENT]);
        if ($hidden) $result = array_map(static fn(array $items): array => self::without($items, $hidden), $result);
        $administrator = Leaves::isAdministrator((int) $user->ID);
        foreach (['desktop', 'mobile'] as $surface) {
            $items = self::items();
            $shown = array_column(array_filter($items, static fn(array $item): bool => CrmMenus::showsPage($result[$surface], $item['id'])), 'id');
            if (array_diff($shown, [self::EQUIPMENT])) continue;
            if ($shown || !$administrator) $items = array_filter($items, static fn(array $item): bool => $item['id'] !== self::EQUIPMENT);
            $children = array_map(static fn($item) => CrmMenus::item('rh-' . $item['id'], $item['label'], $item['icon'], 'url', '/CRM/' . $item['id']), array_values($items));
            $group = $filter([CrmMenus::item('rh', 'RH', 'fa-solid fa-id-card', 'submenu', '', $children, false)]);
            if (!$group) continue;
            $at = array_search('settings', array_column($result[$surface], 'id'), true);
            array_splice($result[$surface], $at === false ? count($result[$surface]) : $at, 0, $group);
        }
        return $result;
    }

    /** The items without the links to $targets, nor a group they leave empty. */
    private static function without(array $items, array $targets): array
    {
        $out = [];
        foreach ($items as $item) {
            if (in_array($item['target'] ?? '', $targets, true)) continue;
            if ($item['children'] ?? []) {
                $item['children'] = self::without($item['children'], $targets);
                if (!$item['children']) continue;
            }
            $out[] = $item;
        }
        return $out;
    }
}
