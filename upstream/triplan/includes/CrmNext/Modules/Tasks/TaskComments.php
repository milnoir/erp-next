<?php
namespace CrmNext\Modules\Tasks;

final class TaskComments extends \CrmNext\Modules\Comments\ObjectComments
{
    public const POST_TYPE = 'task_comment';
    protected const OBJECT_TYPE = 'tp_task';
    protected const SLUG = 'task';
    protected const FILE_NONCE = 'task-file-';
    public static function authorize(int $objectId): void { TaskService::read($objectId); }

    public static function create(int $objectId, string $html, string $requestKey, array $files = [], int $replyTo = 0): array
    {
        $comment=parent::create($objectId,$html,$requestKey,$files,$replyTo);
        // The parent's durable comment token lets a retry recover both writes if delivery fails.
        TaskStore::locked((string)$objectId,static function() use($objectId,$comment){
            $task=TaskService::read($objectId);$key='comment-'.$comment['id'];$hash=hash('sha256',(string)$comment['id']);
            if (TaskStore::receipt($objectId,$key,'comment',$hash)) return;
            TaskStore::transaction(static function() use($task,$key,$hash,$comment){
                $event=TaskStore::event($task,$key,'comment',['comment_id'=>$comment['id'],'request_hash'=>$hash]);
                TaskStore::notify($event,$task,TaskStore::participants($task),'Nouveau commentaire : '.$task['title']);
            });
        });
        return $comment;
    }
}
