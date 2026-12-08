<?php
namespace CrmNext\Modules\Tasks;

/**
 * An automated task workflow: the automation kind of a task type other than « standard ». The application
 * registers each one with Hooks::add('tasks.workflows', [kind => class implementing this interface]).
 * A workflow owns the task's items (task['items']), the units of work it tracks; standard tasks have none.
 * Each method is called at the point where the task services need the workflow's rule.
 */
interface TaskWorkflow
{
    /** Statuses (TaskPolicy::STATUSES keys) a new task of this kind may start in. */
    public static function initialStatuses(): array;

    /** Whether a reviewer may validate this kind of task (status needs_review). */
    public static function reviewed(): bool;

    /** Whether the current user may create this kind of task. Administrators always may. */
    public static function creator(): bool;

    /** Type editor: validates the automation mapping of a type being saved and returns its extra keys. */
    public static function automation(array $automation, array $type): array;

    /** The task input once the form answers are validated (TaskFields::apply): items derived from the answers. */
    public static function input(array $task, array $input): array;

    /** Checks the task's members once its reviewer is known (TaskService fields). Throws when they do not fit. */
    public static function members(array $task): void;

    /** The task with its items taken from the input, after its other fields (TaskService fields). */
    public static function items(array $task, array $input): array;

    /** Checks a new task before it is stored. Throws when it cannot be created. */
    public static function created(array $task): void;

    /** Throws when the task cannot be completed yet. */
    public static function completable(array $task): void;

    /** The outcome recorded when the task is completed. */
    public static function outcome(array $task): string;

    /** The task reopened from a closed status (its outcome is already cleared). */
    public static function reopened(array $task): array;

    /** The task canceled. */
    public static function canceled(array $task): array;

    /** Extra object links indexed for the task, as [['type' => …, 'key' => …], …]. */
    public static function links(array $task): array;

    /** ['resolved' => int, 'total' => int] for the task's items. */
    public static function progress(array $task): array;

    /** The task's items prepared for the detail view (access-checked). */
    public static function present(array $task): array;

    /** The item operations this workflow handles in TaskService::mutate. */
    public static function operations(): array;

    /** The record an item operation targets, from its input (validated; throws when invalid). */
    public static function target(array $input): int;

    /** Runs an item operation's change while its target record is locked. */
    public static function lock(int $target, callable $change);

    /**
     * Applies an item operation to the task inside the task's transaction. Returns [task, event data, notice]:
     * notice is null or callable(int $event, array $task): int[] that sends the workflow's own notifications and
     * returns the users it notified (they get no second notification for the same event).
     */
    public static function operate(array $task, string $operation, array $input, int $target): array;
}
