<?php
namespace CrmNext\Modules\Tasks;

use CrmNext\Core\App;
use CrmNext\Core\Hooks;
use CrmNext\Modules\Comments\CrmCommentThreads;

/**
 * Bell notifications for team members tagged with « @ » in an internal comment (#1411). They reuse the task inbox
 * tables: one `mention` event per comment (task_id 0) and one row per recipient. The application names the threads
 * that notify (hook tasks.mention_threads); task comments notify through TaskComments, which already owns them.
 */
final class CommentMentions
{
    public const EVENT = 'mention';

    /** Listens to published comments (hook comments.created), once. */
    public static function boot(): void
    {
        if (!in_array([self::class, 'notify'], Hooks::all('comments.created'), true)) Hooks::add('comments.created', [self::class, 'notify']);
    }

    /**
     * Comment post type => {type, label, readable, title?} (hook tasks.mention_threads): the record type of
     * TaskService::recordUrl(), its French label, callable(record id, WP_User): bool (the thread's own admission) and
     * callable(record id): string (else the record's title).
     */
    public static function threads(): array
    {
        $threads = [];
        foreach (Hooks::all('tasks.mention_threads') as $added) $threads = array_merge($threads, $added);
        return $threads;
    }

    public static function message(string $author, string $label, int $id, string $title): string
    {
        $title = trim(html_entity_decode($title, ENT_QUOTES, 'UTF-8'));
        return trim($author ?: 'Un membre de l’équipe') . ' vous a mentionné dans un commentaire — '
            . ($label ?: 'Fiche') . ' #' . $id . ($title !== '' ? ' · ' . $title : '');
    }

    /** Never lets a delivery failure undo or hide the published comment. Retries are idempotent. */
    public static function notify(int $commentId): void
    {
        try { self::deliver($commentId); }
        catch (\Throwable $error) { App::log('comment mentions: ' . $error->getMessage()); }
    }

    private static function deliver(int $commentId): void
    {
        $post = $commentId > 0 ? get_post($commentId) : null;
        $thread = $post ? (self::threads()[$post->post_type] ?? null) : null;
        if (!$thread || $post->post_status !== 'private') return;
        $author = get_current_user_id();
        if ((int) $post->post_author !== $author || CrmCommentThreads::deleted($commentId)) return;
        $objectId = (int) $post->post_parent;
        $recipients = [];
        foreach (CrmCommentThreads::mentions((string) $post->post_content) as $id) {
            $user = $id !== $author ? get_userdata($id) : false;
            // Tagging never grants access: only members who can open the record are told.
            if ($user instanceof \WP_User && ($thread['readable'])($objectId, $user)) $recipients[] = $id;
        }
        if (!$recipients) return;
        $key = 'mention-' . $commentId;
        $hash = hash('sha256', (string) $commentId);
        $title = isset($thread['title']) ? (string) ($thread['title'])($objectId) : (string) get_the_title($objectId);
        $message = self::message((string) (get_userdata($author)->display_name ?? ''), (string) ($thread['label'] ?? ''), $objectId, $title);
        TaskStore::locked($key, static function () use ($key, $hash, $commentId, $post, $recipients, $message) {
            if (TaskStore::receipt(0, $key, self::EVENT, $hash)) return;
            TaskStore::transaction(static function () use ($key, $hash, $commentId, $post, $recipients, $message) {
                $event = TaskStore::event(['id' => 0], $key, self::EVENT, ['comment_id' => $commentId,
                    'comment_type' => $post->post_type, 'request_hash' => $hash]);
                TaskStore::notify($event, ['id' => 0], $recipients, $message);
            });
        });
    }

    /** The bell link, checked as the reader now: revoked access or a deleted comment shows nothing. */
    public static function url(array $payload): string
    {
        $commentId = (int) ($payload['comment_id'] ?? 0);
        $postType = (string) ($payload['comment_type'] ?? '');
        $thread = self::threads()[$postType] ?? null;
        $post = $commentId > 0 && $thread ? get_post($commentId) : null;
        if (!$post || $post->post_type !== $postType || $post->post_status !== 'private' || CrmCommentThreads::deleted($commentId)) {
            throw new \RuntimeException('Commentaire indisponible.', 404);
        }
        $objectId = (int) $post->post_parent;
        if (!($thread['readable'])($objectId, wp_get_current_user())) throw new \RuntimeException('Accès refusé.', 403);
        $base = TaskService::recordUrl((string) ($thread['type'] ?? ''), $objectId);
        if ($base === '') throw new \RuntimeException('Fiche sans lien.', 404);
        return add_query_arg('comment_id', $commentId, $base);
    }
}
