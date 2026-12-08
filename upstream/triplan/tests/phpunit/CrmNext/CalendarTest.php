<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Modules\Calendar\{CalendarEvents, CrmNextCalendar};

/** The calendar module (#1116): events, the sources of hook calendar.sources and the request crm_next_calendar. */
final class CalendarTest extends CrmNextTestCase
{
    private $savedWpdb;
    private int $lock = 1;

    protected function setUp(): void
    {
        parent::setUp();
        $this->savedWpdb = $GLOBALS['wpdb'];
        $test = $this;
        // GET_LOCK answers 1 (taken) unless a test holds the event elsewhere.
        $GLOBALS['wpdb'] = new class($test) {
            public $prefix = 'wp_';
            public function __construct(private $test) {}
            public function prepare($query, ...$args) { return vsprintf(str_replace(['%s', '%d'], ["'%s'", '%d'], $query), $args); }
            public function get_var($query) { return str_contains($query, 'GET_LOCK') ? $this->test->lockAnswer() : 1; }
        };
        Hooks::provide('access.page_permission', static fn(string $page): string => $page === 'agenda' ? 'organisation.agenda' : '');
        foreach ([7 => ['Sara', 'Test'], 8 => ['Omar', 'Test']] as $id => [$first, $last]) {
            $user = new \WP_User($id);
            $user->roles = ['administrator'];
            $user->first_name = $first;
            $user->last_name = $last;
            $GLOBALS['_wp_stubs']['users_by_id'][$id] = $user;
        }
        $GLOBALS['_wp_stubs']['get_users_callback'] = static fn(): array => array_values($GLOBALS['_wp_stubs']['users_by_id']);
        $GLOBALS['_wp_stubs']['after_insert_post'] = static function (int $id, array $data): void {
            $GLOBALS['_wp_stubs']['post_types'][$id] = $data['post_type'];
            $GLOBALS['_wp_stubs']['post_author'][$id] = $data['post_author'];
        };
        // The published events whose stored period meets the query's (meta_query start < to AND end > from), by start.
        $GLOBALS['_wp_stubs']['get_posts_callback'] = static function (array $args): array {
            $ids = [];
            foreach ($GLOBALS['_wp_stubs']['post_types'] as $id => $type) {
                if ($type !== $args['post_type'] || get_post_status($id) === 'trash') continue;
                $meta = $GLOBALS['_wp_post_meta'][$id] ?? [];
                if (isset($args['meta_value']) && ($meta[$args['meta_key']] ?? null) !== $args['meta_value']) continue;
                if (isset($args['meta_query']) && !(($meta[CalendarEvents::START] ?? PHP_INT_MAX) < $args['meta_query'][0]['value'] && ($meta[CalendarEvents::END] ?? 0) > $args['meta_query'][1]['value'])) continue;
                if (isset($args['author']) && (int) ($GLOBALS['_wp_stubs']['post_author'][$id] ?? 0) !== (int) $args['author']) continue;
                $ids[] = $id;
            }
            usort($ids, static fn($a, $b) => ($GLOBALS['_wp_post_meta'][$a][CalendarEvents::START] ?? 0) <=> ($GLOBALS['_wp_post_meta'][$b][CalendarEvents::START] ?? 0));
            return $ids;
        };
        $this->signIn(7, ['administrator'], ['manage_options']);
    }

    protected function tearDown(): void
    {
        $GLOBALS['wpdb'] = $this->savedWpdb;
        $_GET = $_POST = [];
        unset($_SERVER['REQUEST_METHOD']);
        parent::tearDown();
    }

    public function lockAnswer(): int
    {
        return $this->lock;
    }

    private function create(array $fields, string $key): array
    {
        return CrmNextCalendar::save(0, $fields + ['location' => '', 'notes' => '', 'attendees' => []], '', $key);
    }

    public function testWallTimesAreTheSitesAndAnEventIsCreatedOncePerRequestKey(): void
    {
        self::assertSame((new \DateTimeImmutable('2027-02-03 00:00', wp_timezone()))->getTimestamp(), CalendarEvents::epoch('2027-02-03', true));
        self::assertNull(CalendarEvents::epoch('2027-02-30', true));
        self::assertNull(CalendarEvents::epoch('2027-02-03', false));
        $first = $this->create(['title' => 'Salon', 'start' => '2027-02-03', 'end' => '2027-02-05', 'allDay' => true, 'attendees' => ['8']], 'request-key-1');
        $again = $this->create(['title' => 'Salon', 'start' => '2027-02-03', 'end' => '2027-02-05', 'allDay' => true, 'attendees' => ['8']], 'request-key-1');
        self::assertSame($first['id'], $again['id']);
        self::assertSame(['id' => 7, 'name' => 'Sara Test'], $first['author']);
        self::assertSame([['id' => 8, 'name' => 'Omar Test']], $first['attendees']);
        self::assertTrue($first['canEdit']);
        self::assertSame(CalendarEvents::version(CalendarEvents::read($first['id'])), $first['version']);
        foreach ([[['end' => '2027-02-03'], 'La fin doit suivre le début.'], [['attendees' => [99]], 'Participant inconnu.'], [['title' => ' '], 'Titre obligatoire (200 caractères au plus).'],
                  [['start' => '2027-02-03T09:00'], 'Dates invalides.'], [['end' => '2028-03-01'], 'Un événement dure une année au plus.']] as [$change, $message]) {
            try {
                $this->create($change + ['title' => 'Salon', 'start' => '2027-02-03', 'end' => '2027-02-05', 'allDay' => true], 'request-key-2');
                self::fail('Accepted: ' . $message);
            } catch (\InvalidArgumentException $error) {
                self::assertSame($message, $error->getMessage());
            }
        }
        $this->expectException(\InvalidArgumentException::class);
        $this->create(['title' => 'Salon', 'start' => '2027-02-03', 'end' => '2027-02-05', 'allDay' => true], 'short');
    }

    public function testTheRangeMergesTheEventsAndTheRegisteredSourcesInOrder(): void
    {
        $meeting = $this->create(['title' => 'Réunion', 'start' => '2027-02-03T10:00', 'end' => '2027-02-03T11:00', 'allDay' => false], 'request-key-3');
        $this->create(['title' => 'Plus tard', 'start' => '2027-03-20T10:00', 'end' => '2027-03-20T11:00', 'allDay' => false], 'request-key-4');
        $this->signIn(8, ['administrator'], []);
        $this->create(['title' => 'Salon', 'start' => '2027-01-31', 'end' => '2027-02-02', 'allDay' => true], 'request-key-5');
        $this->signIn(7, ['administrator'], []);
        $seen = [];
        Hooks::add('calendar.sources', ['key' => 'tasks', 'label' => 'Tâches', 'color' => '#f2c94c', 'icon' => 'list-check',
            'items' => static function (string $start, string $end, array $filters) use (&$seen): array {
                $seen = [$start, $end, $filters];
                return [['id' => 4, 'title' => 'Relancer', 'start' => '2027-02-03', 'allDay' => true, 'url' => 'tasks?task_id=4', 'details' => [['Statut', 'À faire'], ['Vide', '']]],
                    ['id' => 5, 'title' => 'Externe', 'start' => '2027-02-02T08:00', 'end' => '2027-02-02T08:00', 'url' => 'https://example.test', 'color' => 'red'],
                    ['id' => 6, 'title' => 'Sans heure', 'start' => '2027-02-02'], 'pas un tableau'];
            }]);
        Hooks::add('calendar.sources', ['key' => 'broken', 'label' => 'Cassée', 'items' => static function (): array { throw new \RuntimeException('down'); }]);
        Hooks::add('calendar.sources', ['key' => 'Bad Key', 'label' => 'Ignorée', 'items' => static fn(): array => []]);
        Hooks::add('calendar.sources', ['key' => 'events', 'label' => 'Doublon', 'items' => static fn(): array => []]);
        Hooks::add('calendar.sources', ['key' => 'hidden', 'label' => 'Cachée', 'items' => static fn(): array => [], 'available' => static fn(): bool => false]);
        $config = CrmNextCalendar::config();
        self::assertSame(['events', 'tasks', 'broken'], array_column($config['sources'], 'key'));
        self::assertSame('#3960b0', $config['sources'][2]['color']);
        self::assertSame([['id' => 7, 'name' => 'Sara Test'], ['id' => 8, 'name' => 'Omar Test']], $config['members']);

        $log = ini_set('error_log', (string) tempnam(sys_get_temp_dir(), 'crm-next-calendar-'));
        try {
            $range = CrmNextCalendar::range('2027-02-01', '2027-02-28', 'team');
        } finally {
            $written = (string) file_get_contents((string) ini_get('error_log'));
            @unlink((string) ini_get('error_log'));
            ini_set('error_log', (string) $log);
        }
        self::assertStringContainsString('calendar source broken: down', $written);
        self::assertSame(['2027-02-01', '2027-03-01', ['scope' => 'team', 'user' => 7]], $seen);
        self::assertSame(['broken'], $range['failed']);
        self::assertSame([['events:' . ($meeting['id'] + 2), '2027-01-31'], ['tasks:5', '2027-02-02T08:00'], ['tasks:4', '2027-02-03'], ['events:' . $meeting['id'], '2027-02-03T10:00']],
            array_map(static fn(array $item): array => [$item['id'], $item['start']], $range['items']));
        [$salon, $external, $task, $event] = $range['items'];
        self::assertFalse($salon['editable']);
        self::assertTrue($event['editable']);
        self::assertSame($meeting['id'], $event['event']);
        self::assertSame(['', '', ''], [$external['url'], $external['end'], $external['color']]);
        self::assertSame(['tasks?task_id=4', [['Statut', 'À faire']], 0], [$task['url'], $task['details'], $task['event']]);

        self::assertSame(['events:' . $meeting['id']], array_column(CrmNextCalendar::range('2027-02-01', '2027-02-28', 'mine', ['events'])['items'], 'id'));
        foreach ([['2027-02-28', '2027-02-01', 'Période invalide.'], ['2027-02-01', '2027-04-05', 'Période trop longue.'], ['2027-02-01', 'demain', 'Période invalide.']] as [$start, $end, $message]) {
            try {
                CrmNextCalendar::range($start, $end, 'team');
                self::fail('Accepted: ' . $message);
            } catch (\InvalidArgumentException $error) {
                self::assertSame($message, $error->getMessage());
            }
        }
    }

    public function testOnlyTheAuthorOrAnAdministratorChangesAnEventOverItsVersion(): void
    {
        $event = $this->create(['title' => 'Réunion', 'start' => '2027-02-03T10:00', 'end' => '2027-02-03T11:00', 'allDay' => false], 'request-key-6');
        $fields = ['title' => 'Réunion déplacée', 'start' => '2027-02-04T10:00', 'end' => '2027-02-04T11:00', 'allDay' => false];
        $this->signIn(8, ['administrator'], []);
        self::assertFalse(CrmNextCalendar::event($event['id'])['canEdit']);
        $this->assertStatus(403, static fn() => CrmNextCalendar::save($event['id'], $fields, $event['version'], ''));
        $this->signIn(8, ['administrator'], ['manage_options']);
        $this->assertStatus(409, static fn() => CrmNextCalendar::save($event['id'], $fields, 'stale', ''));
        $moved = CrmNextCalendar::save($event['id'], $fields, $event['version'], '');
        self::assertSame(['Réunion déplacée', '2027-02-04T10:00', ['id' => 7, 'name' => 'Sara Test']], [$moved['title'], $moved['start'], $moved['author']]);
        self::assertSame(CalendarEvents::epoch('2027-02-04T10:00', false), $GLOBALS['_wp_post_meta'][$event['id']][CalendarEvents::START]);
        $this->lock = 0;
        $this->assertStatus(409, static fn() => CrmNextCalendar::delete($event['id'], $moved['version']));
        $this->lock = 1;
        $this->assertStatus(409, static fn() => CrmNextCalendar::delete($event['id'], $event['version']));
        self::assertSame(['deleted' => $event['id']], CrmNextCalendar::delete($event['id'], $moved['version']));
        $this->assertStatus(404, static fn() => CrmNextCalendar::event($event['id']));
    }

    public function testTheRequestNeedsTheAgendaPageANonceAndAPostForWrites(): void
    {
        self::assertSame(['agenda'], CrmNextCalendar::pages());
        $_SERVER['REQUEST_METHOD'] = 'GET';
        $_GET = ['operation' => 'delete', 'id' => '5', 'version' => 'v', 'nonce' => 'n'];
        CrmNextCalendar::request();
        self::assertSame([405, 'Écriture refusée.', false], [$GLOBALS['_wp_response']['status'], $GLOBALS['_wp_response']['data']['message'], $GLOBALS['_wp_response']['data']['uncertain']]);
        self::assertSame('triplan_nonce', $GLOBALS['_wp_stubs']['checked_nonces'][0]['action']);
        $_SERVER['REQUEST_METHOD'] = 'POST';
        $_POST = ['operation' => 'save', 'request_key' => 'request-key-7', 'nonce' => 'n',
            'payload' => wp_json_encode(['title' => 'Point', 'start' => '2027-02-03T10:00', 'end' => '2027-02-03T09:00', 'allDay' => false])];
        CrmNextCalendar::request();
        self::assertSame([422, 'La fin doit suivre le début.'], [$GLOBALS['_wp_response']['status'], $GLOBALS['_wp_response']['data']['message']]);
        $_POST['payload'] = wp_json_encode(['title' => 'Point', 'start' => '2027-02-03T10:00', 'end' => '2027-02-03T11:00', 'allDay' => false]);
        CrmNextCalendar::request();
        self::assertTrue($GLOBALS['_wp_response']['success']);
        self::assertSame('Point', $GLOBALS['_wp_response']['data']['title']);
        $GLOBALS['_wp_stubs']['nonce_valid'] = false;
        CrmNextCalendar::request();
        self::assertSame(403, $GLOBALS['_wp_response']['status']);
        $GLOBALS['_wp_stubs']['nonce_valid'] = true;
        // Someone who may not open the agenda page reads nothing and does not see the page.
        $this->signIn(9, ['subscriber']);
        self::assertSame([], CrmNextCalendar::pages());
        $_SERVER['REQUEST_METHOD'] = 'GET';
        $_GET = ['operation' => 'config', 'nonce' => 'n'];
        CrmNextCalendar::request();
        self::assertSame([403, 'Accès à l’agenda refusé.'], [$GLOBALS['_wp_response']['status'], $GLOBALS['_wp_response']['data']['message']]);
    }

    private function assertStatus(int $status, callable $call): void
    {
        try {
            $call();
            self::fail('Expected status ' . $status);
        } catch (\DomainException $error) {
            self::assertSame($status, $error->getCode());
        }
    }
}
