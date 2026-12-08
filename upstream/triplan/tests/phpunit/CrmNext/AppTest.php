<?php
namespace CrmNext\Tests;

use CrmNext\Core\{App, Hooks};

/** Site-level facts the application provides, and the core's fallbacks without them. */
final class AppTest extends CrmNextTestCase
{
    public function testTheNameComesFromTheApplicationOrIsCrmNext(): void
    {
        self::assertSame(TestRegistration::NAME, App::name());
        $this->withoutRegistration();
        self::assertSame('CRM Next', App::name());
    }

    public function testCrmNextIsAvailableUnlessTheApplicationSaysOtherwise(): void
    {
        self::assertTrue(App::available());
        Hooks::provide('next.available', static fn(): bool => false);
        self::assertFalse(App::available());
        Hooks::provide('next.available', static fn(): bool => true);
        self::assertTrue(App::available());
    }

    public function testFilesAndAddressesFollowTheRegisteredRoot(): void
    {
        self::assertSame(TestRegistration::path() . 'includes/CrmNext/Core/App.php', App::path('/includes/CrmNext/Core/App.php'));
        self::assertFileExists(App::path('includes/CrmNext/Core/App.php'));
        self::assertSame(TestRegistration::URL . 'assets/crm-next/', App::url('assets/crm-next/'));
        self::assertSame(TestRegistration::URL, App::url());
    }

    public function testWithoutARootTheFolderHoldingTheCoreIsUsed(): void
    {
        $this->withoutRegistration();
        self::assertSame(realpath(TestRegistration::path()), realpath(App::path()));
        self::assertFileExists(App::path('includes/CrmNext/Core/Hooks.php'));
        self::assertStringEndsWith('/assets/crm-next/app.js', App::url('assets/crm-next/app.js'));
    }

    public function testNoPrivateDirectoryOrLoggerUnlessTheApplicationHasOne(): void
    {
        self::assertNull(App::privateDirectory());
        App::record('test', ['dropped' => true]);
        $records = [];
        Hooks::provide('storage.private_directory', static fn(): string => '/private/');
        Hooks::provide('app.logger', static function (string $channel, array $data) use (&$records): void { $records[] = [$channel, $data]; });
        App::record('test', ['id' => 3]);
        self::assertSame('/private/', App::privateDirectory());
        self::assertSame([['test', ['id' => 3]]], $records);
    }
}
