<?php

namespace CrmNext\Modules\Tasks\Jobs;

use CrmNext\Core\Access\CrmAjaxAccess;
use CrmNext\Core\Access\Permissions;
use CrmNext\Core\App;
use CrmNext\Core\Hooks;

/**
 * Adapters over existing workers, never a browser-owned execution ledger. The application registers its job
 * sources: their categories (jobs.sources), how a receipt's state is read (jobs.refresh) and retried (jobs.retry).
 */
final class TaskCenter
{
    public const RETRY = 'triplan_user_task_retry';
    private static bool $retrying = false;

    /** Job sources, source => category (hook jobs.sources). */
    public static function sources(): array { return array_merge(...Hooks::all('jobs.sources')); }

    public static function boot(): void
    {
        TaskStore::boot();
        add_action('wp_ajax_get_crm_user_tasks', [self::class, 'listAjax']);
        add_action('wp_ajax_retry_crm_user_task', [self::class, 'retryAjax']);
        add_action(self::RETRY, [self::class, 'auditedRetry'], 10, 3);
    }

    public static function auditedRetry($owner, $id, $version): void
    {
        // The application's audit log wraps the run (hook jobs.audit: callable(string $job, string $runner, callable $run, array $context)).
        $audit = Hooks::get('jobs.audit');
        $run = static function () use ($owner, $id, $version) {
            $before = TaskStore::get((int) $owner, (int) $id);
            self::runRetry($owner, $id, $version);
            $after = TaskStore::get((int) $owner, (int) $id);
            $changed = $before && $after && $before['revision'] !== $after['revision'];
            $failed = $changed && $after['status'] === 'failed';
            return ['status' => !$changed ? 'skipped' : ($failed ? 'failed' : 'success'),
                'processed_count' => $changed ? 1 : 0, 'success_count' => $changed && !$failed ? 1 : 0, 'failed_count' => $failed ? 1 : 0];
        };
        $context = ['owner' => (int) $owner, 'task_id' => (int) $id, 'version' => (int) $version];
        if ($audit) $audit('user_task_retry', 'action_scheduler', $run, $context); else $run();
    }

    public static function actor(): int
    {
        return !self::$retrying && Permissions::currentUserHasAnyRole(array_merge(['administrator'], Hooks::all('jobs.roles'))) ? (int) get_current_user_id() : 0;
    }

    /** Call from a trusted server entry point. Identity/parameters never come from a task-center POST. */
    public static function capture(string $source, string $reference, array $ids, string $operation, array $parameters = [], int $owner = 0): int
    {
        $owner = $owner ?: self::actor();
        if (!$owner || self::$retrying || !isset(self::sources()[$source])) return 0;
        try {
            $safe = [];
            foreach (['template', 'language', 'generation', 'batch', 'test', 'pending_enqueue'] as $key) {
                if (isset($parameters[$key]) && is_scalar($parameters[$key])) $safe[$key] = substr((string) $parameters[$key], 0, 160);
            }
            return TaskStore::create($owner, self::sources()[$source], $source . ':' . $reference, [
                'source' => $source, 'reference' => $reference, 'operation' => $operation,
                'ids' => array_slice(array_values(array_unique(array_filter(array_map('intval', $ids), static fn ($id) => $id > 0))), 0, 200),
                'parameters' => $safe, 'done' => 0, 'failed_ids' => [], 'errors' => [], 'attempts' => 0,
            ]);
        } catch (\Throwable $e) {
            // Observability must not roll back an accepted business operation.
            error_log(App::name() . ' task history could not record a receipt.');
            return 0;
        }
    }

    /** Reads local receipts only. No GET progress endpoint contacts an external service. */
    public static function refresh(array $row): array
    {
        $data = $row['data'];
        if (!empty($data['retry_phase'])) {
            if ($row['status'] === 'queued' && time() - (int) ($data['queued_at'] ?? time()) > 900) {
                $data['retry_phase'] = '';
                $data['errors']['task'] = 'La relance n’a pas démarré après 15 minutes. Vous pouvez la relancer.';
                TaskStore::save($row, 'failed', $data);
            }
            if ($row['status'] === 'running' && time() - (int) ($data['started_at'] ?? time()) > 300) {
                $data['errors']['task'] = 'Résultat de la tentative incertain. Vérifiez le système concerné avant un nouvel envoi.';
                $data['uncertain'] = true;
                TaskStore::save($row, 'failed', $data);
            }
            return TaskStore::get($row['owner_id'], $row['id']) ?: $row;
        }
        // The application reads its sources' receipts (hook jobs.refresh: callable(array $row): ?array [status, data];
        // null leaves the row as it is).
        $read = Hooks::get('jobs.refresh');
        $result = $read ? $read($row) : null;
        if ($result === null) return $row;
        [$status, $data] = $result;
        TaskStore::save($row, $status, $data);
        return TaskStore::get($row['owner_id'], $row['id']) ?: $row;
    }

    public static function safeError(string $error): string
    {
        $error = strip_tags($error);
        $error = preg_replace('~https?://\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|Bearer\s+\S+~i', '[masqué]', $error);
        $error = preg_replace('/[A-Za-z0-9_\-]{40,}|\+?\d[\d\s().-]{8,}\d/', '[masqué]', $error);
        return mb_substr(trim($error), 0, 350);
    }

    private static function retryable(array $row): bool
    {
        $data = $row['data'];
        return $row['status'] === 'failed' && empty($data['uncertain']) && empty($data['unavailable'])
            && empty($data['parameters']['test']) && (int) ($data['attempts'] ?? 0) < 5
            && (in_array($data['source'], Hooks::all('jobs.whole_retry'), true) || !empty($data['failed_ids']));
    }

    public static function present(array $row): array
    {
        $d = $row['data'];
        $labels = array_merge(...Hooks::all('jobs.labels'));
        $retry = self::retryable($row);
        return ['id' => $row['id'], 'category' => $row['category'], 'status' => $row['status'],
            'title' => $labels[$d['operation']] ?? $d['operation'], 'created_at' => $row['created_at'], 'updated_at' => $row['updated_at'],
            'total' => max(1, count($d['ids'])), 'completed' => (int) ($d['done'] ?? 0), 'lead_ids' => $d['ids'],
            'failed_ids' => $d['failed_ids'] ?? [], 'errors' => $d['errors'] ?? [],
            'previous_errors' => $d['previous_errors'] ?? [],
            'parameters' => array_intersect_key($d['parameters'] ?? [], array_flip(['template', 'language', 'batch'])),
            'provider_status' => $d['provider_status'] ?? '', 'next_run' => $d['next_run'] ?? 0,
            'attempts' => (int) ($d['attempts'] ?? 0), 'delivery_attempts' => (int) ($d['delivery_attempts'] ?? 0),
            'can_retry' => $retry, 'retry_version' => (int) ($d['attempts'] ?? 0),
            'retry_reason' => $row['status'] === 'failed' && !$retry ? 'Vérification manuelle requise (reçu indisponible, résultat incertain, test ou limite de tentatives).' : ''];
    }

    private static function authorize(): bool
    {
        check_ajax_referer('triplan_nonce', 'nonce');
        if (!self::actor()) { wp_send_json_error(['message' => 'Accès refusé.'], 403); return false; }
        return true;
    }

    public static function listAjax(): void
    {
        if (!self::authorize()) return;
        $owner = (int) get_current_user_id();
        foreach (Hooks::all('jobs.before_list') as $prepare) $prepare($owner);
        $tab = ($_POST['tab'] ?? '') === 'history' ? 'history' : 'current';
        $type = is_string($_POST['category'] ?? null) ? $_POST['category'] : '';
        $before = is_scalar($_POST['before'] ?? null) ? max(0, (int) $_POST['before']) : 0;
        // Rotate through active rows so older jobs are not starved by newer work.
        $cursor = (int) get_user_meta($owner, 'tp_tasks_refresh_cursor', true);
        $active = TaskStore::query($owner, 'current', '', $cursor, 30);
        foreach ($active as $row) self::refresh($row);
        update_user_meta($owner, 'tp_tasks_refresh_cursor', count($active) === 30 ? end($active)['id'] : 0);
        $candidates = TaskStore::query($owner, $tab, $type, $before, 21);
        foreach ($candidates as $row) self::refresh($row);
        $rows = TaskStore::query($owner, $tab, $type, $before, 21);
        $more = count($rows) > 20; $rows = array_slice($rows, 0, 20);
        $visible = is_string($_POST['visible_ids'] ?? null) ? json_decode($_POST['visible_ids'], true) : [];
        $updates = is_array($visible) ? TaskStore::selected($owner, array_filter($visible, 'is_scalar')) : [];
        wp_send_json_success(['tasks' => array_map([self::class, 'present'], $rows), 'counts' => TaskStore::counts($owner),
            'updates' => array_map([self::class, 'present'], $updates),
            'next_cursor' => $more ? end($rows)['id'] : null]);
    }

    public static function retryAjax(): void
    {
        if (!self::authorize()) return;
        if (!is_scalar($_POST['task_id'] ?? null) || !preg_match('/^[1-9][0-9]*$/D', (string) $_POST['task_id'])
            || !is_scalar($_POST['version'] ?? null) || !preg_match('/^[0-5]$/D', (string) $_POST['version'])) {
            wp_send_json_error(['message' => 'Paramètres de relance invalides.'], 400); return;
        }
        $result = self::queueRetry((int) get_current_user_id(), (int) ($_POST['task_id'] ?? 0), (int) ($_POST['version'] ?? -1));
        if (is_wp_error($result)) { wp_send_json_error(['message' => $result->get_error_message()], 409); return; }
        wp_send_json_success(['task' => self::present($result)]);
    }

    /** One versioned retry intent. Concurrent clicks/tabs cannot enqueue twice. */
    public static function queueRetry(int $owner, int $id, int $version)
    {
        return self::locked($owner, $id, static function () use ($owner, $id, $version) {
            $row = TaskStore::get($owner, $id);
            if (!$row) return new \WP_Error('task_missing', 'Tâche introuvable.');
            $row = self::refresh($row); $data = $row['data'];
            if (!CrmAjaxAccess::recordsAllowed($owner, $data['ids'])) return new \WP_Error('task_forbidden', 'Vous n’avez plus accès au module de cette tâche.');
            if ((int) $data['attempts'] !== $version) return $row; // Lost retry receipt, never a second send.
            if (!self::retryable($row)) return new \WP_Error('task_not_retryable', 'Cette tâche ne peut pas être relancée. Actualisez son état.');
            $data['attempts'] = $version + 1;
            $data['retry_phase'] = 'queued'; $data['retry_ids'] = $data['failed_ids']; $data['queued_at'] = time();
            $data['previous_errors'] = $data['errors'];
            if (!TaskStore::save($row, 'queued', $data)) return new \WP_Error('task_storage', 'La relance n’a pas pu être enregistrée.');
            if (!self::schedule($owner, $id, $version + 1)) {
                $data['retry_phase'] = ''; $data['errors']['task'] = 'La file de relance est indisponible. Aucun envoi effectué.';
                TaskStore::save(TaskStore::get($owner, $id), 'failed', $data);
                return new \WP_Error('task_queue', 'La file de relance est indisponible. Réessayez plus tard.');
            }
            return TaskStore::get($owner, $id);
        });
    }

    private static function schedule(int $owner, int $id, int $version): bool
    {
        try {
            if (function_exists('as_schedule_single_action') && as_schedule_single_action(time(), self::RETRY, [$owner, $id, $version], 'triplan-user-tasks', true)) return true;
            if (function_exists('wp_schedule_single_event')) {
                $result = wp_schedule_single_event(time() + 1, self::RETRY, [$owner, $id, $version], true);
                return !is_wp_error($result) && $result !== false;
            }
        } catch (\Throwable $e) { /* Report queue failure, no synchronous external send. */ }
        return false;
    }

    public static function runRetry($owner, $id, $version): void
    {
        $owner = (int) $owner; $id = (int) $id; $version = (int) $version;
        self::locked($owner, $id, static function () use ($owner, $id, $version) {
            $row = TaskStore::get($owner, $id);
            if (!$row || ($row['data']['retry_phase'] ?? '') !== 'queued' || (int) $row['data']['attempts'] !== $version) return;
            $data = $row['data'];
            $allowed = CrmAjaxAccess::recordsAllowed($owner, $data['ids']);
            if (!$allowed) {
                $data['retry_phase'] = ''; $data['errors']['task'] = 'Les droits de cet utilisateur ont changé.';
                TaskStore::save($row, 'failed', $data); return;
            }
            $data['retry_phase'] = 'running'; $data['started_at'] = time();
            if (!TaskStore::save($row, 'running', $data)) return;
            self::$retrying = true;
            $previousUser = (int) get_current_user_id();
            if (function_exists('wp_set_current_user')) wp_set_current_user($owner);
            if (function_exists('set_time_limit')) @set_time_limit(180);
            try {
                // The application retries its source (hook jobs.retry: callable(int $owner, int $id, int $version, array &$data):
                // string status). It updates the receipt data in place, so a failure keeps what the attempt already recorded.
                $retry = Hooks::get('jobs.retry');
                if (!$retry) throw new \RuntimeException('Relance indisponible.');
                $status = $retry($owner, $id, $version, $data);
                $data['retry_phase'] = '';
                if ($status !== 'failed') { $data['errors'] = []; $data['failed_ids'] = []; }
                TaskStore::save(TaskStore::get($owner, $id), $status, $data);
            } catch (\Throwable $e) {
                $data['retry_phase'] = ''; $data['errors']['task'] = self::safeError($e->getMessage());
                TaskStore::save(TaskStore::get($owner, $id), 'failed', $data);
            } finally { self::$retrying = false; if (function_exists('wp_set_current_user')) wp_set_current_user($previousUser); }
        });
    }

    /** Runs a retry step that records its own new receipts (outside the retry that started it). */
    public static function released(callable $callback)
    {
        self::$retrying = false;
        $result = $callback();
        self::$retrying = true;
        return $result;
    }

    private static function locked(int $owner, int $id, callable $callback)
    {
        global $wpdb;
        $db = isset($wpdb) && method_exists($wpdb, 'get_var') && method_exists($wpdb, 'prepare') ? $wpdb : null;
        $key = 'tp_user_task_' . $owner . '_' . $id;
        if ($db && (int) $db->get_var($db->prepare('SELECT GET_LOCK(%s, %d)', $key, 0)) !== 1) return new \WP_Error('task_busy', 'Cette tâche est déjà en cours.');
        try { return $callback(); }
        finally { if ($db) $db->get_var($db->prepare('SELECT RELEASE_LOCK(%s)', $key)); }
    }
}
