<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Core\I18n\CrmNextLocale;
use PHPUnit\Framework\TestCase;

/**
 * Base case of the portable crm-next suite (#1096). Each test sees the core with only the neutral
 * TestRegistration, whatever the application registered at bootstrap, and gives the application's
 * registrations back afterwards, so the suite runs under the generic bootstrap alone or an application's.
 */
abstract class CrmNextTestCase extends TestCase
{
    private const HOOK_STORES = ['values', 'lists'];
    /** @var array<string,array> */
    private array $savedHooks = [];

    protected function setUp(): void
    {
        parent::setUp();
        foreach (self::HOOK_STORES as $store) {
            $property = new \ReflectionProperty(Hooks::class, $store);
            $this->savedHooks[$store] = $property->getValue();
            $property->setValue(null, []);
        }
        wp_reset_stubs();
        CrmNextLocale::reset();
        TestRegistration::register();
    }

    protected function tearDown(): void
    {
        foreach ($this->savedHooks as $store => $value) (new \ReflectionProperty(Hooks::class, $store))->setValue(null, $value);
        $this->savedHooks = [];
        CrmNextLocale::reset();
        wp_reset_stubs();
        parent::tearDown();
    }

    /** Clears every hook, the test registration's too, to read the core's bare fallbacks. */
    protected function withoutRegistration(): void
    {
        foreach (self::HOOK_STORES as $store) (new \ReflectionProperty(Hooks::class, $store))->setValue(null, []);
    }

    /** A signed-in user (stub state). */
    protected function signIn(int $id = 7, array $roles = ['administrator'], array $caps = []): void
    {
        $GLOBALS['_is_logged_in'] = true;
        $GLOBALS['_current_user_id'] = $id;
        $GLOBALS['_current_user_roles'] = $roles;
        $GLOBALS['_current_user_caps'] = $caps;
    }

    /** The application offers English besides French (filter crm_next_i18n). */
    protected function offerEnglish(): void
    {
        $GLOBALS['_wp_stubs']['filters']['crm_next_i18n'] = static fn(array $settings): array => ['locales' => ['fr', 'en']] + $settings;
    }
}
