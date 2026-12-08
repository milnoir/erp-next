<?php
namespace CrmNext\Tests;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Hooks;
use CrmNext\Modules\Calendar\CrmNextCalendar;
use CrmNext\Modules\Tasks\{TaskCalendar, TaskStore};

/** The tasks module's source in the agenda (#1116): the tasks due in a period, read from the task index. */
final class TaskCalendarTest extends CrmNextTestCase
{
    private $savedWpdb;
    public array $queries = [];
    public $rows = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->savedWpdb = $GLOBALS['wpdb'];
        $test = $this;
        $GLOBALS['wpdb'] = new class($test) {
            public $prefix = 'wp_';
            public $posts = 'wp_posts';
            public function __construct(private $test) {}
            public function prepare($query, ...$args) { return vsprintf(str_replace(['%s', '%d'], ["'%s'", '%d'], $query), $args); }
            public function get_results($query, $mode = null) { $this->test->queries[] = $query; return $this->test->rows; }
        };
        $GLOBALS['_wp_options'][CrmAccess::OPTION] = ['editor' => ['allowed' => true, 'permissions' => ['organisation', 'organisation.tasks'], 'protected' => false]];
        $this->signIn(7, ['administrator']);
    }

    protected function tearDown(): void
    {
        $GLOBALS['wpdb'] = $this->savedWpdb;
        parent::tearDown();
    }

    private static function epoch(string $time): int
    {
        return (new \DateTimeImmutable($time, wp_timezone()))->getTimestamp();
    }

    public function testDueReadsTheIndexOfThePeriodWithoutCanceledTasks(): void
    {
        self::assertSame([], TaskStore::due(100, 200, true));
        self::assertStringContainsString("FROM wp_triplan_assignment_index i JOIN wp_posts p ON p.ID=i.task_id WHERE p.post_type='tp_task' AND p.post_status='private'"
            . " AND i.due_at>=100 AND i.due_at<200 AND i.status<>'canceled' ORDER BY i.due_at,i.task_id LIMIT 500", $this->queries[0]);
        TaskStore::due(0, 200, false, 9999);
        self::assertStringContainsString('i.due_at>=1 AND', $this->queries[1]);
        self::assertStringContainsString('EXISTS (SELECT 1 FROM wp_triplan_assignment_members m WHERE m.task_id=i.task_id AND m.user_id=7) ORDER BY', $this->queries[1]);
        self::assertStringEndsWith('LIMIT 500', $this->queries[1]);
        $this->rows = null;
        $this->expectException(\RuntimeException::class);
        TaskStore::due(100, 200, true);
    }

    public function testItemsAreTheTasksDueAtTheSitesTimeEachLinkedToItsTask(): void
    {
        $this->rows = [['task_id' => '12', 'title' => 'Relancer le client', 'status' => 'in_progress', 'priority' => 'high', 'due_at' => (string) self::epoch('2027-02-03 09:30')],
            ['task_id' => '13', 'title' => 'Statut inconnu', 'status' => 'archived', 'priority' => 'normal', 'due_at' => (string) self::epoch('2027-02-04 18:00')]];
        $items = TaskCalendar::items('2027-02-01', '2027-03-01', ['scope' => 'team', 'user' => 7]);
        self::assertSame([['id' => 12, 'title' => 'Relancer le client', 'allDay' => false, 'start' => '2027-02-03T09:30', 'url' => 'tasks?task_id=12',
            'details' => [['Statut', 'En cours'], ['Priorité', 'Haute']]],
            ['id' => 13, 'title' => 'Statut inconnu', 'allDay' => false, 'start' => '2027-02-04T18:00', 'url' => 'tasks?task_id=13',
            'details' => [['Statut', 'archived'], ['Priorité', 'Normale']]]], $items);
        self::assertStringContainsString('i.due_at>=' . self::epoch('2027-02-01 00:00') . ' AND i.due_at<' . self::epoch('2027-03-01 00:00'), $this->queries[0]);
        // An administrator's team view reads every task; « Les miens » and other members read their own.
        self::assertStringNotContainsString('EXISTS', $this->queries[0]);
        TaskCalendar::items('2027-02-01', '2027-03-01', ['scope' => 'mine', 'user' => 7]);
        self::assertStringContainsString('m.user_id=7', $this->queries[1]);
        $this->signIn(9, ['editor']);
        TaskCalendar::items('2027-02-01', '2027-03-01', ['scope' => 'team', 'user' => 9]);
        self::assertStringContainsString('m.user_id=9', $this->queries[2]);
    }

    public function testTheSourceIsInTheAgendaOnlyForThoseWhoSeeTasks(): void
    {
        Hooks::provide('access.page_permission', static fn(string $page): string => $page === 'agenda' ? 'organisation' : '');
        TaskCalendar::boot();
        $source = array_values(array_filter(CrmNextCalendar::config()['sources'], static fn(array $source): bool => $source['key'] === 'tasks'));
        self::assertSame([['key' => 'tasks', 'label' => 'Tâches', 'color' => '#b45309', 'icon' => 'list-check']], $source);
        $GLOBALS['_wp_options'][CrmAccess::OPTION]['editor']['permissions'] = ['organisation'];
        $this->signIn(9, ['editor']);
        self::assertSame(['events'], array_column(CrmNextCalendar::config()['sources'], 'key'));
        $this->expectExceptionCode(403);
        TaskCalendar::items('2027-02-01', '2027-03-01', ['scope' => 'team', 'user' => 9]);
    }
}
