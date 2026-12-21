<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Modules\Menus\CrmMenus;

/** Menus without the application's pages, creation types or path rules (hooks menus.* and navigation.*). */
final class MenusTest extends CrmNextTestCase
{
    public function testIconsAreTheSharedFontAwesomeCatalogue(): void
    {
        $catalogue = json_decode((string) file_get_contents(TestRegistration::path() . 'assets/data/menu-icons.json'), true);
        $icons = CrmMenus::icons();
        self::assertNotEmpty($catalogue);
        self::assertSame(array_keys($catalogue), array_keys($icons));
        // An application may append search words (hook menus.icon_labels); the catalogue's own words come first.
        self::assertSame([], array_keys(array_filter($catalogue, static fn($words, $icon) => !str_starts_with($icons[$icon], $words), ARRAY_FILTER_USE_BOTH)));
    }

    public function testNoTargetIsALocalPathWithoutTheApplicationsRule(): void
    {
        self::assertSame('', CrmMenus::path('/CRM/home'));
        Hooks::provide('navigation.normalize', static fn(string $url, string $scope): string => $scope === 'team' && str_starts_with($url, '/CRM/') ? $url : '');
        self::assertSame('/CRM/home', CrmMenus::path('/CRM/home'));
        self::assertSame('', CrmMenus::path('https://example.test/CRM/home'));
    }

    public function testPagesComeFromTheApplicationWithoutTheMenuBuilder(): void
    {
        self::assertSame([], CrmMenus::pages());
        Hooks::provide('menus.pages', static fn(): array => [['title' => 'Accueil', 'url' => '/CRM/home'], ['title' => 'Menus', 'url' => '/CRM/menu-builder']]);
        self::assertSame([['title' => 'Accueil', 'url' => '/CRM/home']], CrmMenus::pages());
    }

    public function testWithoutCreationTypesOnlyTheCoreActionsAreOffered(): void
    {
        self::assertSame([
            ['value' => 'create', 'label' => 'Ouvrir le menu de création', 'icon' => 'fa-solid fa-plus'],
            ['value' => 'toggle-nav', 'label' => 'Ouvrir / réduire le menu', 'icon' => 'fa-solid fa-bars'],
            ['value' => 'logout', 'label' => 'Se déconnecter', 'icon' => 'fa-solid fa-right-from-bracket'],
        ], CrmMenus::actions());
    }

    public function testTheLogoutActionOpensThePlainSignOutLink(): void
    {
        // #1510: the menu's link reaches the page as JSON, like the configuration's logoutUrl.
        Hooks::provide('navigation.logout_url', static fn(): string => 'https://example.test/wp-login.php?action=logout&amp;_wpnonce=n1');
        $id = CrmMenus::save(['name' => 'Sortie', 'surfaces' => ['header' => [], 'desktop' => [CrmMenus::item('out', 'Se déconnecter', 'fa-solid fa-right-from-bracket', 'action', 'logout')], 'mobile' => []]], 0);
        Hooks::add('roles.built_in', ['agent' => 'Agent']);
        CrmMenus::assign('agent', $id);
        $this->signIn(7, ['agent']);
        self::assertSame('https://example.test/wp-login.php?action=logout&_wpnonce=n1', CrmMenus::current()['desktop'][0]['href']);
    }

    public function testItemsAndTheProtectedSettingsMenu(): void
    {
        $builder = CrmMenus::item('menu-builder', 'Menus', 'fa-solid fa-bars-staggered', 'url', '/CRM/menu-builder');
        self::assertSame(['id' => 'menu-builder', 'title' => 'Menus', 'show_title' => true, 'icon' => 'fa-solid fa-bars-staggered', 'type' => 'url', 'target' => '/CRM/menu-builder', 'children' => []], $builder);
        self::assertSame(CrmMenus::item('settings', 'Configuration', 'fa-solid fa-sliders', 'submenu', '', [$builder]), CrmMenus::protectedSettings());
        $tree = [['page' => 'home'], ['children' => [['children' => [['page' => 'tasks']]]]]];
        self::assertTrue(CrmMenus::showsPage($tree, 'tasks'));
        self::assertFalse(CrmMenus::showsPage($tree, 'users'));
    }
}
