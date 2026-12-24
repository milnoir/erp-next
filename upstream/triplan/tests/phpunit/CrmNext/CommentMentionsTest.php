<?php
namespace CrmNext\Tests;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Hooks;
use CrmNext\Modules\Comments\ObjectComments;
use CrmNext\Modules\Tasks\{CommentMentions, TaskComments, TaskModule, TaskService, TaskStore};

/** An application's own thread: private comments on its records of type « note ». */
final class NoteComments extends ObjectComments
{
    public const POST_TYPE = 'note_comment';
    protected const OBJECT_TYPE = 'note';
    protected const SLUG = 'note';
    protected const FILE_NONCE = 'note-file-';
}

/** The task tables in memory: the queries that publishing a comment and reading the bell run. */
final class MentionDatabase
{
    public string $prefix = 'wp_';
    public string $posts = 'wp_posts';
    public string $postmeta = 'wp_postmeta';
    public int $insert_id = 0;
    /** @var array<string,list<array>> */
    public array $rows = [];

    public function prepare($query, ...$args) { return vsprintf(str_replace(['%s', '%d'], ["'%s'", '%d'], $query), $args); }
    public function query($query) { return 1; }

    public function get_var($query)
    {
        if (str_contains($query, '_LOCK(')) return 1;
        if (str_contains($query, 'SELECT ENGINE')) return 'InnoDB';
        preg_match("/post_name='([^']+)'/", $query, $match);
        foreach ($match ? $GLOBALS['_wp_stubs']['posts'] ?? [] : [] as $id => $post) if (($post['post_name'] ?? '') === $match[1]) return $id;
        return null;
    }

    public function get_row($query, $mode = null)
    {
        preg_match("/task_id=(\d+) AND request_key='([^']+)'/", $query, $match);
        foreach ($this->rows[TaskStore::table('events')] ?? [] as $row) if ($row['task_id'] === (int) $match[1] && $row['request_key'] === $match[2]) return $row;
        return null;
    }

    public function get_results($query, $mode = null)
    {
        if (preg_match('/user_id=(\d+) AND read_at=0/', $query, $match)) {
            return array_reverse(array_values(array_filter($this->rows[TaskStore::table('notifications')] ?? [], static fn(array $row): bool => $row['user_id'] === (int) $match[1] && !$row['read_at'])));
        }
        preg_match('/WHERE id IN \(([\d,]+)\)/', $query, $match);
        return array_values(array_filter($this->rows[TaskStore::table('events')] ?? [], static fn(array $row): bool => in_array((string) $row['id'], explode(',', $match[1] ?? ''), true)));
    }

    public function insert($table, $row)
    {
        $this->rows[$table][] = ['id' => ++$this->insert_id] + $row;
        return 1;
    }

    public function replace($table, $row) { return $this->insert($table, $row); }
    public function delete($table, $where) { return 1; }
}

/**
 * Who a « @ » tag in a comment notifies, and what the bell then shows (#1411, #1434, #1454): the comments and tasks
 * modules with an application that declares one thread. Ada (1) is an administrator; Bilal (7) reads tasks and
 * notes; Chloé (8) and David (9) read tasks only.
 */
final class CommentMentionsTest extends CrmNextTestCase
{
    private const NOTE = 501;
    private const HOME = 'https://crm-next.test';
    private $savedWpdb;

    protected function setUp(): void
    {
        parent::setUp();
        $this->savedWpdb = $GLOBALS['wpdb'];
        $GLOBALS['wpdb'] = new MentionDatabase();
        $GLOBALS['_wp_stubs']['home_url'] = self::HOME;
        // A post keeps its type, status, parent, author and metadata, as wp_insert_post() does.
        $GLOBALS['_wp_stubs']['after_insert_post'] = static function (int $id, array $post): void {
            foreach (['post_type' => 'post_types', 'post_status' => 'post_status', 'post_parent' => 'post_parent', 'post_author' => 'post_author'] as $field => $store) $GLOBALS['_wp_stubs'][$store][$id] = $post[$field] ?? 0;
            foreach ($post['meta_input'] ?? [] as $key => $value) update_post_meta($id, $key, $value);
        };
        foreach ([1 => ['Ada', 'administrator'], 7 => ['Bilal', 'editor'], 8 => ['Chloé', 'author'], 9 => ['David', 'author']] as $id => [$name, $role]) {
            $user = new \WP_User($id);
            $user->display_name = $name;
            $user->roles = [$role];
            // The second store: an application's bootstrap may keep the tasks module on stubs of its own (Triplan's field suite).
            $GLOBALS['_wp_stubs']['users_by_id'][$id] = $GLOBALS['_wp_stubs']['assignment_users'][$id] = $user;
        }
        $this->allow('editor', ['organisation', 'organisation.tasks', 'relations', 'relations.notes']);
        $this->allow('author', ['organisation', 'organisation.tasks']);
        Hooks::provide('access.record_permission', static fn(int $id): string => get_post_type($id) === 'note' ? 'relations.notes' : '');
        $GLOBALS['_wp_stubs']['post_types'][self::NOTE] = 'note';
        $GLOBALS['_wp_stubs']['titles'][self::NOTE] = 'Réunion &amp; suivi';
        CommentMentions::boot();
        $this->actAs(1);
    }

    protected function tearDown(): void
    {
        $GLOBALS['wpdb'] = $this->savedWpdb;
        $_POST = [];
        parent::tearDown();
    }

    private function allow(string $role, array $permissions): void
    {
        $GLOBALS['_wp_options'][CrmAccess::OPTION][$role] = ['allowed' => true, 'permissions' => $permissions, 'protected' => false];
    }

    private function actAs(int $id): void
    {
        $this->signIn($id, $GLOBALS['_wp_stubs']['users_by_id'][$id]->roles);
    }

    /** The application declares the notes' thread; its readers are the notes' own (ObjectComments::readableBy()). */
    private function declareThread(): void
    {
        Hooks::add('tasks.mention_threads', [NoteComments::POST_TYPE => ['type' => 'note', 'label' => 'Note', 'readable' => [NoteComments::class, 'readableBy']]]);
    }

    private function declarePath(): void
    {
        Hooks::add('tasks.record_paths', ['note' => 'notes?note_id=']);
    }

    private static function tags(int ...$ids): string
    {
        return '<p>' . implode(' ', array_map(static fn(int $id): string => '<span class="crm-mention" data-mention-id="' . $id . '" data-mention-label="M' . $id . '">@M' . $id . '</span>', $ids)) . ' à relire.</p>';
    }

    private function comment(string $key, int ...$tagged): int
    {
        return NoteComments::create(self::NOTE, self::tags(...$tagged), $key)['id'];
    }

    /** The stored notifications as [user, message], without the task's own creation notice. */
    private function notified(): array
    {
        $rows = array_filter($GLOBALS['wpdb']->rows[TaskStore::table('notifications')] ?? [], static fn(array $row): bool => !str_starts_with($row['message'], 'Nouvelle tâche'));
        return array_values(array_map(static fn(array $row): array => [$row['user_id'], $row['message']], $rows));
    }

    /** What a member's bell shows, newest first, as [message, link]. */
    private function bell(int $user): array
    {
        $this->actAs($user);
        $_POST = ['nonce' => 'test', 'operation' => 'list'];
        TaskModule::inboxAjax();
        self::assertTrue($GLOBALS['_wp_response']['success']);
        return array_map(static fn(array $row): array => [$row['message'], $row['url']], $GLOBALS['_wp_response']['data']['rows']);
    }

    public function testATagInATaskCommentNotifiesTheTaggedParticipant(): void
    {
        $task = TaskService::create(['title' => 'Relire le devis', 'type' => 'general', 'owner_id' => 7, 'assignee_ids' => [7, 8]], 'task-request-000001');
        // Bilal takes part and is tagged; Chloé takes part; David is tagged but does not take part.
        $comment = TaskComments::create($task['id'], self::tags(7, 9), 'comment-request-0001')['id'];
        $mention = 'Ada vous a mentionné dans un commentaire — Tâche #' . $task['id'] . ' · Relire le devis';
        self::assertEqualsCanonicalizing([[7, $mention], [8, 'Nouveau commentaire : Relire le devis']], $this->notified());
        self::assertSame([$mention, self::HOME . '/CRM/tasks?task_id=' . $task['id'] . '&comment_id=' . $comment], $this->bell(7)[0]);
        self::assertSame([], $this->bell(9));
    }

    public function testATagInADeclaredThreadNotifiesOnlyThoseWhoReadTheRecord(): void
    {
        $this->declarePath();
        $this->comment('comment-request-0001', 7);
        self::assertSame([], $this->notified(), 'A thread the application does not declare notifies no one.');
        $this->declareThread();
        // Bilal twice, Chloé who cannot open the notes, the author and an unknown account.
        $comment = $this->comment('comment-request-0002', 7, 7, 8, 1, 999);
        $message = 'Ada vous a mentionné dans un commentaire — Note #' . self::NOTE . ' · Réunion & suivi';
        self::assertSame([[7, $message]], $this->notified());
        self::assertSame($comment, $this->comment('comment-request-0002', 7, 7, 8, 1, 999));
        self::assertCount(1, $this->notified(), 'A repeated request notifies once.');
        self::assertSame([[$message, self::HOME . '/CRM/notes?note_id=' . self::NOTE . '&comment_id=' . $comment]], $this->bell(7));
        self::assertSame([], $this->bell(8));
        // The bell checks the reader again.
        $this->allow('editor', ['organisation', 'organisation.tasks']);
        self::assertSame([], $this->bell(7), 'Access lost since.');
        $this->allow('editor', ['relations', 'relations.notes']);
        self::assertCount(1, $this->bell(7));
        update_post_meta($comment, '_crm_comment_deleted', ['by' => 1]);
        self::assertSame([], $this->bell(7), 'Comment deleted since.');
    }

    public function testReadableByAsksTheRecordTypeItsStatusAndTheReadersRights(): void
    {
        [$reader, $other] = [$GLOBALS['_wp_stubs']['users_by_id'][7], $GLOBALS['_wp_stubs']['users_by_id'][8]];
        // The current user's own rights (Ada, administrator) never count for the reader.
        self::assertTrue(NoteComments::readableBy(self::NOTE, $reader));
        self::assertFalse(NoteComments::readableBy(self::NOTE, $other));
        self::assertFalse(NoteComments::readableBy(0, $reader));
        self::assertFalse(NoteComments::readableBy(self::NOTE + 1, $reader), 'Another type of record.');
        $GLOBALS['_wp_stubs']['post_status'][self::NOTE] = 'trash';
        self::assertFalse(NoteComments::readableBy(self::NOTE, $reader));
    }

    public function testAFailingListenerKeepsTheCommentAndTheOtherListeners(): void
    {
        $heard = [];
        Hooks::add('comments.created', static function (): void { throw new \RuntimeException('listener down'); }, static function (int $id) use (&$heard): void { $heard[] = $id; });
        $comment = $this->comment('comment-request-0001', 7);
        self::assertSame([$comment], $heard);
        self::assertSame(NoteComments::POST_TYPE, get_post_type($comment));
    }

    public function testAMentionOfARecordWithoutAPathStaysOutOfTheBell(): void
    {
        $this->declareThread();
        $this->comment('comment-request-0001', 7);
        self::assertCount(1, $this->notified());
        self::assertSame([], $this->bell(7));
        $this->declarePath();
        self::assertCount(1, $this->bell(7));
    }

    public function testANoticeWithoutATaskShowsOnlyWithTheLinkItsReaderMayOpen(): void
    {
        $this->declareThread();
        $this->declarePath();
        $comment = $this->comment('comment-request-0001', 7);
        Hooks::add('tasks.notice_links', 'not a list', ['reminder' => static function (array $payload): string {
            if (get_current_user_id() === 8) throw new \RuntimeException('Accès refusé.', 403);
            return get_current_user_id() === 9 ? '' : self::HOME . '/CRM/planning?month=' . $payload['month'];
        }]);
        // The core's own link of a mention always wins.
        Hooks::add('tasks.notice_links', ['mention' => static fn(array $payload): string => self::HOME . '/CRM/replaced']);
        foreach (['reminder' => 'Planning à remplir', 'unknown' => 'Type sans lien'] as $type => $message) {
            TaskStore::notify(TaskStore::event(['id' => 0], 'notice-' . $type, $type, ['month' => '2027-03']), ['id' => 0], [7, 8, 9], $message);
        }
        self::assertSame([['Planning à remplir', self::HOME . '/CRM/planning?month=2027-03'],
            ['Ada vous a mentionné dans un commentaire — Note #' . self::NOTE . ' · Réunion & suivi', self::HOME . '/CRM/notes?note_id=' . self::NOTE . '&comment_id=' . $comment]], $this->bell(7));
        self::assertSame([], $this->bell(8), 'A link that fails hides the row.');
        self::assertSame([], $this->bell(9), 'An empty link hides the row.');
    }
}
