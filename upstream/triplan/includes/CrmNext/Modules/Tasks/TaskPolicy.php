<?php
namespace CrmNext\Modules\Tasks;

/** Human work lifecycle. Background delivery receipts keep their existing model. */
final class TaskPolicy
{
    public const STATUSES = ['new'=>'Nouvelle', 'in_progress'=>'En cours', 'blocked'=>'Bloquée',
        'needs_review'=>'À valider', 'canceled'=>'Annulée', 'completed'=>'Terminée'];
    public const PRIORITIES = ['low'=>'Basse', 'normal'=>'Normale', 'high'=>'Haute', 'urgent'=>'Urgente'];
    public const TERMINAL = ['completed', 'canceled'];

    public static function initialStatuses(string $type): array
    {
        $workflow = TaskTypes::workflows()[TaskTypes::get($type)['automation']['kind']??'standard'] ?? null;
        return $workflow ? array_intersect_key(self::STATUSES, array_flip($workflow::initialStatuses())) : self::STATUSES;
    }

    /** Initial state follows the same evidence/review rules as an existing task. */
    public static function initial(array $task, string $status, string $reason): array
    {
        $workflow = TaskTypes::handler($task);
        if (!isset(self::STATUSES[$status]) || ($workflow && !in_array($status,$workflow::initialStatuses(),true))) throw new \InvalidArgumentException('Statut initial indisponible pour ce type de tâche.');
        if ($status === 'new') return $task;
        $reviewer = get_current_user_id() === $task['reviewer_id'];
        if (in_array($status, ['needs_review', 'completed'], true)) {
            $task = self::transition($task, 'in_progress', '', true, false, $reviewer);
            if ($status === 'completed' && $task['reviewer_id']) $task = self::transition($task, 'needs_review', '', true, false, $reviewer);
        }
        return self::transition($task, $status, $reason, true, false, $reviewer);
    }

    public static function transition(array $task, string $status, string $reason, bool $manager, bool $assignee, bool $reviewer): array
    {
        if (!isset(self::STATUSES[$status])) throw new \InvalidArgumentException('Statut inconnu.');
        $from = $task['status'];
        $workflow = TaskTypes::handler($task);
        if ($from === $status) throw new \DomainException('Choisissez un autre statut.',409);
        $allowed = [
            'new'=>['in_progress','blocked','canceled'],
            'in_progress'=>['blocked','needs_review','completed','canceled'],
            'blocked'=>['in_progress','canceled'],
            'needs_review'=>['in_progress','completed','canceled'],
            'completed'=>['in_progress'], 'canceled'=>['in_progress'],
        ];
        if (!in_array($status, $allowed[$from] ?? [], true)) throw new \DomainException('Cette transition n’est pas disponible.', 409);
        if (!$manager && !$assignee && !($reviewer && $from === 'needs_review' && in_array($status,['completed','in_progress'],true))) {
            throw new \RuntimeException('Vous ne pouvez pas modifier ce statut.', 403);
        }
        if (($status === 'canceled' || in_array($from, self::TERMINAL, true)) && !$manager) throw new \RuntimeException('Seul le responsable ou le demandeur peut clôturer ou rouvrir la tâche.', 403);
        if (in_array($status, ['blocked','canceled'], true) || in_array($from, self::TERMINAL, true) || ($from === 'needs_review' && $status === 'in_progress')) {
            if (trim($reason) === '') throw new \InvalidArgumentException('Précisez la raison.');
        }
        if ($status === 'needs_review' && (empty($task['reviewer_id']) || ($workflow && !$workflow::reviewed()))) throw new \InvalidArgumentException('Cette tâche ne prévoit pas de validation par un relecteur.');
        if ($status === 'completed') {
            if ($workflow) {
                $workflow::completable($task);
            } elseif (!empty($task['reviewer_id']) && ($from !== 'needs_review' || !$reviewer)) {
                throw new \RuntimeException('Le relecteur désigné doit valider le travail soumis.', 403);
            }
            if (trim($reason) === '') throw new \InvalidArgumentException('Décrivez le résultat obtenu.');
        }
        $task['status'] = $status;
        $task['status_reason'] = $reason;
        if (in_array($from,self::TERMINAL,true)) {
            $task['outcome']='';
            if ($workflow) $task=$workflow::reopened($task);
        }
        if ($status === 'in_progress' && empty($task['started_at'])) $task['started_at'] = time();
        $task['closed_at'] = in_array($status, self::TERMINAL, true) ? time() : 0;
        if ($status === 'completed') $task['outcome'] = $workflow ? $workflow::outcome($task) : 'fulfilled';
        if ($status === 'canceled' && $workflow) $task = $workflow::canceled($task);
        return $task;
    }

    public static function integer($value, int $min = 1, int $max = 100000): int
    {
        if (filter_var($value, FILTER_VALIDATE_INT) === false || (int)$value < $min || (int)$value > $max) throw new \InvalidArgumentException('Saisissez un nombre entier valide.');
        return (int)$value;
    }

    public static function deadline(string $value): int
    {
        if ($value === '') return 0;
        // Transport is an explicit UTC instant; the client renders in the user's timezone.
        $date = \DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s\Z', $value, new \DateTimeZone('UTC'));
        if (!$date || $date->getTimestamp()<0 || $date->format('Y-m-d\TH:i:s\Z') !== $value) throw new \InvalidArgumentException('Échéance invalide.');
        return $date->getTimestamp();
    }
}
