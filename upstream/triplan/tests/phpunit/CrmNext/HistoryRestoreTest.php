<?php
namespace CrmNext\Tests;

use CrmNext\Core\History\{ObjectSnapshot, RestorePolicy};
use CrmNext\Core\Hooks;

/** A value hidden in the history never returns to a record, whatever the application restores (#1903). */
final class HistoryRestoreTest extends CrmNextTestCase
{
    public function testAMaskedValueIsRefusedBeforeTheApplicationsPolicy(): void
    {
        Hooks::provide('history.restore_policy', static fn(): string => '');
        self::assertSame('', RestorePolicy::reason('note', 'meta:note_text', ['Texte']));
        self::assertNotSame('', RestorePolicy::reason('note', 'meta:note_text', ['Texte', ObjectSnapshot::MASKED]));
        $record = static fn(string $title, string $text): array => ['type' => 'note', 'id' => 7, 'fields' => ['post:post_title' => $title, 'meta:note_text' => [$text]]];
        $changes = RestorePolicy::preview($record('Aujourd’hui', 'Nouveau'), $record('Avant', ObjectSnapshot::MASKED));
        self::assertTrue($changes['post:post_title']['restorable']);
        self::assertFalse($changes['meta:note_text']['restorable']);
    }

    public function testAMaskedValueIsRefusedWithoutAPolicy(): void
    {
        self::assertSame('', RestorePolicy::reason('note', 'post:post_title', 'Avant'));
        self::assertNotSame('', RestorePolicy::reason('note', 'post:post_title', ObjectSnapshot::MASKED));
    }
}
