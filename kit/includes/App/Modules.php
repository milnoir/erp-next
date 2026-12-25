<?php
namespace {{PHP_NAMESPACE}}\App;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Hooks;
use CrmNext\Core\I18n\CrmNextLocale;

/** The project's registrations for the generic CRM Next modules it copied (each only when present). */
final class Modules
{
    public static function register(): void
    {
        if (class_exists(\CrmNext\Modules\RichEditor\CrmRichContent::class)) self::richEditor();
        if (class_exists(\CrmNext\Modules\Tasks\TaskModule::class)) self::tasks();
        if (class_exists(\CrmNext\Modules\Users\CrmUsers::class)) self::users();
        if (class_exists(\CrmNext\Modules\PersonalPages\CrmNextPersonal::class)) self::personalPages();
        if (class_exists(\CrmNext\Modules\Dashboards\CrmNextDashboards::class)) self::dashboards();
        if (class_exists(\CrmNext\Modules\Contacts\CrmNextContacts::class)) self::contacts();
        Hooks::add('renderer.config', [self::class, 'creationTypes']);
    }

    /**
     * The « Créer » menu (CrmNextConfig.creationTypes): the record kinds of the copied modules the user may open.
     * Add the project's own kinds here, each with a create form (CrmCreate.register) and a create spec in its kind.
     */
    public static function creationTypes(array $config): array
    {
        $types = [];
        if (class_exists(\CrmNext\Modules\Contacts\CrmNextContacts::class) && \CrmNext\Modules\Contacts\CrmNextContacts::allowed()) {
            $types['contact'] = ['label' => CrmNextLocale::t('Contact'), 'icon' => 'fa-address-card'];
        }
        if (class_exists(\CrmNext\Modules\Tasks\TaskModule::class) && CrmAccess::allows(\CrmNext\Modules\Tasks\TaskAccess::PERMISSION)) {
            $types['task'] = ['label' => CrmNextLocale::t('Tâche'), 'icon' => 'fa-list-check'];
        }
        return ['creationTypes' => $types];
    }

    private static function richEditor(): void
    {
        // Images in task descriptions and task comments are private; other scopes are refused until the
        // project registers its own records.
        Hooks::add('rich.scopes', [self::class, 'richScope']);
        Hooks::add('rich.private_scopes', 'task', 'task-comment');
        if (class_exists(\CrmNext\Modules\Users\CrmUserIdentity::class)) {
            Hooks::provide('users.phone', [\CrmNext\Modules\Users\CrmUserIdentity::class, 'phone']);
        }
    }

    /** True: private scope, false: public, null: not this project's scope (refused); throws to refuse. */
    public static function richScope(string $scope, int $id = 0): ?bool
    {
        if (in_array($scope, ['task', 'task-comment'], true) && class_exists(\CrmNext\Modules\Tasks\TaskService::class)) {
            \CrmNext\Modules\Tasks\TaskService::read($id);
            return true;
        }
        return null;
    }

    private static function tasks(): void
    {
        // CRM pages a task can link to: the navigation tree's pages.
        Hooks::provide('tasks.pages', static function (): array {
            $pages = [];
            foreach (Navigation::tree() as $group) {
                foreach ($group['items'] as $item) $pages[] = ['key' => $item['permission'], 'label' => $item['label'], 'url' => $item['href']];
            }
            return $pages;
        });
    }

    private static function users(): void
    {
        // The staff password page, on the sign-in card and from its « Mot de passe oublié ? » link.
        Hooks::add('renderer.sign_in_pages', ['password' => [\CrmNext\Modules\Users\CrmPassword::class, 'page']]);
        Hooks::provide('signin.forgot_url', static fn() => \CrmNext\Modules\Users\CrmPassword::url(['forgot' => '1']));
    }

    private static function personalPages(): void
    {
        Hooks::provide('renderer.avatar_url', [\CrmNext\Modules\PersonalPages\CrmAvatar::class, 'url']);
        // The email change confirmation, on the sign-in card.
        Hooks::add('renderer.sign_in_pages', ['profile-verify' => [\CrmNext\Modules\PersonalPages\CrmProfile::class, 'verifyPage']]);
    }

    private static function dashboards(): void
    {
        // KICKOFF: one example dashboard on the « dashboard » page; replace its blocks and indicators with the
        // project's own (hooks dashboards.* in docs/crm-next-core.md, « PHP hooks »). Each indicator stays in the
        // project's services.
        Hooks::add('dashboards.pages', ['overview' => ['page' => 'dashboard', 'label' => 'Vue d’ensemble']]);
        Hooks::provide('dashboards.definitions', [self::class, 'dashboardBlocks']);
        Hooks::provide('dashboards.block', [self::class, 'dashboardBlock']);
    }

    /**
     * The example dashboard's blocks: a period's figures and their trend (hook dashboards.definitions).
     *
     * KICKOFF: give each block enough rows for its content on a phone. One that is too low grows once its figures
     * arrive, and pushes the block below.
     */
    public static function dashboardBlocks(string $page): array
    {
        $today = current_time('Y-m-d');
        $range = ['start' => substr($today, 0, 8) . '01', 'end' => $today];
        return [
            ['id' => 'activity', 'title' => 'Activité', 'kind' => 'metrics', 'cols' => 4, 'rows' => 9,
             'controls' => ['range'], 'defaults' => $range, 'options' => []],
            ['id' => 'trend', 'title' => 'Créés et terminés', 'kind' => 'chart', 'cols' => 8, 'rows' => 9,
             'controls' => ['range', 'type'], 'defaults' => $range + ['type' => 'line'],
             'options' => ['type' => ['line' => 'Courbe', 'bar' => 'Histogramme']]],
        ];
    }

    private static function contacts(): void
    {
        // KICKOFF: the phone country codes the project accepts; the first is a new phone's. The contacts keep the module's
        // own statuses (Nouveau, Actif, Inactif) unless the project provides contacts.statuses.
        Hooks::provide('contacts.phone_countries', static fn() => [
            ['code' => '+33', 'country' => 'France', 'label' => 'France (+33)'],
            ['code' => '+212', 'country' => 'Maroc', 'label' => 'Maroc (+212)'],
        ]);
    }

    /**
     * The example's indicators: none yet, and the block says so (hook dashboards.block).
     *
     * KICKOFF: a figure is CrmNextDashboards::metric(key, label, value, format, currency, detail). Two optional hints
     * place it: + ['share' => true] for a part of a whole (a bar, with its detail under it) and, in a group,
     * + ['lead' => true] for the big number that starts a column; the figures after it are its lines.
     */
    public static function dashboardBlock(string $page, string $id, array $filters, array $definition): array
    {
        return ['notices' => ['Exemple : les indicateurs du projet restent à brancher.']];
    }
}
