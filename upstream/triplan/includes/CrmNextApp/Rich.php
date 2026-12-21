<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Hooks;
use TriplanCRM\Services\{ContactComments, EditionComments, PrestataireWorkspace};

/** Triplan's rich editor scopes and comment storage (CrmNext\Modules\RichEditor, Comments), moved unchanged (#1048). */
final class Rich
{
    public static function register(): void
    {
        Hooks::add('rich.scopes', [self::class, 'authorizeScope']);
        Hooks::add('rich.private_scopes', 'business', 'prestataire', 'contact-comment', 'edition-comment', 'task', 'task-comment', 'room-comment');
        Hooks::provide('users.phone', [\CrmNext\Modules\Users\CrmUserIdentity::class, 'phone']);
    }

    /** True for private images (comments, tasks, providers), false for public content images; refused otherwise. */
    public static function authorizeScope(string $scope, int $id = 0): bool
    {
        if ($scope === 'business') {
            \TriplanCRM\Support\Business\LeadComments::authorize($id);
            return true;
        }
        if (in_array($scope, ['task', 'task-comment'], true)) {
            \TriplanCRM\Services\Assignments\TaskService::read($id);
            return true;
        }
        if (in_array($scope, ['contact-comment', 'edition-comment'], true)) {
            ($scope === 'contact-comment' ? ContactComments::class : EditionComments::class)::authorize($id);
            return true;
        }
        if ($scope === 'room-comment') {
            \TriplanCRM\Services\Rooming\RoomComments::authorize($id);
            return true;
        }
        if ($scope === 'prestataire' && CrmAccess::allows('organisation.prestataires')) {
            PrestataireWorkspace::authorize($id);
            return true;
        }
        $permissions = ['destination'=>'organisation.destination', 'activity'=>'organisation.activities',
            'edition'=>'organisation.editions', 'email'=>'configuration.emails', 'options'=>'configuration.triplan-options',
            'product'=>'commerce.commerce-catalog', 'seo'=>'configuration.seo', 'campaign'=>'marketing.campaigns'];
        if (!isset($permissions[$scope]) || !CrmAccess::allows($permissions[$scope])
            || ($scope === 'options' && !current_user_can('manage_options'))) throw new \RuntimeException('Accès refusé.', 403);
        return false;
    }
}
