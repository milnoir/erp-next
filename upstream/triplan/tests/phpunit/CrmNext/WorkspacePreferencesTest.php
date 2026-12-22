<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Core\Preferences\CrmNextWorkspacePreferences as Preferences;

/** Account preferences of the shell: the navigation menu's state (#1535) next to the application's record sections. */
final class WorkspacePreferencesTest extends CrmNextTestCase
{
    private $database;

    protected function setUp(): void
    {
        parent::setUp();
        $this->signIn();
        $this->database = $GLOBALS['wpdb'];
        $GLOBALS['wpdb'] = new class {
            public string $prefix = 'wp_';
            public function prepare($sql, $value) { return $sql; }
            public function get_var($sql) { return 1; }
        };
    }

    protected function tearDown(): void
    {
        $GLOBALS['wpdb'] = $this->database;
        parent::tearDown();
    }

    public function testTheMenuStateIsSavedPerAccountWithoutAnyRegistration(): void
    {
        self::assertSame([], Preferences::current());
        $saved = Preferences::save(['navigation' => ['minimized' => true, 'open.organisation' => true, 'open.docs~' => true]], 7);
        self::assertSame(['navigation' => ['minimized' => true, 'open.organisation' => true, 'open.docs~' => true]], $saved);
        self::assertSame($saved, Preferences::current());
        $this->signIn(8);
        self::assertSame([], Preferences::current());
    }

    public function testClosedSubmenusLeaveNoTraceAndTheOtherSectionsStay(): void
    {
        Hooks::add('preferences.sections', ['note' => ['comments']]);
        Preferences::save(['note' => ['comments' => false], 'navigation' => ['minimized' => true, 'open.docs' => true]], 7);
        self::assertSame(['note' => ['comments' => false], 'navigation' => ['minimized' => true]], Preferences::save(['navigation' => ['open.docs' => false]], 7));
        self::assertSame(['note' => ['comments' => false]], Preferences::save(['navigation' => ['minimized' => false]], 7));
        self::assertSame(['note' => ['comments' => false]], Preferences::current());
    }

    public function testRemovedSubmenusDoNotPileUp(): void
    {
        for ($batch = 0; $batch < 3; $batch++) {
            $names = array_map(static fn(int $index): string => 'open.menu-' . ($batch * 100 + $index), range(0, 99));
            Preferences::save(['navigation' => array_fill_keys($names, true)], 7);
        }
        $states = Preferences::current()['navigation'];
        self::assertCount(200, $states);
        self::assertArrayNotHasKey('open.menu-99', $states);
        self::assertArrayHasKey('open.menu-299', $states);
    }

    public function testTheKindIsReservedAndRefusesAnythingElse(): void
    {
        // An application cannot widen the reserved kind.
        Hooks::add('preferences.sections', ['navigation' => ['draft']]);
        foreach ([['draft' => true], ['open.' => true], ['open.a b' => true], ['open.' . str_repeat('a', 81) => true], ["open.docs\n" => true], ['minimized' => 'yes'], []] as $states) {
            try {
                Preferences::save(['navigation' => $states], 7);
                self::fail('Accepted: ' . json_encode($states));
            } catch (\InvalidArgumentException $error) {
                self::assertNotSame('', $error->getMessage());
            }
        }
        update_user_meta(7, Preferences::META, wp_json_encode(['navigation' => ['minimized' => 'yes', 'draft' => true, 'open.docs' => true]]));
        self::assertSame(['navigation' => ['open.docs' => true]], Preferences::current());
    }
}
