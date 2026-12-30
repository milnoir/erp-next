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
    /** Triplan's route query values, passed to the page after the core's own (CrmNext::QUERY_KEYS). */
    private const QUERY_KEYS = ['segment', 'lead_id', 'edition_id', 'destination_id', 'activity_id', 'provider_id', 'evaluation_id', 'promotion_id', 'product_id', 'personal', 'audience', 'group', 'scope_type', 'scope_key', 'layout', 'wa_excel', 'page_tab', 'type', 'month', 'annee', 'leave_id', 'equipment_id', 'deletion_id'];
    private const TITLES = ['leads'=>'Leads', 'lead'=>'Lead', 'editions'=>'Éditions', 'edition'=>'Édition', 'destination'=>'Destinations', 'destination-edit'=>'Destination', 'destination-form'=>'Formulaires de réservation', 'activities'=>'Activités', 'menu-builder'=>'Menus', 'contacts'=>'Contacts', 'crm-contacts'=>'Contacts', 'dashboard'=>'Tableaux de bord', 'dashboard-lead'=>'Dashboard Leads', 'dashboard-sales'=>'Dashboard Ventes', 'dashboard-marketing'=>'Dashboard Marketing', 'home'=>'Accueil', 'profile'=>'Mon profil', 'calendar'=>'Mon calendrier', 'terrain'=>'Terrain', 'team-evaluation'=>'Évaluation équipe', 'tasks'=>'Tâches', 'task-types'=>'Types de tâches', 'roles'=>'Rôles', 'blacklist-requests'=>'Demandes de blacklist', 'account-deletions'=>'Suppressions de compte', 'client-duplicates'=>'Doublons clients', 'team-evaluations'=>'Évaluations équipe', 'my-evaluations'=>'Mes évaluations', 'loyalty'=>'Fidélité', 'travel-promotions'=>'Codes promo', 'commerce'=>'Boutique', 'emails'=>'Emails', 'whatsapp'=>'WhatsApp', 'website-content'=>'Contenu du site', 'seo'=>'SEO', 'ga4-loader'=>'Google Analytics 4', 'meta-campaign-loader'=>'Chargeur de campagnes Meta', 'tracking-simulator'=>'Simulateur de tracking', 'evaluation-forms'=>'Formulaires d’évaluation', 'lifecycle-workflows'=>'Cycles de vie et workflows', 'notification-settings'=>'Notifications push', 'api-keys'=>'Clés API', 'cron-audit'=>'Tâches planifiées', 'explicit-sources'=>'Sources explicites', 'data-recovery'=>'Migrations & corrections techniques', 'triplan-options'=>'Options Triplan', 'finance'=>'Finance', 'object-history'=>'Historique des fiches', 'docs'=>'Docs', 'dashboard-marketing-costs'=>'Coûts & publicités'];

    public static function register(): void
    {
        // CRM Next runs only on staging (v2 stays on staging).
        Hooks::provide('next.available', [self::class, 'available']);
        Hooks::provide('app.root', static fn() => ['path' => TRIPLAN_CRM_PATH, 'url' => TRIPLAN_CRM_URL]);
        Hooks::provide('app.logger', static function (string $channel, array $data): void {
            if (function_exists('triplan_logger_write')) triplan_logger_write($channel, $data);
        });
        Hooks::provide('assets.version', static fn(string $file) => function_exists('triplan_asset_version') ? triplan_asset_version($file) : (is_file(TRIPLAN_CRM_PATH . $file) ? filemtime(TRIPLAN_CRM_PATH . $file) : 0));
        Hooks::provide('renderer.brand', ['title' => 'Triplan CRM · Staging', 'name' => 'triplan.', 'homeLabel' => 'Triplan, accueil du CRM', 'team' => 'Triplan Team', 'teamInitial' => 'T', 'space' => 'Espace commercial', 'environment' => 'Staging · Reconstruction', 'stylesheet' => 'triplan.css', 'icon' => 'assets/triplan-icon.png']);
        Hooks::provide('renderer.query_keys', self::QUERY_KEYS);
        Hooks::add('renderer.titles', self::TITLES);
        Hooks::add('renderer.route_rule', [self::class, 'personalEdition']);
        Hooks::add('renderer.pages', [self::class, 'classicPages']);
        Hooks::add('renderer.route', [self::class, 'route']);
        Hooks::add('renderer.config', [self::class, 'config']);
        // After the page guard (-25), before the page renders (10).
        add_action('template_redirect', [self::class, 'redirectMovedPage'], 0);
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

    /** Classic addresses whose screen lives inside another CRM Next page (#1455). */
    private const MOVED_PAGES = [
        // « Bibliothèque FAQ » (#1210) is « Questions globales » in the destination editor (#580).
        'faq-library' => 'destination',
        // « Points de départ » (#1859) is « Lieux de départ » there.
        'departure-points' => 'destination',
        // « Bibliothèque vidéos » (#1851) is a dialog of the Destinations list and of the destination record.
        'video-library' => 'destination',
    ];

    /** The CRM Next page a moved classic address opens, or null: without CRM Next the classic page serves it. */
    public static function movedPage(string $page): ?string
    {
        return self::available() ? (self::MOVED_PAGES[$page] ?? null) : null;
    }

    public static function redirectMovedPage(): void
    {
        $target = self::movedPage((string) get_query_var('triplan_crm_page'));
        if ($target === null) return;
        wp_safe_redirect(home_url('/CRM/' . $target));
        exit;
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
        // « Docs » (#668): an open guide is titled by its own name; the page already checked its docs.<slug> right.
        if ($route['page'] === 'docs' && ($guide = \TriplanCRM\Support\Docs\DocsRegistry::get(sanitize_key((string) ($route['query']['doc'] ?? ''))))) {
            $route['title'] = $guide['title'];
        }
        return $route;
    }

    /** « Migrations & corrections techniques » (#668): whether the administrator-only accommodation backfill is shown. */
    public static function dataRecovery(): array
    {
        return ['admin' => current_user_can('manage_options')];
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
            // « Boutique » (#654): the classic page's own nonce and the tabs this person may open, on that page only.
            'commerce' => $config['route']['page'] === 'commerce' ? self::commerce() : null,
            // « Emails » (#657): the classic switch of automatic emails, on that page only; the page reads it again with the outbox.
            'emails' => $config['route']['page'] === 'emails' ? ['enabled' => \TriplanCRM\Classes\EmailDeliveryService::isSystemEnabled()] : null,
            // « WhatsApp » (#658): the journal's filter choices and the Excel filter of the address, on that page only.
            'whatsapp' => $config['route']['page'] === 'whatsapp' ? self::whatsapp((string) ($config['route']['query']['wa_excel'] ?? '')) : null,
            // « Coûts & publicités » (#651): administrators edit the dollar cost and the spend, as on the classic page;
            // the returns read the same destinations as the dashboards. The actions check each right again.
            'adCosts' => $config['route']['page'] === 'dashboard-marketing-costs'
                ? ['canEdit' => Permissions::currentUserHasAnyRole(['administrator']), 'destinations' => Dashboards::destinations('marketing')] : null,
            // « Google Analytics 4 » and « Chargeur de campagnes Meta » (#666 part 2): the classic actions' own nonces, on their
            // page only and only for the administrators the classic pages admit; the actions check both again.
            'ga4Loader' => $config['route']['page'] === 'ga4-loader' ? self::ga4Loader() : null,
            'metaLoader' => $config['route']['page'] === 'meta-campaign-loader' ? self::metaLoader() : null,
            // « Migrations & corrections techniques » (#668): the classic page shows the accommodation backfill to administrators
            // only; every tool's action checks the administrator right again.
            'dataRecovery' => $config['route']['page'] === 'data-recovery' ? self::dataRecovery() : null,
            // « Finance » (#662): the rows are `finance` above; only administrators save, as save_crm_finance_config checks again.
            'financeEditor' => $config['route']['page'] === 'finance' ? self::financeEditor() : null,
            // « Historique des fiches » (#668): what the classic page renders itself, on that page only. The action keeps its own
            // administrator check; the page shows nothing else to others (`canViewRevisions`).
            'objectHistory' => $config['route']['page'] === 'object-history' ? self::objectHistory() : null,
        ];
    }

    /** « Historique des fiches » (#668): the record types of the type filter and the capture failure flag, as the classic page reads them. */
    public static function objectHistory(): array
    {
        return ['types' => (object) \CrmNext\Core\History\ObjectSnapshot::types(), 'captureError' => (bool) get_option('triplan_object_history_error')];
    }

    /** « Finance » (#662): whether save_crm_finance_config admits this person (the administrator role, as the action checks). */
    public static function financeEditor(): array
    {
        return ['canEdit' => in_array('administrator', (array) wp_get_current_user()->roles, true)];
    }

    /** The classic GA4 loader's nonce and yesterday in the property's time zone (admin/pages/ga4-loader.php). */
    public static function ga4Loader(): ?array
    {
        if (!current_user_can('manage_options') || !CrmAccess::allows(\TriplanCRM\Analytics\Ga4Config::PERMISSION)) return null;
        return ['nonce' => wp_create_nonce(\TriplanCRM\Analytics\Ga4Loader::ACTION),
            'yesterday' => (new \DateTimeImmutable(\TriplanCRM\Analytics\Ga4Config::today()))->modify('-1 day')->format('Y-m-d')];
    }

    /** The classic Meta campaign loader's nonce and the Meta tab of the API keys (admin/pages/meta-campaign-loader.php). */
    public static function metaLoader(): ?array
    {
        if (!current_user_can('manage_options') || !CrmAccess::allows(\TriplanCRM\Analytics\MetaCampaignLoader::PERMISSION)) return null;
        return ['nonce' => wp_create_nonce(\TriplanCRM\Analytics\MetaCampaignLoader::ACTION), 'keysUrl' => home_url('/CRM/api-keys?tab=meta')];
    }

    /** The classic Boutique's tabs and nonce (admin/pages/commerce.php): its AJAX actions check that nonce again. */
    public static function commerce(): array
    {
        $tabs = array_values(array_filter(['overview', 'catalog', 'stock', 'discounts', 'settings'], static fn($tab) => CrmAccess::allows('commerce.commerce-' . $tab)));
        return ['nonce' => wp_create_nonce(\TriplanCRM\Commerce\CommerceAdminAjax::NONCE_ACTION), 'tabs' => $tabs];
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

    /**
     * « WhatsApp » (#658): what the classic page reads before its journal, the filter choices (every value found in
     * the journal) and each edition's departure day; an Excel filter of the address (?wa_excel=) is checked as there:
     * one expired, or another account's, is refused and never widens the journal. « Modèles » (part 3) reads the CRM
     * template library as the classic section does (WhatsAppTemplateCatalog::payload(), its revision included), the CRM
     * data a variable can take, and the edition groups' invitation template for those the classic page shows it to.
     * « Test d’envoi » (part 4) says, as the classic card, whether Meta's sending keys are set and links the booking
     * simulator where it runs.
     */
    private static function whatsapp(string $token): array
    {
        $excel = null;
        if ($token !== '') {
            try {
                $filter = \TriplanCRM\Support\Recovery\WhatsAppLogRecovery::excel($token);
                $excel = ['token' => $token, 'label' => $filter['filename'] . ' · ' . count($filter['ids']) . ' IDs uniques'];
            } catch (\InvalidArgumentException $exception) { /* The journal's own request says why (WhatsAppLogRecovery::filters). */ }
        }
        $catalog = \TriplanCRM\Integrations\WhatsApp\WhatsAppTemplateCatalog::class;
        $library = $catalog::payload();
        $library['templates'] = (object) $library['templates'];
        $groups = \TriplanCRM\Messaging\EditionGroups\Admin::allowed()
            ? ['approved' => \TriplanCRM\Messaging\EditionGroups\ManualSettings::approved('customer'), 'inviteUrl' => home_url('/') . '?tp_wa_invite={{1}}'] : null;
        return ['facets' => \TriplanCRM\Classes\WhatsAppLogStore::filterFacets(),
            'departureDates' => (object) \TriplanCRM\Classes\WhatsAppLogStore::editionDepartureDates(), 'excel' => $excel,
            'library' => $library, 'sources' => $catalog::SOURCES, 'groups' => $groups,
            'test' => ['configured' => \TriplanCRM\Support\ApiKeys::effective('META_WHATSAPP_PHONE_NUMBER_ID') !== ''
                && (\TriplanCRM\Support\ApiKeys::effective('META_WHATSAPP_ACCESS_TOKEN') !== '' || \TriplanCRM\Support\ApiKeys::effective('META_ACCESS_TOKEN') !== ''),
                'simulator' => \TriplanCRM\Classes\BookingWorkflowSimulator::isAvailable()]];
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
