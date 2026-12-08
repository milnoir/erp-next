<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;

/** The application's hooks into the PHP core (docs/crm-next-core.md#php-hooks). */
final class HooksTest extends CrmNextTestCase
{
    public function testAValueKeepsTheFallbackUntilProvidedAndALaterValueReplacesIt(): void
    {
        self::assertNull(Hooks::get('test.value'));
        self::assertSame('fallback', Hooks::get('test.value', 'fallback'));
        Hooks::provide('test.value', 'first');
        Hooks::provide('test.value', 'second');
        self::assertSame('second', Hooks::get('test.value', 'fallback'));
    }

    public function testAProvidedNullIsKeptInsteadOfTheFallback(): void
    {
        Hooks::provide('test.value', null);
        self::assertNull(Hooks::get('test.value', 'fallback'));
    }

    public function testAListKeepsEveryValueInTheOrderAdded(): void
    {
        self::assertSame([], Hooks::all('test.list'));
        Hooks::add('test.list', 'a', 'b');
        Hooks::add('test.list', 'c');
        self::assertSame(['a', 'b', 'c'], Hooks::all('test.list'));
    }

    public function testEachTestSeesOnlyTheNeutralRegistration(): void
    {
        self::assertSame(TestRegistration::NAME, Hooks::get('app.name'));
        self::assertSame(['path' => TestRegistration::path(), 'url' => TestRegistration::URL], (Hooks::get('app.root'))());
        foreach (['renderer.brand', 'i18n.defaults', 'navigation.normalize', 'menus.pages', 'next.available'] as $value) self::assertNull(Hooks::get($value), $value);
        foreach (['roles.built_in', 'tasks.default_types', 'tasks.workflows', 'renderer.config'] as $list) self::assertSame([], Hooks::all($list), $list);
    }
}
