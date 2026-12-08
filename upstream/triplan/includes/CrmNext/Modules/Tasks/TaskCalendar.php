<?php
namespace CrmNext\Modules\Tasks;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Hooks;
use CrmNext\Core\I18n\CrmNextLocale;

/**
 * The tasks module's source in the calendar module's agenda (#1116, hook calendar.sources): the tasks due in the
 * period, read-only, each linked to its task. Without the calendar module nobody reads the hook.
 */
final class TaskCalendar
{
    public const KEY = 'tasks';
    public const COLOR = '#b45309';

    public static function boot(): void
    {
        Hooks::add('calendar.sources', ['key' => self::KEY, 'label' => 'Tâches', 'color' => self::COLOR, 'icon' => 'list-check',
            'available' => static fn(): bool => CrmAccess::allows(TaskAccess::PERMISSION), 'items' => [self::class, 'items']]);
    }

    /**
     * The tasks due in [start, end) (« Y-m-d », the site's time), at their due time: the user's own, or every task in an
     * administrator's team view, as in the task list.
     */
    public static function items(string $start, string $end, array $filters): array
    {
        TaskAccess::admitted();
        $zone = wp_timezone();
        $from = (new \DateTimeImmutable($start, $zone))->getTimestamp();
        $to = (new \DateTimeImmutable($end, $zone))->getTimestamp();
        $statuses = CrmNextLocale::labels(TaskPolicy::STATUSES, 'tâche');
        $priorities = CrmNextLocale::labels(TaskPolicy::PRIORITIES);
        $items = [];
        foreach (TaskStore::due($from, $to, TaskAccess::admin() && ($filters['scope'] ?? '') !== 'mine') as $row) {
            $id = (int) $row['task_id'];
            $items[] = ['id' => $id, 'title' => (string) $row['title'], 'allDay' => false, 'start' => wp_date('Y-m-d\TH:i', (int) $row['due_at'], $zone),
                'url' => 'tasks?task_id=' . $id, 'details' => [
                    [CrmNextLocale::t('Statut'), $statuses[$row['status']] ?? (string) $row['status']],
                    [CrmNextLocale::t('Priorité'), $priorities[$row['priority']] ?? (string) $row['priority']],
                ]];
        }
        return $items;
    }
}
