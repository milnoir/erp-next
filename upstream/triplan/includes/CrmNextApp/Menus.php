<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Hooks;
use CrmNext\Modules\Menus\CrmMenus;
use TriplanCRM\Services\Creation\CreationService;
use TriplanCRM\Support\Admin\CrmMobileMenu;
use TriplanCRM\Support\NavigationMemory;

/**
 * Triplan's parts of the CRM Next menus module: CRM paths, pages, creation types, former mobile menus, the
 * provider contacts upgrade and the pages added to saved menus.
 */
final class Menus
{
    public static function register(): void
    {
        Hooks::provide('navigation.normalize', [NavigationMemory::class, 'normalize']);
        Hooks::provide('navigation.logout_url', [NavigationMemory::class, 'logoutUrl']);
        Hooks::provide('renderer.navigation', [CrmMenus::class, 'current']);
        Hooks::provide('menus.icon_labels', [CrmMobileMenu::class, 'icons']);
        Hooks::provide('menus.pages', [self::class, 'pages']);
        Hooks::provide('menus.creation', CreationService::class);
        Hooks::provide('menus.legacy_mobile', [CrmMobileMenu::class, 'role']);
        Hooks::add('menus.migrations', ['contact_pages_version' => [self::class, 'addProviderContactPage']]);
        // The field app (« Terrain ») checks its own access.
        Hooks::add('menus.open_pages', 'terrain');
        Hooks::add('menus.extend', [self::class, 'extend']);
    }

    public static function pages(): array
    {
        $rows = CrmMobileMenu::destinations();
        // Include page aliases/details as well as the named navigation destinations.
        foreach (glob(dirname(__DIR__, 2) . '/public/pages/*.php') as $file) {
            $page = basename($file, '.php');
            if (CrmAccess::pagePermission($page) !== '' && !in_array('/CRM/' . $page, array_column($rows, 'url'), true)) $rows[] = ['title'=>['campaign-links'=>'Liens de campagne','waitlist'=>'Listes d’attente','wishlists'=>'Favoris clients'][$page] ?? ucfirst(str_replace('-', ' ', $page)), 'url'=>'/CRM/' . $page];
        }
        return $rows;
    }

    /** Add the new contact destination without granting provider access to other menus. */
    public static function addProviderContactPage(array &$menu): void
    {
        $providerAccess = ($menu['id'] ?? '') === CrmMenus::ADMIN_MENU;
        $scan = static function (array $items) use (&$scan, &$providerAccess): void {
            foreach ($items as $item) {
                if (($item['type'] ?? '') === 'submenu') $scan($item['children'] ?? []);
                elseif (($item['type'] ?? '') === 'url') {
                    $path = NavigationMemory::normalize($item['target'], 'team');
                    $page = trim((string) parse_url($path, PHP_URL_PATH), '/');
                    parse_str((string) parse_url($path, PHP_URL_QUERY), $query);
                    if (in_array('organisation.prestataires', CrmAccess::menuPagePermissions($page, $query), true)) $providerAccess = true;
                }
            }
        };
        foreach ($menu['surfaces'] as $items) $scan($items);
        if (!$providerAccess) return;

        $walk = static function (array $items) use (&$walk): array {
            $segments = [];
            foreach ($items as &$item) {
                if ($item['type'] === 'submenu') $item['children'] = $walk($item['children']);
                elseif ($item['type'] === 'url') {
                    $path = NavigationMemory::normalize($item['target'], 'team');
                    parse_str((string) parse_url($path, PHP_URL_QUERY), $query);
                    if (in_array(trim((string) parse_url($path, PHP_URL_PATH), '/'), ['contacts', 'crm-contacts'], true)
                        && empty($query['contact_id'])) $segments[] = $query['segment'] ?? 'particulier';
                }
            }
            unset($item);
            if (in_array('particulier', $segments, true) && in_array('entreprise', $segments, true) && !in_array('prestataire', $segments, true)) {
                $items[] = CrmMenus::item('contacts-prestataire-' . substr(md5(implode('|', array_column($items, 'id'))), 0, 8),
                    'Contacts prestataires', 'fa-solid fa-address-card', 'url', '/CRM/crm-contacts?segment=prestataire');
            }
            return $items;
        };
        foreach ($menu['surfaces'] as &$items) $items = $walk($items);
        unset($items);
    }

    /** Pages added to saved menus next to related pages, without rewriting them (filtered like the menu). */
    public static function extend(array $result, callable $filter, $user): array
    {
        // Extend an existing developer group for admins without rewriting saved menus.
        if (current_user_can('manage_options') && CrmAccess::allows('developer-settings.meta-campaign-loader')) {
            foreach (['desktop','mobile'] as $surface) foreach ($result[$surface] as &$group) {
                $pages=array_column($group['children'] ?? [], 'page');
                if (in_array('api-keys',$pages,true) && !in_array('meta-campaign-loader',$pages,true)) {
                    $group['children']=array_merge($group['children'],$filter([CrmMenus::item('meta-campaign-loader','Chargeur de campagnes Meta','fa-solid fa-cloud-arrow-down','url','/CRM/meta-campaign-loader')]));
                }
            }
            unset($group);
        }
        if (current_user_can('manage_options') && CrmAccess::allows('developer-settings.ga4-loader')) {
            foreach (['desktop','mobile'] as $surface) foreach ($result[$surface] as &$group) {
                $pages=array_column($group['children'] ?? [], 'page');
                if (in_array('api-keys',$pages,true) && !in_array('ga4-loader',$pages,true)) {
                    $group['children']=array_merge($group['children'],$filter([CrmMenus::item('ga4-loader','Google Analytics 4','fa-solid fa-chart-line','url','/CRM/ga4-loader')]));
                }
            }
            unset($group);
        }
        // #545: saved menus that already show the DRY tools gain « Leads importés » next to them.
        if (CrmAccess::allows('dry-recovery.imported-leads')) {
            foreach (['desktop','mobile'] as $surface) foreach ($result[$surface] as &$group) {
                $pages=array_column($group['children'] ?? [], 'page');
                if (in_array('client-duplicates',$pages,true) && !in_array('imported-leads',$pages,true)) {
                    $group['children']=array_merge($group['children'],$filter([CrmMenus::item('imported-leads','Leads importés','fa-solid fa-file-import','url','/CRM/imported-leads')]));
                }
            }
            unset($group);
        }
        // #782: saved menus that show the marketing dashboard gain « Comportement des visiteurs » right after it.
        if (CrmAccess::allows('analytics.dashboard-behavior')) {
            foreach (['desktop','mobile'] as $surface) foreach ($result[$surface] as &$group) {
                $pages=array_column($group['children'] ?? [], 'page');
                $at=array_search('dashboard-marketing',$pages,true);
                if ($at!==false && !in_array('dashboard-behavior',$pages,true)) {
                    array_splice($group['children'],$at+1,0,$filter([CrmMenus::item('dashboard-behavior','Comportement des visiteurs','fa-solid fa-arrow-pointer','url','/CRM/dashboard-behavior')]));
                }
            }
            unset($group);
        }
        // #698: saved menus that show the marketing dashboard gain « Liens de campagne » after it
        // (and after « Comportement des visiteurs » when shown), in a group or at the top level as
        // in a one-link menu; same access as the marketing dashboard.
        if (CrmAccess::allows('analytics.dashboard-marketing')) {
            $afterMarketing=static function (array &$items) use ($filter): bool {
                $pages=array_map(static fn($item)=>$item['page'] ?? '',$items);
                $at=array_search('dashboard-marketing',$pages,true);
                if ($at===false) return false;
                if (($pages[$at+1] ?? '')==='dashboard-behavior') $at++;
                array_splice($items,$at+1,0,$filter([CrmMenus::item('campaign-links','Liens de campagne','fa-solid fa-link','url','/CRM/campaign-links')]));
                return true;
            };
            $shows=static function (array $items,string $page) use (&$shows): bool {
                foreach ($items as $item) if (($item['page'] ?? '')===$page || $shows($item['children'] ?? [],$page)) return true;
                return false;
            };
            foreach (['desktop','mobile'] as $surface) {
                if ($shows($result[$surface],'campaign-links') || $afterMarketing($result[$surface])) continue;
                foreach ($result[$surface] as &$group) if (!empty($group['children']) && $afterMarketing($group['children'])) break;
                unset($group);
            }
        }
        // #810: saved menus that show the lead pipelines gain « Formulaires non terminés ».
        if (CrmAccess::allows('lead-management.unfinished-forms')) {
            foreach (['desktop','mobile'] as $surface) foreach ($result[$surface] as &$group) {
                $pages=array_column($group['children'] ?? [], 'page');
                if (in_array('leads',$pages,true) && !in_array('unfinished-forms',$pages,true)) {
                    $group['children']=array_merge($group['children'],$filter([CrmMenus::item('unfinished-forms','Formulaires non terminés','fa-solid fa-hourglass-half','url','/CRM/unfinished-forms')]));
                }
            }
            unset($group);
        }
        // #704: saved menus that show the group-trip leads pipeline gain « Listes d’attente » right
        // after it, in a group or at the top level; same access as that pipeline.
        if (CrmAccess::allows(CrmAccess::pagePermission('waitlist'))) {
            $afterGroupTrips=static function (array &$items) use ($filter): bool {
                foreach (array_values($items) as $at=>$item) {
                    if (($item['page'] ?? '')!=='leads' || \TriplanCRM\CrmNextApp\Access::leadTab((string) ($item['query']['tab'] ?? 'groupTrip'))!=='groupTrip') continue;
                    array_splice($items,$at+1,0,$filter([CrmMenus::item('waitlist','Listes d’attente','fa-solid fa-bell','url','/CRM/waitlist')]));
                    return true;
                }
                return false;
            };
            foreach (['desktop','mobile'] as $surface) {
                if (CrmMenus::showsPage($result[$surface],'waitlist') || $afterGroupTrips($result[$surface])) continue;
                foreach ($result[$surface] as &$group) if (!empty($group['children']) && $afterGroupTrips($group['children'])) break;
                unset($group);
            }
        }
        // #913: « Favoris clients » follows « Listes d’attente » (or the group-trip leads pipeline),
        // in a group or at the top level; same access as that pipeline.
        if (CrmAccess::allows(CrmAccess::pagePermission('wishlists'))) {
            $afterWaitlist=static function (array &$items) use ($filter): bool {
                $items=array_values($items);
                $pages=array_map(static fn($item)=>$item['page'] ?? '',$items);
                $at=array_search('waitlist',$pages,true);
                if ($at===false) foreach ($items as $i=>$item) {
                    if ($pages[$i]==='leads' && \TriplanCRM\CrmNextApp\Access::leadTab((string) ($item['query']['tab'] ?? 'groupTrip'))==='groupTrip') { $at=$i; break; }
                }
                if ($at===false) return false;
                array_splice($items,$at+1,0,$filter([CrmMenus::item('wishlists','Favoris clients','fa-regular fa-heart','url','/CRM/wishlists')]));
                return true;
            };
            foreach (['desktop','mobile'] as $surface) {
                if (CrmMenus::showsPage($result[$surface],'wishlists') || $afterWaitlist($result[$surface])) continue;
                foreach ($result[$surface] as &$group) if (!empty($group['children']) && $afterWaitlist($group['children'])) break;
                unset($group);
            }
        }
        // #830: accompagnateurs (and administrators) find « Terrain » first, after Accueil when it
        // leads the menu; staging only, with the field module on.
        if (\TriplanCRM\Support\Admin\CrmNextFieldApp::showsLink($user)) {
            foreach (['desktop','mobile'] as $surface) {
                if (CrmMenus::showsPage($result[$surface],'terrain')) continue;
                array_splice($result[$surface],($result[$surface][0]['page'] ?? '')==='home'?1:0,0,$filter([\TriplanCRM\Support\Admin\CrmNextFieldApp::menuItem()]));
            }
        }
        return $result;
    }
}
