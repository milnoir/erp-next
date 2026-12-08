<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Hooks;
use TriplanCRM\Support\Admin\{CrmNextCreation, CrmNextFieldApp, TeamRoutes};
use TriplanCRM\Support\Pipelines\CrmPipelineConfig;
use TriplanCRM\Support\Permissions;

/**
 * Triplan's parts of the CRM Next page and sign-in (CrmNext\Core\Renderer\CrmNext, CrmNext\Core\Auth\CrmLoginFlow):
 * staging only, the plugin folder, brand, page titles, lead pipelines, finance, contacts, the field app, the
 * interface language defaults and the team.triplan.ma address.
 */
final class Shell
{
    /** Route query values passed to the page, in this order. */
    private const QUERY_KEYS = ['tab', 'segment', 'view', 'doc', 'id', 'lead_id', 'contact_id', 'edition_id', 'destination_id', 'activity_id', 'provider_id', 'evaluation_id', 'user_id', 'role_id', 'task_id', 'type_id', 'personal', 'preview', 'access_denied'];
    private const TITLES = ['leads'=>'Leads', 'lead'=>'Lead', 'editions'=>'Éditions', 'edition'=>'Édition', 'destination'=>'Destinations', 'destination-edit'=>'Destination', 'destination-form'=>'Formulaires de réservation', 'activities'=>'Activités', 'menu-builder'=>'Menus', 'contacts'=>'Contacts', 'crm-contacts'=>'Contacts', 'dashboard'=>'Tableaux de bord', 'dashboard-lead'=>'Dashboard Leads', 'dashboard-sales'=>'Dashboard Ventes', 'dashboard-marketing'=>'Dashboard Marketing', 'home'=>'Accueil', 'profile'=>'Mon profil', 'calendar'=>'Mon calendrier', 'terrain'=>'Terrain', 'team-evaluation'=>'Évaluation équipe', 'tasks'=>'Tâches', 'task-types'=>'Types de tâches', 'blacklist-requests'=>'Demandes de blacklist', 'client-duplicates'=>'Doublons clients'];

    public static function register(): void
    {
        // CRM Next runs only on staging (v2 stays on staging).
        Hooks::provide('next.available', [self::class, 'available']);
        Hooks::provide('app.root', static fn() => ['path' => TRIPLAN_CRM_PATH, 'url' => TRIPLAN_CRM_URL]);
        Hooks::provide('app.logger', static function (string $channel, array $data): void {
            if (function_exists('triplan_logger_write')) triplan_logger_write($channel, $data);
        });
        Hooks::provide('assets.version', static fn(string $file) => function_exists('triplan_asset_version') ? triplan_asset_version($file) : (is_file(TRIPLAN_CRM_PATH . $file) ? filemtime(TRIPLAN_CRM_PATH . $file) : 0));
        Hooks::provide('renderer.brand', ['title' => 'Triplan CRM · Staging', 'name' => 'triplan.', 'homeLabel' => 'Triplan, accueil du CRM', 'team' => 'Triplan Team', 'teamInitial' => 'T', 'space' => 'Espace commercial', 'environment' => 'Staging · Reconstruction']);
        Hooks::provide('renderer.query_keys', self::QUERY_KEYS);
        Hooks::add('renderer.titles', self::TITLES);
        Hooks::add('renderer.route_rule', [self::class, 'personalEdition']);
        Hooks::add('renderer.pages', [self::class, 'classicPages']);
        Hooks::add('renderer.route', [self::class, 'route']);
        Hooks::add('renderer.config', [self::class, 'config']);
        // Interface language (#1047): French only, amounts in dirhams, Moroccan public holidays on calendars.
        Hooks::provide('i18n.defaults', ['currency' => 'MAD', 'holidays' => ['morocco']]);
        Hooks::provide('navigation.landing', [\TriplanCRM\Support\NavigationMemory::class, 'teamLanding']);
        Hooks::provide('signin.google_client_id', static fn() => \TriplanCRM\Support\ApiKeys::effective('TRIPLAN_GOOGLE_CLIENT_ID'));
        // team.triplan.ma serves the CRM at the site root in production.
        Hooks::provide('signin.alternate_login', static fn(string $path): bool => TeamRoutes::isTeamHost() && TeamRoutes::pageForPath($path) === 'login');
        Hooks::provide('signin.alternate_url', static fn(string $host, string $path): bool => TeamRoutes::isProduction() && $host === TeamRoutes::HOST && TeamRoutes::pageForPath($path) !== '');
    }

    /** A request Host header, UI cookie or production URL filter cannot opt in. */
    public static function available(): bool
    {
        $site = parse_url((string) get_option('home', ''));
        return is_array($site)
            && strtolower((string) ($site['host'] ?? '')) === 'staging.triplan.ma'
            && trim((string) ($site['path'] ?? ''), '/') === '';
    }

    /** A personal edition link (`/CRM/edition?personal=1`) opens for the assigned team only. */
    public static function personalEdition(string $page, array $query): ?bool
    {
        if ($page !== 'edition' || ($query['personal'] ?? '') !== '1') return null;
        return \TriplanCRM\Services\CrmPersonalCalendar::canRead((int) ($query['edition_id'] ?? 0));
    }

    /** Classic CRM pages the user may open even without a menu entry. */
    public static function classicPages(): array
    {
        $pages = [];
        foreach (glob(TRIPLAN_CRM_PATH . 'public/pages/*.php') as $file) {
            $candidate = basename($file, '.php');
            $permission = CrmAccess::pagePermission($candidate, []);
            if ($permission !== '' && CrmAccess::allows($permission)) $pages[] = $candidate;
        }
        return $pages;
    }

    /** The lead pipeline of the route, and the contact segment with its title. */
    public static function route(array $route, string $permission): array
    {
        $route['pipeline'] = Access::leadTab((string) ($route['query']['tab'] ?? 'groupTrip'));
        // A linked lead's actual item type already determined its admission permission.
        if (in_array($route['page'], ['leads', 'lead'], true) && str_starts_with($permission, 'lead-management.')) {
            $route['pipeline'] = substr($permission, strlen('lead-management.'));
        }
        // Contact lists are per segment (#636); a record link without one uses its first permitted type, as the classic page.
        if (in_array($route['page'], ['contacts', 'crm-contacts'], true)) {
            $route['query']['segment'] = self::contactSegment($route['query']);
            $route['title'] = ['particulier'=>'Contacts B2C', 'entreprise'=>'Contacts B2B', 'prestataire'=>'Contacts prestataires'][$route['query']['segment']];
        }
        return $route;
    }

    /** Triplan's keys of TriplanNextConfig. */
    public static function config(array $config): array
    {
        $pipeline = $config['route']['pipeline'];
        return [
            // « Mes tâches » follows TaskCenter's own role rule; the bell is for every CRM user (#624).
            'taskCenter' => \CrmNext\Modules\Tasks\Jobs\TaskCenter::actor() > 0,
            'finance' => \TriplanCRM\Support\Options\CrmFinanceConfig::exportForJs(),
            'cancelationReasons' => CrmPipelineConfig::getCancelationReasons($pipeline),
            // Shop orders have their own statuses (« Livrés » fulfils the stock), as in the classic panel (#627).
            'leadStatuses' => ['product' => [
                'editor' => CrmPipelineConfig::getSelectableStatuses('product'),
                'filters' => CrmPipelineConfig::getFilterStatuses('product'),
            ]],
            // Bulk status changes (#630) offer the pipeline's enabled statuses, as the classic selection bar.
            'bulkStatuses' => self::bulkStatuses($pipeline),
            'canManageRecords' => Permissions::currentUserHasAnyRole(['administrator', 'commercial']),
            'canEditEditions' => CrmAccess::allows('organisation.editions') && Permissions::currentUserHasAnyRole(['administrator', 'organisateur', 'commercial']),
            'creationTypes' => CrmNextCreation::types(),
            'phoneCountries' => array_map(static fn($row) => ['code'=>$row['code'], 'country'=>$row['country'], 'label'=>$row['country'].' ('.$row['code'].')'], \TriplanCRM\Website\Forms\PhoneCountryCatalog::all()),
            'canCreateEditions' => \TriplanCRM\Services\Creation\CreationService::canCreate('edition'),
            'canDeleteEditions' => CrmAccess::allows('organisation.editions') && Permissions::currentUserHasAnyRole(['administrator', 'organisateur']),
            'account' => $config['account'] + ['calendarUrl' => home_url('/CRM/calendar')],
            // Field app (#830): REST address and nonce, only on its own page.
            'fieldApp' => $config['route']['page'] === CrmNextFieldApp::PAGE ? CrmNextFieldApp::config() : null,
            // Edition « Programme terrain » block (#832), with the field module on.
            'fieldProgramme' => CrmNextFieldApp::available(),
        ];
    }

    private static function contactSegment(array $query): string
    {
        $types = \TriplanCRM\Support\Contacts\ContactTypes::class;
        if (!empty($query['segment'])) return $types::normalize($query['segment']);
        $id = (int) ($query['contact_id'] ?? 0);
        $candidates = $id && get_post_type($id) === 'contact' ? $types::get($id) : array_keys($types::CHOICES);
        foreach ($candidates as $type) {
            if (CrmAccess::allows($types::permission($type))) return $type;
        }
        return 'particulier';
    }

    /** @return list<array{slug:string,label:string}> */
    private static function bulkStatuses(string $tab): array
    {
        $key = ['groupTrip' => 'groupTrip', 'activities' => 'activity', 'products' => 'product', 'youVIP' => 'youVIP', 'teamBuilding' => 'teamBuilding'][$tab] ?? '';
        if ($key === '') return [];
        $rows = array_filter(CrmPipelineConfig::getFilterStatuses($key), static fn($row) => $row['slug'] !== 'trash');
        return array_values(array_map(static fn($row) => ['slug' => (string) $row['slug'], 'label' => (string) $row['label']], $rows));
    }
}
