<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Core\I18n\CrmNextLocale;
use CrmNext\Modules\Tasks\TaskTypes;

/** The task type catalogue with the core's defaults: one general type, no workflows, no linked objects. */
final class TaskTypesTest extends CrmNextTestCase
{
    private const GENERAL = ['id' => 'general', 'title' => 'Tâche générale', 'icon' => 'fa-list-check', 'color' => '#64748b', 'version' => 1, 'active' => true,
        'allow_objects' => true, 'object_types' => [], 'fields' => [], 'title_rule' => ['enabled' => false, 'template' => ''], 'automation' => ['kind' => 'standard']];

    public function testTheGeneralTypeIsTheOnlyBuiltInOne(): void
    {
        self::assertSame(['general' => self::GENERAL], TaskTypes::defaults());
        self::assertSame(['general' => self::GENERAL], TaskTypes::all());
        self::assertSame(['general' => 'Tâche générale'], TaskTypes::labels());
        self::assertNull(TaskTypes::get('visit'));
    }

    public function testApplicationTypesComeAfterTheGeneralOneWithTheSameBase(): void
    {
        Hooks::add('tasks.default_types', ['review' => ['id' => 'review', 'title' => 'Relecture', 'icon' => 'fa-file-lines', 'color' => '#123456', 'automation' => ['kind' => 'review']]]);
        $types = TaskTypes::defaults();
        self::assertSame(['general', 'review'], array_keys($types));
        self::assertSame(['kind' => 'review'], $types['review']['automation']);
        self::assertSame(1, $types['review']['version']);
        self::assertSame([], $types['review']['fields']);
    }

    public function testSavedDefinitionsReplaceTheDefaultsWithoutTheirReceipt(): void
    {
        $renamed = ['title' => 'Tâche simple', 'version' => 2] + self::GENERAL;
        $custom = ['id' => 'custom_0123456789ab', 'title' => 'Appel', 'icon' => 'fa-phone'] + self::GENERAL;
        update_option(TaskTypes::OPTION, ['general' => $renamed + ['_receipt' => ['key' => 'k', 'hash' => 'h']], 'custom_0123456789ab' => $custom]);
        self::assertSame(['general' => $renamed, 'custom_0123456789ab' => $custom], TaskTypes::all());
        self::assertSame(['general' => 'Tâche simple', 'custom_0123456789ab' => 'Appel'], TaskTypes::labels());
    }

    public function testWithoutWorkflowsOrRelationTypesEveryTaskIsStandard(): void
    {
        $task = ['type' => 'general', 'type_definition' => self::GENERAL];
        self::assertSame([], TaskTypes::relationTypes());
        self::assertSame([], TaskTypes::workflows());
        self::assertSame('standard', TaskTypes::workflow($task));
        self::assertSame('standard', TaskTypes::workflow(['type' => 'review']));
        self::assertNull(TaskTypes::handler($task));
        self::assertNull(TaskTypes::operation('anything'));
        self::assertSame([], TaskTypes::objectTypes(self::GENERAL));
        Hooks::add('tasks.relation_types', ['contact' => 'Contact', 'project' => 'Projet']);
        self::assertSame(['contact', 'project'], TaskTypes::objectTypes(self::GENERAL));
        self::assertSame(['project'], TaskTypes::objectTypes(['object_types' => ['project']] + self::GENERAL));
        self::assertSame([], TaskTypes::objectTypes(['allow_objects' => false] + self::GENERAL));
    }

    public function testBuiltInTitlesFollowTheLanguageUntilRenamed(): void
    {
        $this->offerEnglish();
        $this->signIn();
        CrmNextLocale::save('en');
        self::assertSame('General task', TaskTypes::shown(TaskTypes::all())['general']['title']);
        self::assertSame('Tâche simple', TaskTypes::shown(['general' => ['title' => 'Tâche simple']])['general']['title']);
        self::assertSame(['custom' => ['title' => 'Tâche générale']], TaskTypes::shown(['custom' => ['title' => 'Tâche générale']]));
    }
}
