<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Core\Access\CrmRoles;
use CrmNext\Core\I18n\CrmNextLocale;

/** Built-in and manageable CRM roles: administrator only unless the application adds its own. */
final class RolesTest extends CrmNextTestCase
{
    public function testAdministratorIsTheOnlyBuiltInRole(): void
    {
        self::assertSame(['administrator' => 'Administrateur'], CrmRoles::core());
        self::assertSame(['administrator' => 'Administrateur'], CrmRoles::manageable());
        self::assertSame(['administrator' => 'Administrateur'], CrmRoles::shown());
        self::assertTrue(CrmRoles::isManageable('administrator'));
        self::assertFalse(CrmRoles::isManageable('editor'));
        self::assertTrue(CrmRoles::hasStaffRole(['subscriber', 'administrator']));
        self::assertFalse(CrmRoles::hasStaffRole(['subscriber']));
        self::assertSame('Administrateur', CrmRoles::label('administrator'));
        self::assertSame('Editor', CrmRoles::label('editor'));
    }

    public function testApplicationRolesFollowAdministratorInSeniorityOrder(): void
    {
        Hooks::add('roles.built_in', ['manager' => 'Responsable'], ['agent' => 'Agent']);
        self::assertSame(['administrator' => 'Administrateur', 'manager' => 'Responsable', 'agent' => 'Agent'], CrmRoles::core());
        self::assertTrue(CrmRoles::hasStaffRole(['agent']));
    }

    public function testARenamedRoleKeepsItsNameAndBuiltInNamesFollowTheLanguage(): void
    {
        $this->offerEnglish();
        $this->signIn();
        CrmNextLocale::save('en');
        self::assertSame(['administrator' => 'Administrator'], CrmRoles::shown());
        self::assertSame(['administrator' => 'Administrateur'], CrmRoles::manageable());
        update_option(CrmRoles::LABEL_OPTION, ['administrator' => 'Direction', 'ghost' => 'Fantôme']);
        self::assertSame(['administrator' => 'Direction'], CrmRoles::manageable());
        self::assertSame(['administrator' => 'Direction'], CrmRoles::shown());
    }

    public function testManagingRolesNeedsBothCapabilities(): void
    {
        $this->signIn(7, ['administrator'], ['manage_options']);
        self::assertFalse(CrmRoles::canManage());
        $this->signIn(7, ['administrator'], ['manage_options', 'promote_users']);
        self::assertTrue(CrmRoles::canManage());
    }
}
