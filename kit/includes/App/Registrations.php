<?php
namespace {{PHP_NAMESPACE}}\App;

use CrmNext\Core\Hooks;

/**
 * The project's registrations on the CRM Next PHP core (docs/crm-next-core.md, « PHP hooks »), made once
 * at plugin load ({{PLUGIN_MAIN_FILE}}, right after the autoloader) and by the PHPUnit bootstrap.
 * Without a hook the core keeps its neutral fallback.
 */
final class Registrations
{
    private static bool $booted = false;

    public static function boot(): void
    {
        if (self::$booted) return;
        self::$booted = true;
        Hooks::provide('app.name', Shell::NAME);
        // The plugin folder that holds includes/CrmNext/ and assets/crm-next/.
        Hooks::provide('app.root', static fn() => [
            'path' => dirname(__DIR__, 2) . '/',
            'url' => plugin_dir_url(dirname(__DIR__, 2) . '/{{PLUGIN_MAIN_FILE}}'),
        ]);
        // Comment attachments and private rich images live outside the web root (constant in wp-config.php).
        Hooks::provide('storage.private_directory', static fn() => defined('CRM_PRIVATE_DIRECTORY') ? (string) CRM_PRIVATE_DIRECTORY : null);
        Shell::register();
        Access::register();
        Navigation::register();
        Modules::register();
    }
}
