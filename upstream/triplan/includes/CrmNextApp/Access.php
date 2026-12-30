<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Hooks;

/** Triplan's roles, page permissions and AJAX module map, registered on the CRM Next access core. */
final class Access
{
    private const GROUPS = [
        'organisation.accompagnateurs' => 'triplan_field_team',
        'lead-management.blacklist-requests' => 'triplan_blacklist_requests',
        'lead-management.unfinished-forms' => 'triplan_unfinished_forms_list',
        // « Suppressions de compte » (#1751): DeletionOffice keeps restarting and deleting for the administrators.
        'lead-management.account-deletions' => 'triplan_next_account_deletions',
        'configuration.menu-builder' => 'crm_menus_list crm_menus_save crm_menus_delete crm_menus_conflicts crm_menus_resolve',
        'configuration.users' => 'crm_list_users crm_update_user_role crm_invite_user crm_save_user_access crm_save_role crm_delete_role crm_user_password crm_archive_user',
        'configuration.emails' => 'triplan_next_emails triplan_email_outbox_query triplan_email_outbox_retry triplan_email_outbox_cancel triplan_email_message_body',
        'configuration.whatsapp' => 'triplan_driver_sharing_settings test_evaluation_whatsapp manage_whatsapp_templates whatsapp_log_recovery whatsapp_logs_datatable whatsapp_departure_calendar triplan_edition_groups',
        'configuration.lifecycle-workflows' => 'triplan_next_lifecycles save_crm_pipeline_config test_evaluation_automation',
        'configuration.evaluation-forms' => 'triplan_next_evaluation_forms save_whatsapp_evaluation_schedule save_whatsapp_evaluation_workflow save_evaluation_form save_evaluation_type_workflow',
        'configuration.finance' => 'save_crm_finance_config',
        'configuration.triplan-options' => 'triplan_next_triplan_options triplan_save_booking_advance_options triplan_save_google_reviews_options triplan_save_site_variables',
        'configuration.website-content' => 'triplan_next_website_content triplan_save_website_content triplan_reset_website_content_page triplan_upload_b2b_logo triplan_upload_website_image',
        'configuration.seo' => 'triplan_next_seo triplan_llms_regenerate triplan_ai_policy_save triplan_ai_stats',
        'developer-settings.api-keys' => 'triplan_next_api_keys triplan_save_api_keys triplan_test_payzone_connection',
        // « RH › Employés » (#1368): HrAccess also requires the « RH » action in every operation and download.
        'rh.employees' => 'triplan_next_employees triplan_hr_document',
        // « RH › Caisses » (#1373): CashOffice also checks the cash right in every operation.
        'rh.cash' => 'triplan_next_cash',
        // « RH › Paie des voyages » (#1371): HrAccess also requires the « RH » action hr.trip-pay in every operation.
        'rh.trip-pay' => 'triplan_next_trip_pay',
        // « RH › Relevés de paie » (#1372): HrAccess also requires the « RH » action hr.approve-pay in every operation.
        'rh.pay-statements' => 'triplan_next_pay_statements',
        'rh.payroll' => 'triplan_next_payroll',
        // « Docs » (#668): the list needs the page right; CrmNextDocs checks each guide's own docs.<slug> right.
        'docs' => 'triplan_next_docs',
        'lead-management.cold' => 'triplan_cold_leads_export triplan_cold_lead_unsubscribe',
        'configuration.notification-settings' => 'triplan_next_push_settings triplan_get_onesignal_user triplan_set_user_subscriptions triplan_remove_device triplan_send_test_push',
        'organisation.editions' => 'triplan_editions_bulk triplan_provider_drivers get_edition_team_members get_content_creators triplan_edition_table triplan_edition_history triplan_edition_table_context get_future_editions get_editions_by_date_range create_edition create_recurring_editions update_edition move_edition_staff_assignment delete_edition change_edition_date change_available_places change_editions_bulk get_leads_for_edition get_edition_rooming save_edition_rooming',
        'organisation.prestataires' => 'get_prestataires save_prestataire delete_prestataire prestataire_search_contacts triplan_prestataire_comments triplan_prestataire_file triplan_transport_price_grid',
        'organisation.destination' => 'triplan_save_destination_editor triplan_refresh_destination_editor_nonce triplan_destination_pdf_images update_destination_color crm_destination_visibility',
        'organisation.activities' => 'triplan_save_activity_organisation',
        'analytics.my-evaluations' => 'triplan_my_evaluations',
        'analytics.evaluations' => 'get_evaluations save_evaluation get_evaluations_CSAT get_accompagnateur_evaluations',
        'analytics.dashboard-lead' => 'leads_analytics_data get_leads_line_chart_data',
        'analytics.dashboard-behavior' => 'dashboard_behavior',
        'developer-settings.tracking-simulator' => 'tracking_diagnostics tracking_simulate',
        'developer-settings.booking-simulator' => 'run_booking_workflow_simulation',
        'developer-settings.ga4-loader' => 'triplan_ga4_loader',
        'developer-settings.meta-campaign-loader' => 'triplan_meta_campaign_loader',
        'developer-settings.cron-audit' => 'triplan_next_cron_audit run_scheduled_action_now',
        'developer-settings.design-system' => 'save_crm_design_tokens',
        'dry-recovery.client-duplicates' => 'data_recovery_client_duplicates',
        'dry-recovery.explicit-sources' => 'data_recovery_explicit_sources',
        'dry-recovery.imported-leads' => 'data_recovery_imported_leads',
    ];

    public static function register(): void
    {
        Hooks::add('roles.built_in', [
            'commercial'     => 'Commercial',
            'organisateur'   => 'Organisateur',
            'accompagnateur' => 'Accompagnateur',
            'content_creator' => 'Créateur de contenu',
        ]);
        Hooks::add('roles.delete_guard', [self::class, 'roleUsedByEditions']);
        Hooks::add('roles.delete_cleanup', [self::class, 'forgetEditionTeamRole'], [\CrmNext\Modules\Menus\CrmMenus::class, 'forgetRole'], [self::class, 'forgetMobileMenuRole']);
        // Customer roles must never acquire CRM access, even through stale saved settings.
        Hooks::add('access.never_admitted', 'email_validation', 'email_validation_success');
        Hooks::provide('access.menu_role', [self::class, 'menuRole']);
        Hooks::provide('access.permission_keys', [\TriplanCRM\Support\Admin\CrmMenu::class, 'permissions']);
        Hooks::provide('access.menu_tree', [\TriplanCRM\Support\Admin\CrmMenu::class, 'all']);
        Hooks::provide('access.default_permissions', [self::class, 'defaultPermissions']);
        // « Agenda » (organisation.agenda) follows the menus of the office roles since #1377 (menuRole() keeps it from the others).
        Hooks::add('access.admin_only', 'configuration.task-types', 'configuration.menu-builder');
        // « RH › Congés » (#1377): the reasons and the certificates are for administrators only, whatever a role's menu shows.
        Hooks::add('access.admin_only', 'rh.leave');
        Hooks::provide('access.page_permission', [self::class, 'pagePermission']);
        Hooks::provide('access.menu_page_permissions', [self::class, 'menuPagePermissions']);
        Hooks::provide('access.denied_path', [self::class, 'deniedPath']);
        Hooks::add('access.public_pages', 'profile-verify');
        Hooks::add('access.page_bypass', [self::class, 'evaluationLink']);
        Hooks::add('access.page_rule', [self::class, 'personalEdition']);
        // « Terrain » (#830) only lists the signed-in user's own trips, like « Mon calendrier ».
        Hooks::add('access.open_pages', 'calendar', 'team-evaluation', 'terrain');
        Hooks::provide('access.ajax_permissions', [self::class, 'ajaxPermissions']);
        Hooks::provide('access.object_permission', [self::class, 'objectPermission']);
        Hooks::provide('access.record_permission', [self::class, 'recordPermission']);
        Hooks::provide('access.record_permissions', [self::class, 'recordPermissions']);
        Hooks::add('access.record_fields', 'lead_id', 'lead_ids', 'contact_id', 'duplicate_id');
        Hooks::provide('access.record_targets', [self::class, 'recordTargets']);
    }

    /**
     * A role's access is what its menu links to; « Agenda » is for the office roles, whatever a shared menu shows (#1377, D-36),
     * and « RH › Matériel » for the organisers beside the administrators (#1587, D-64).
     */
    public static function menuRole(string $role): ?array
    {
        $access = \CrmNext\Modules\Menus\CrmMenus::roleAccess($role);
        if ($access && !in_array($role, \TriplanCRM\Hr\Leaves::officeRoles(), true)) $access['permissions'] = array_values(array_diff($access['permissions'], ['organisation.agenda']));
        if ($access && $role !== 'organisateur') $access['permissions'] = array_values(array_diff($access['permissions'], [\TriplanCRM\Hr\Equipment::PAGE]));
        return $access;
    }

    public static function leadTab(string $type): string
    {
        return ['grouptrip'=>'groupTrip','group_trip'=>'groupTrip','activity'=>'activities','activities'=>'activities','product'=>'products','products'=>'products','youvip'=>'youVIP','you_vip'=>'youVIP','teambuilding'=>'teamBuilding','team_building'=>'teamBuilding','cold'=>'cold'][strtolower($type)] ?? 'groupTrip';
    }

    public static function roleUsedByEditions(string $slug): void
    {
        if (get_posts(['post_type'=>'edition','post_status'=>'any','posts_per_page'=>1,'fields'=>'ids','meta_query'=>[['key'=>'edition_team_'.$slug,'value'=>['', 'a:0:{}', '0'], 'compare'=>'NOT IN']]])) throw new \InvalidArgumentException('Ce rôle est utilisé dans des éditions. Désactivez sa visibilité pour conserver l’historique.');
    }

    public static function forgetEditionTeamRole(string $slug): void
    {
        $team = (array)get_option(\TriplanCRM\Services\EditionTeamRoles::OPTION,[]); unset($team[$slug]); update_option(\TriplanCRM\Services\EditionTeamRoles::OPTION,$team,false);
    }

    public static function forgetMobileMenuRole(string $slug): void
    {
        $mobile = (array) get_option(\TriplanCRM\Support\Admin\CrmMobileMenu::OPTION, []);
        unset($mobile[$slug]);
        update_option(\TriplanCRM\Support\Admin\CrmMobileMenu::OPTION, $mobile, false);
    }

    /** Built-in roles' access while neither the saved access option nor the menu library defines them. */
    public static function defaultPermissions(string $role, array $keys): array
    {
        return array_filter($keys, static function ($key) use ($role) {
            $root = explode('.', $key)[0];
            if (in_array($root, ['analytics', 'docs'], true)) return true;
            if ($root === 'organisation' && !in_array($role,['accompagnateur','content_creator'],true)) return !in_array($key, ['organisation.travel-promotions', 'organisation.loyalty'], true);
            if ($root === 'dry-recovery') return $role === 'commercial';
            if ($root === 'lead-management') return $role === 'commercial';
            return $role === 'commercial' && in_array($key, ['configuration', 'configuration.emails'], true);
        });
    }

    /** Resolve linked record pages without consulting the current user's own grants. */
    public static function menuPagePermissions(string $page, array $query = []): array
    {
        if (in_array($page, ['contacts', 'crm-contacts'], true) && !empty($query['contact_id']) && empty($query['segment'])) {
            return self::recordPermissions((int) $query['contact_id']);
        }
        return array_filter([self::pagePermission($page, $query)]);
    }

    public static function pagePermission(string $page, array $query = []): string
    {
        // « Rôles » (#661) is the users page opened on its Rôles tab: the same configuration.users right, no key of its own.
        // « Bibliothèque FAQ » (#1210), « Points de départ » (#1859) and « Bibliothèque vidéos » (#1851) need the Destinations right, as in production (#1455).
        $page = ['fun-dashboard'=>'dashboard','fun-dashboard-v2'=>'dashboard','dashboard-marketing-costs'=>'dashboard-marketing','campaign-links'=>'dashboard-marketing','waitlist'=>'leads','wishlists'=>'leads','destination-edit'=>'destination','faq-library'=>'destination','departure-points'=>'destination','video-library'=>'destination','edition'=>'editions','pipelines'=>'lifecycle-workflows','crm-contacts'=>'contacts','lead'=>'leads','roles'=>'users'][$page] ?? $page;
        if ($page === 'leads') {
            $type = (string) ($query['tab'] ?? 'groupTrip');
            $id = (int) ($query['lead_id'] ?? $query['id'] ?? 0);
            if ($id && get_post_type($id) === 'lead') {
                $terms = wp_get_post_terms($id, 'item_type', ['fields' => 'slugs']);
                if (!is_wp_error($terms)) $type = (string) ($terms[0] ?? $type);
            }
            return 'lead-management.' . self::leadTab($type);
        }
        if ($page === 'contacts') {
            if (!empty($query['contact_id']) && empty($query['segment'])) {
                foreach (self::recordPermissions((int) $query['contact_id']) as $permission) if (CrmAccess::allows($permission)) return $permission;
            }
            return \TriplanCRM\Support\Contacts\ContactTypes::permission($query['segment'] ?? 'particulier');
        }
        if ($page === 'commerce') return 'commerce.commerce-' . (string) ($query['tab'] ?? 'overview');
        if ($page === 'docs') return isset($query['doc']) ? 'docs.' . $query['doc'] : 'docs';
        if (in_array($page, ['editions', 'activities', 'destination', 'travel-promotions', 'prestataires', 'agenda'], true)) return 'organisation.' . $page;
        return CrmAccess::treePermission($page);
    }

    public static function deniedPath(): string
    {
        return CrmAccess::allows('analytics.dashboard') ? '/CRM/dashboard?access_denied=1' : '/CRM/home?access_denied=1';
    }

    /** A valid personal link is its own credential; the page still checks the recipient (#889). */
    public static function evaluationLink(string $page): bool
    {
        return $page === 'team-evaluation' && \TriplanCRM\Services\TeamEvaluations::requestLinkRecipient();
    }

    /** A personal edition link (« Mon calendrier ») opens only an edition the user may read there. */
    public static function personalEdition(string $page): ?bool
    {
        if ($page !== 'edition' || ($_GET['personal'] ?? '') !== '1') return null;
        return \TriplanCRM\Services\CrmPersonalCalendar::canRead((int) ($_GET['edition_id'] ?? 0));
    }

    /** Null denotes an unrelated/public action. [] denotes personal CRM services. */
    public static function ajaxPermissions(string $action, array $request): ?array
    {
        if ($action === 'triplan_hr_payslip') return []; // Payslip::download(): one's own payslip, or anyone's with the payroll right.
        if ($action === 'tp_loyalty_manage') return []; // LoyaltyAdmin validates staff admission, contact/lead scopes and its nonce.
        if ($action === 'triplan_loyalty_register') return ['organisation.loyalty']; // The loyalty register (#652), read only.
        if (in_array($action, ['triplan_assignments','triplan_assignment_inbox','triplan_task_comments','triplan_task_comment_file'], true)) return []; // Task services enforce membership and exact-object permissions.
        // Each comment adapter checks the exact saved parent, including private downloads.
        if (in_array($action, ['triplan_contact_comments','triplan_edition_comments','triplan_business_comment_file','triplan_contact_comment_file','triplan_edition_comment_file'], true)) return [];
        if ($action === 'query-attachments' && isset($request['query']['crmRichScope'])) return [];
        if (in_array($action, ['triplan_rich_members','triplan_rich_profile','triplan_rich_image'], true)) return []; // Services check admission, scope and nonce.
        if ($action === 'triplan_team_evaluation_resend') return ['organisation.editions','analytics.team-evaluations'];
        if ($action === 'triplan_edition_team_planning') return ['organisation.editions'];
        // Leave (#1377): each operation checks the person or the administrator itself (Leaves); the certificate is administrators only.
        if ($action === 'triplan_next_leave') return [];
        if ($action === 'triplan_leave_certificate') return ['rh.leave'];
        // Equipment (#1587): Equipment checks the organiser, the administrator or the person in each operation and for the photo.
        if (in_array($action, ['triplan_next_equipment', 'triplan_equipment_photo'], true)) return [];
        // MarketingGate checks the exact right of each operation (settings, send or emergency stop).
        if ($action === 'triplan_marketing_settings') return ['marketing.marketing-settings', 'marketing.campaigns'];
        // Audiences (#963): reading needs the Audiences or Campagnes page; Audiences checks the « Préparer » right to change one.
        if ($action === 'triplan_marketing_audiences') return ['marketing.audiences', 'marketing.campaigns'];
        // WhatsApp templates (#966): reading Meta's templates changes nothing there, so either page may list and synchronise.
        if ($action === 'triplan_marketing_whatsapp_templates') return ['marketing.whatsapp-templates', 'marketing.campaigns'];
        // Campaigns (#968): Campaigns checks the prepare, approve and send rights of each operation.
        if ($action === 'triplan_marketing_campaigns') return ['marketing.campaigns'];
        // « Listes d’attente » (#989): the page's own right (group-trip leads); WaitlistPage keeps the alerts' settings to marketing managers.
        if ($action === 'triplan_waitlist') return [self::pagePermission('waitlist', [])];
        // The unified inbox (#977) and its received files; Inbox also keeps WhatsApp to administrators and sales.
        if (in_array($action, ['triplan_marketing_inbox', 'triplan_marketing_inbox_media'], true)) return ['marketing.inbox'];
        // The reputation of the sending sub-domains (#972): aggregate counts and public DNS only.
        if ($action === 'triplan_marketing_email_reputation') return ['marketing.marketing-emails'];
        // The request's own tab (YouVIP or Business); the service also requires edition creation rights.
        if ($action === 'triplan_private_trip_source') return self::recordPermissions(absint($request['lead_id'] ?? 0));
        if (in_array($action,['triplan_wa_group_read','triplan_wa_group_action','triplan_wa_group_organiser'],true)) return self::recordPermissions(absint($request['record_id'] ?? 0));
        if ($action === 'triplan_wa_group_message') return ['configuration.triplan-options'];
        if (in_array($action, ['upload_lead_bank_transfer_proof', 'get_lead_payment_link', 'get_lead_payzone_refunds', 'record_lead_payzone_refund', 'refresh_lead_payzone_refunds', 'search_payment_transfer_leads', 'transfer_lead_payment', 'search_lead_links', 'preview_lead_link', 'change_lead_link'], true)) {
            return self::ajaxPermissions('record_lead_payment_transaction', $request);
        }
        if ($action === 'triplan_team_evaluations') return ($request['operation'] ?? 'list') === 'submit' ? [] : ['analytics.team-evaluations'];
        if ($action === 'triplan_prestataire_applicability') return ['organisation.prestataires','organisation.destination','organisation.activities']; // The service also checks the requested surface.
        if ($action === 'triplan_navigation_memory' && ($request['scope'] ?? '') !== 'team') return null;
        if ($action === 'crm_trash_catalogue') return [self::objectPermission((string) ($request['kind'] ?? ''), $request)];
        // « Cycles de vie et workflows » (#664): the page's own operations need its right; JourneyPage also requires an
        // administrator. The lead panel's manual workflows (manual_*) keep the lead's right below.
        if ($action === 'triplan_journey' && !str_starts_with((string) ($request['operation'] ?? ''), 'manual_')) return ['configuration.lifecycle-workflows'];
        foreach (self::GROUPS as $permission => $actions) if (in_array($action, explode(' ', $actions), true)) return [$permission];
        if (in_array($action, ['crm_personal_editions', 'crm_profile_request', 'crm_profile_cancel', 'crm_profile_confirm_phone', 'set_user_prefs', 'triplan_navigation_memory', 'get_crm_user_tasks', 'retry_crm_user_task'], true)) return [];
        if (str_starts_with($action, 'data_recovery_')) return ['developer-settings.data-recovery'];
        if (str_starts_with($action, 'dashboard_sales_')) return ['analytics.dashboard-sales'];
        // Pause, resume and budget of a Meta campaign (#1602): CampaignControls also keeps them to administrators.
        if ($action === 'triplan_campaign_controls' || preg_match('/^dashboard_(ad_|meta_|visits_|cpl|marketing_)/', $action)) return ['analytics.dashboard-marketing'];
        if (str_starts_with($action, 'dashboard_leads_')) return ['analytics.dashboard-lead'];
        if (str_contains($action, 'travel_promotion')) return ['organisation.travel-promotions'];
        if (str_starts_with($action, 'triplan_seo_')) return ['configuration.seo'];
        if (str_starts_with($action, 'triplan_commerce_')) {
            $part = substr($action, strlen('triplan_commerce_'));
            if ($part === 'dashboard') return ['commerce.commerce-overview','commerce.commerce-catalog','commerce.commerce-stock','commerce.commerce-discounts','commerce.commerce-settings'];
            return ['commerce.commerce-' . (str_starts_with($part, 'product') ? 'catalog' : (str_starts_with($part, 'stock') ? 'stock' : (str_starts_with($part, 'discount') ? 'discounts' : 'settings')))];
        }
        if (in_array($action, ['triplan_create_object', 'triplan_creation_lookup', 'triplan_creation_panel', 'triplan_creation_source'], true)) {
            if (($request['type'] ?? '') === 'contact') return ['lead-management.contacts.contacts-particulier','lead-management.contacts.contacts-entreprise','organisation.prestataires'];
            if ($action !== 'triplan_create_object' && ($request['type'] ?? '') === 'lead') return ['lead-management.groupTrip','lead-management.activities','lead-management.products','lead-management.youVIP','lead-management.teamBuilding'];
            $input = isset($request['payload']) && is_string($request['payload']) ? json_decode(wp_unslash($request['payload']), true) : [];
            return [self::objectPermission((string) ($request['type'] ?? ''), (is_array($input) ? $input : []) + $request)];
        }
        if (in_array($action, ['get_accompagnateurs', 'get_transports', 'get_hebergements', 'get_guides'], true)) return ['organisation.editions', 'organisation.prestataires'];
        if (in_array($action, ['get_short_titles','get_edition_dates','get_activity_short_titles','get_activities_express','get_activity_options','get_destination_departs'], true)) return ['organisation.destination','organisation.activities','organisation.editions','lead-management.groupTrip','lead-management.activities','lead-management.teamBuilding','lead-management.youVIP'];
        if (in_array($action, ['get_contacts','get_contacts_pipeline_counts','get_contact_city_options','get_single_contact','get_single_contact_tables','save_contact','delete_contact','restore_contact','merge_contact_duplicate','unlink_contact_duplicate','remove_contact_duplicate'], true)) {
            if (!in_array($action, ['get_contacts','get_contacts_pipeline_counts','get_contact_city_options'], true)
                && !empty($request['contact_id'])) return self::recordPermissions((int) $request['contact_id']);
            return [\TriplanCRM\Support\Contacts\ContactTypes::permission($request['contact_type'] ?? 'particulier')];
        }
        if (in_array($action, ['get_leads','get_single_lead','get_lead_utm_source_options','get_lead_departure_options','get_lead_departure_calendar','get_lead_custom_option_fields','save_lead','save_activity_lead','delete_lead','handle_leads','handle_activity_leads','get_leads_from_same_edition','resend_lead_email','resend_lead_whatsapp','get_email_logs_panel','get_lead_transactions','get_lead_whatsapp_history','record_lead_payment_transaction','set_manual_seat_block','delete_lead_payment_transaction','review_bank_transfer_payment','change_lead_status','change_lead_paied','send_paiment_email','generate_invoice','change_lead_edition','change_lead_edition_bulk','send_lead_mail','recover_google_sheet_row','recover_google_sheet_rows','get_google_sheet_recovery_progress','queue_lead_trash_job','process_lead_trash_job','get_lead_trash_job','triplan_business_comments','triplan_journey','triplan_next_trip_link'], true)) {
            if (in_array($action, ['handle_leads','handle_activity_leads'], true)) return ['developer-settings.data-recovery'];
            $type = (string) ($request['lead_type'] ?? $request['item_type'] ?? ($action === 'save_activity_lead' ? 'activity' : ($action === 'triplan_business_comments' ? 'team_building' : 'group_trip')));
            $id = (int) ($request['lead_id'] ?? 0);
            return [$id ? self::recordPermission($id) : 'lead-management.' . self::leadTab($type)];
        }
        // Polling is a shared CRM service, not access to the history administration page.
        // The handler still checks role/nonce, and booking projections check each record's module.
        if ($action === 'triplan_record_presence' && ($request['operation'] ?? 'poll') === 'poll') return [];
        // A message's steps (#962): the record whose « Messages » card is open; the handler checks the message is its own.
        if ($action === 'triplan_message_events') return self::recordPermissions((int) ($request['record_id'] ?? 0));
        // Who receives a shared address's messages (#961): the contact's own access; the handler checks the role.
        if ($action === 'triplan_contact_identity') return self::recordPermissions((int) ($request['contact_id'] ?? 0));
        if ($action === 'triplan_record_presence' || $action === 'triplan_object_history') {
            $id = (int) ($request['object_id'] ?? $request['id'] ?? 0);
            return $id ? self::recordPermissions($id) : ['developer-settings.object-history'];
        }
        return null;
    }

    public static function objectPermission(string $type, array $request = []): string
    {
        if ($type === 'task') return 'organisation.tasks';
        if ($type === 'lead') return 'lead-management.' . self::leadTab((string) ($request['kind'] ?? 'group_trip'));
        return ['contact'=>'lead-management.contacts.contacts-particulier','edition'=>'organisation.editions','destination'=>'organisation.destination','activity'=>'organisation.activities','activite'=>'organisation.activities','prestataire'=>'organisation.prestataires','evaluation'=>'analytics.evaluations','promo'=>'organisation.travel-promotions','code_promo'=>'organisation.travel-promotions'][$type] ?? '';
    }

    public static function recordPermission(int $id): string
    {
        $type = get_post_type($id);
        if ($type === 'lead') {
            $terms = wp_get_post_terms($id, 'item_type', ['fields' => 'slugs']);
            return !is_wp_error($terms) ? 'lead-management.' . self::leadTab((string) ($terms[0] ?? 'group_trip')) : '';
        }
        if ($type === 'contact') return 'lead-management.contacts.contacts-' . (get_post_meta($id, 'contact_type', true) === 'entreprise' ? 'entreprise' : 'particulier');
        return self::objectPermission((string) $type);
    }

    public static function recordPermissions(int $id): array
    {
        if (get_post_type($id) !== 'contact') return [self::recordPermission($id)];
        return array_map(static fn($type) => $type === 'prestataire' ? 'organisation.prestataires' : 'lead-management.contacts.contacts-' . $type,
            \TriplanCRM\Support\Contacts\ContactTypes::get($id));
    }

    /** Records reached by these actions without naming them in a record field (selection, history version). */
    public static function recordTargets(string $action, array $request): array
    {
        if (!in_array($action, ['change_lead_edition_bulk', 'change_lead_status', 'delete_lead', 'triplan_object_history'], true)) return [];
        return \TriplanCRM\Collaboration\RecordPresence::targetIds($action, $request);
    }
}
