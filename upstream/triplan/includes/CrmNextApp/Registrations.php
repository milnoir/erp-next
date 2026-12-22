<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Hooks;

/**
 * Triplan's registrations on the CRM Next PHP core (docs/crm-next-core.md), made once at plugin load
 * (triplan-crm.php, right after the autoloader) and by the PHPUnit bootstrap.
 */
final class Registrations
{
    private static bool $booted = false;

    public static function boot(): void
    {
        if (self::$booted) return;
        self::$booted = true;
        Shell::register();
        Hooks::provide('app.name', 'Triplan');
        // Comment attachments and private rich images live outside the web root (wp-config.php).
        Hooks::provide('storage.private_directory', static fn() => defined('TRIPLAN_PRIVATE_MEDIA_DIR') ? TRIPLAN_PRIVATE_MEDIA_DIR : null);
        Schema::register();
        Access::register();
        RecordActions::register();
        Presence::register();
        History::register();
        Rich::register();
        Media::register();
        Tasks::register();
        Comments::register();
        Menus::register();
        Users::register();
        Personal::register();
        Dashboards::register();
        Preferences::register();
        Marketing::register();
        \TriplanCRM\Messaging\Email\EmailOutageNotice::register();
        Hr::register();
        Contacts::register();
    }
}
