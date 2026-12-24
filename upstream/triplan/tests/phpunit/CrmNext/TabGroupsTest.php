<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Core\Preferences\CrmNextTabGroups as Groups;
use CrmNext\Core\Preferences\CrmNextWorkspacePreferences as Preferences;

/** Groups of open tabs saved to the account (#1677). */
final class TabGroupsTest extends CrmNextTestCase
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

    private static function group(string $name, array $tabs, int $order = 0, string $color = 'amber'): array
    {
        return ['name' => $name, 'color' => $color, 'order' => $order, 'tabs' => $tabs];
    }

    public function testGroupsMergeOneByOneAndStayWithTheirAccount(): void
    {
        self::assertSame([], Preferences::save(['tabs' => ['gteam' => self::group('Équipe « A/B » \\ "C"', ['12', 'task:4'], 1), 'gdocs' => self::group('Docs', ['note:7'])]], 7));
        self::assertSame(['gdocs', 'gteam'], array_keys(Groups::current()));
        self::assertSame(self::group('Équipe « A/B » \\ "C"', ['12', 'task:4'], 1), Groups::current()['gteam']);
        // Another browser tab changes one group: the other stays; null removes one.
        Preferences::save(['tabs' => ['gdocs' => null], 'navigation' => ['minimized' => true]], 7);
        self::assertSame(['gteam'], array_keys(Groups::current()));
        self::assertSame(['navigation' => ['minimized' => true]], Preferences::current());
        $this->signIn(8);
        self::assertSame([], Groups::current());
        $this->expectException(\DomainException::class);
        Preferences::save(['tabs' => ['gteam' => null]], 7);
    }

    public function testLimitsShortenAndBadValuesAreRefusedOrDropped(): void
    {
        Preferences::save(['tabs' => ['gteam' => self::group(' <b>' . str_repeat('é', 60) . '</b>', array_merge(['12', '12', '0', 'a b', 'Task:4', "task:4\n", ['x']], range(100, 180)), 0, 'red')]], 7);
        $group = Groups::current()['gteam'];
        self::assertSame(str_repeat('é', 40), $group['name']);
        self::assertSame('grey', $group['color']);
        self::assertCount(50, $group['tabs']);
        self::assertSame(['12', '100', '101'], array_slice($group['tabs'], 0, 3));
        // A group without any tab left is not a group.
        Preferences::save(['tabs' => ['gteam' => self::group('Vide', ['?'])]], 7);
        self::assertSame([], Groups::current());
        foreach ([['tabs' => ['bad id' => null]], ['tabs' => ['gteam' => 'x']], ['tabs' => []], ['tabs' => 'x'], ['tabs' => ['gteam' => null], 'unknown' => ['a' => true]]] as $patch) {
            try {
                Preferences::save($patch, 7);
                self::fail('Accepted: ' . json_encode($patch));
            } catch (\InvalidArgumentException $error) {
                self::assertNotSame('', $error->getMessage());
            }
        }
    }

    public function testThePageGetsTheNamesOfTodayFromTheFirstSource(): void
    {
        $asked = [];
        Hooks::add('tabs.names', ['' => static function (array $ids) use (&$asked): array { $asked[] = $ids; return [12 => ' Sara ']; }, 'role' => static fn(array $ids): array => ['agent' => 'Agent']]);
        Hooks::add('tabs.names', ['' => static fn(array $ids): array => [12 => 'Other'], 'task' => static function (array $ids): array { throw new \RuntimeException('Down'); }]);
        Preferences::save(['tabs' => ['gteam' => self::group('Équipe', ['12', '13', 'role:agent', 'task:4', 'gone:1']), 'gmore' => self::group('Suite', ['12'], 1)]], 7);
        $page = Groups::forPage();
        self::assertSame([['key' => '12', 'name' => 'Sara'], ['key' => '13', 'name' => ''], ['key' => 'role:agent', 'name' => 'Agent'], ['key' => 'task:4', 'name' => ''], ['key' => 'gone:1', 'name' => '']], $page['gteam']['tabs']);
        self::assertSame([['key' => '12', 'name' => 'Sara']], $page['gmore']['tabs']);
        self::assertSame([['12', '13']], $asked);
        self::assertStringNotContainsString('Sara', (string) get_user_meta(7, Groups::META, true));
    }
}
