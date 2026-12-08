<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;

/**
 * The neutral application of the portable crm-next suite (#1096). It provides only a name and the folder that
 * holds the core, so every other PHP hook keeps the core's own fallback (docs/crm-next-core.md#php-hooks).
 */
final class TestRegistration
{
    public const NAME = 'CRM Next test application';
    public const URL = 'https://crm-next.test/wp-content/plugins/crm-next/';

    public static function register(): void
    {
        Hooks::provide('app.name', self::NAME);
        Hooks::provide('app.root', static fn(): array => ['path' => self::path(), 'url' => self::URL]);
    }

    /** The checkout that holds includes/CrmNext/ and assets/crm-next/, with a trailing slash. */
    public static function path(): string
    {
        return dirname(__DIR__, 3) . '/';
    }
}
