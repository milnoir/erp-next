<?php
namespace {{PHP_NAMESPACE}}\App;

use CrmNext\Core\Renderer\CrmNext;

/** Starts the CRM Next services and serves the CRM at /CRM/<page> through the core's renderer. */
final class Plugin
{
    /** Query variable of CRM pages (a fixed identifier of docs/crm-next-protocol.md). */
    public const PAGE_VAR = 'triplan_crm_page';

    /**
     * CRM Next PHP services, in Triplan CRM's boot order. A module's services start only when the module
     * was copied into includes/CrmNext/Modules/ (scripts/crm-next.mjs); core services are always there.
     */
    private const SERVICES = [
        \CrmNext\Core\History\HistoryRecorder::class,              // also starts HistoryAdmin
        \CrmNext\Modules\Contacts\ContactChannels::class,          // contacts: before RecordPresence, which reads
        \CrmNext\Modules\Contacts\CrmNextContacts::class,          // their presence.* hooks
        \CrmNext\Core\Presence\RecordPresence::class,
        \CrmNext\Modules\Tasks\Jobs\TaskCenter::class,
        \CrmNext\Modules\Tasks\TaskModule::class,                  // also starts TaskComments
        \CrmNext\Core\Access\CrmNextActionAccess::class,
        \CrmNext\Modules\Users\CrmNextUsers::class,
        \CrmNext\Modules\PersonalPages\CrmNextPersonal::class,     // also starts CrmAvatar
        \CrmNext\Modules\Dashboards\CrmNextDashboards::class,
        \CrmNext\Modules\Calendar\CrmNextCalendar::class,
        \CrmNext\Core\Preferences\CrmNextWorkspacePreferences::class,
        \CrmNext\Core\Preferences\CrmNextTablePreferences::class,
        \CrmNext\Modules\Media\CrmNextMedia::class,
        \CrmNext\Core\Auth\CrmLoginFlow::class,
        \CrmNext\Core\Access\UserAccessStatus::class,
        \CrmNext\Modules\Users\CrmUsers::class,
        \CrmNext\Modules\Menus\CrmMenus::class,
        \CrmNext\Core\Access\CrmAccess::class,
        \CrmNext\Modules\RichEditor\RichEndpoints::class,
        \CrmNext\Modules\PersonalPages\CrmProfile::class,
        \CrmNext\Modules\Users\CrmPassword::class,
    ];

    private static bool $booted = false;

    public static function boot(string $pluginFile): void
    {
        if (self::$booted) return;
        self::$booted = true;
        foreach (self::SERVICES as $service) {
            if (class_exists($service)) $service::boot();
        }
        add_action('init', [self::class, 'routes']);
        add_filter('query_vars', [self::class, 'queryVars']);
        // After the core's sign-in (priority 0) and page access (priority -25) checks.
        add_action('template_redirect', [self::class, 'render']);
        register_activation_hook($pluginFile, [self::class, 'activate']);
        register_deactivation_hook($pluginFile, 'flush_rewrite_rules');
    }

    public static function routes(): void
    {
        add_rewrite_rule('^CRM/?$', 'index.php?' . self::PAGE_VAR . '=home', 'top');
        add_rewrite_rule('^CRM/([^/]+)/?$', 'index.php?' . self::PAGE_VAR . '=$matches[1]', 'top');
    }

    public static function queryVars(array $vars): array
    {
        $vars[] = self::PAGE_VAR;
        return $vars;
    }

    public static function activate(): void
    {
        self::routes();
        flush_rewrite_rules();
    }

    public static function render(): void
    {
        $page = (string) get_query_var(self::PAGE_VAR);
        if ($page === '' || !CrmNext::available()) return;
        if (!preg_match('/\A[a-z0-9-]{1,80}\z/', $page)) {
            wp_die('Page introuvable.', '', ['response' => 404]);
        }
        show_admin_bar(false);
        CrmNext::render($page);
        exit;
    }
}
