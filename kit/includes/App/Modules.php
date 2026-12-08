<?php
namespace {{PHP_NAMESPACE}}\App;

use CrmNext\Core\Hooks;

/** The project's registrations for the generic CRM Next modules it copied (each only when present). */
final class Modules
{
    public static function register(): void
    {
        if (class_exists(\CrmNext\Modules\RichEditor\CrmRichContent::class)) self::richEditor();
        if (class_exists(\CrmNext\Modules\Tasks\TaskModule::class)) self::tasks();
        if (class_exists(\CrmNext\Modules\Users\CrmUsers::class)) self::users();
        if (class_exists(\CrmNext\Modules\PersonalPages\CrmNextPersonal::class)) self::personalPages();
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
}
