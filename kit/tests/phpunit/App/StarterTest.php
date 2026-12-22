<?php
namespace {{PHP_NAMESPACE}}\Tests\App;

use CrmNext\Core\Access\{CrmAccess, CrmAjaxAccess};
use CrmNext\Core\Hooks;
use CrmNext\Core\I18n\CrmNextLocale;
use CrmNext\Core\Renderer\CrmNext;
use PHPUnit\Framework\TestCase;
use {{PHP_NAMESPACE}}\App\{Access, Modules, Plugin, Shell};

/** The plugin starts CRM Next with the project's registrations (includes/App/) and the copied modules. */
final class StarterTest extends TestCase
{
    private static function modules(): array
    {
        return json_decode(file_get_contents(dirname(__DIR__, 3) . '/crm-next.lock.json'), true)['modules'];
    }

    private static function has(string $module): bool
    {
        return in_array($module, self::modules(), true);
    }

    protected function setUp(): void
    {
        parent::setUp();
        // The crm-next suite resets the stub state between its tests.
        $GLOBALS['_wp_stubs']['home_url'] = 'https://site.test';
    }

    private static function hooked(string $hook, $callback): bool
    {
        foreach ($GLOBALS['wp_test']['hooks'][$hook] ?? [] as [$registered]) if ($registered === $callback) return true;
        return false;
    }

    public function testProjectNameRootAndBrand(): void
    {
        $root = (Hooks::get('app.root'))();
        $this->assertSame(Shell::NAME, Hooks::get('app.name'));
        $this->assertSame(realpath(dirname(__DIR__, 3)), realpath($root['path']));
        $this->assertSame(plugin_dir_url(dirname(__DIR__, 3) . '/{{PLUGIN_MAIN_FILE}}'), $root['url']);
        $brand = CrmNext::brand();
        $this->assertSame(Shell::NAME, $brand['name']);
        $this->assertSame(Shell::NAME, $brand['team']);
        $this->assertSame(mb_strtoupper(mb_substr(Shell::NAME, 0, 1)), $brand['teamInitial']);
        $this->assertSame('', $brand['environment']);
    }

    public function testCoreServicesStart(): void
    {
        $this->assertTrue(self::hooked('template_redirect', [\CrmNext\Core\Auth\CrmLoginFlow::class, 'handleCrmLoginRequest']));
        $this->assertTrue(self::hooked('template_redirect', [CrmAccess::class, 'guardPage']));
        $this->assertTrue(self::hooked('template_redirect', [Plugin::class, 'render']));
        $this->assertTrue(self::hooked('admin_init', [CrmAjaxAccess::class, 'guard']));
        $this->assertTrue(self::hooked('wp_ajax_triplan_record_presence', [\CrmNext\Core\Presence\RecordPresence::class, 'handle']));
        $this->assertTrue(self::hooked('wp_ajax_triplan_object_history', [\CrmNext\Core\History\HistoryAdmin::class, 'handle']));
        $this->assertTrue(self::hooked('wp_ajax_triplan_next_workspace_preferences', [\CrmNext\Core\Preferences\CrmNextWorkspacePreferences::class, 'request']));
    }

    public function testModuleServicesStartOnlyWhenCopied(): void
    {
        $this->assertTrue(self::has('menus'), 'menus is always copied: the core draws navigation from it');
        $this->assertArrayHasKey('wp_ajax_crm_menus_list', $GLOBALS['wp_test']['hooks']);
        $services = [
            'tasks' => ['wp_ajax_triplan_assignments', ['CrmNext\Modules\Tasks\TaskModule', 'ajax']],
            'users' => ['wp_ajax_crm_invite_user', ['CrmNext\Modules\Users\CrmUsers', 'inviteRequest']],
            'personal-pages' => ['wp_ajax_crm_profile_request', ['CrmNext\Modules\PersonalPages\CrmProfile', 'request']],
            'rich-editor' => ['wp_ajax_triplan_rich_image', ['CrmNext\Modules\RichEditor\CrmRichContent', 'uploadRequest']],
            'media' => ['wp_ajax_triplan_next_media', ['CrmNext\Modules\Media\CrmNextMedia', 'request']],
            'dashboards' => ['wp_ajax_triplan_next_dashboards', ['CrmNext\Modules\Dashboards\CrmNextDashboards', 'request']],
            'calendar' => ['wp_ajax_crm_next_calendar', ['CrmNext\Modules\Calendar\CrmNextCalendar', 'request']],
            'contacts' => ['wp_ajax_crm_next_contacts', ['CrmNext\Modules\Contacts\CrmNextContacts', 'request']],
        ];
        foreach ($services as $module => [$hook, $callback]) $this->assertSame(self::has($module), self::hooked($hook, $callback), $module);
    }

    public function testRouteKeepsTheRenderersQueryKeys(): void
    {
        // The project's list replaces the renderer's: a key the core adds must be added in Shell.php too.
        $core = (new \ReflectionClassConstant(CrmNext::class, 'QUERY_KEYS'))->getValue();
        $keys = Hooks::get('renderer.query_keys');
        $this->assertSame([], array_values(array_diff($core, $keys)));
        $this->assertContains('comment_id', $keys);
        $this->assertContains('contact_id', $keys);
    }

    public function testTaskModuleNotifiesCommentMentions(): void
    {
        // Task comments notify tagged participants; the starter registers no other thread (hook tasks.mention_threads).
        $notify = ['CrmNext\Modules\Tasks\CommentMentions', 'notify'];
        $this->assertSame(self::has('tasks'), in_array($notify, Hooks::all('comments.created'), true));
        $this->assertSame([], Hooks::all('tasks.mention_threads'));
    }

    public function testCrmRoute(): void
    {
        Plugin::routes();
        $this->assertSame('index.php?triplan_crm_page=home', $GLOBALS['wp_test']['rewrites']['^CRM/?$']);
        $this->assertSame('index.php?triplan_crm_page=$matches[1]', $GLOBALS['wp_test']['rewrites']['^CRM/([^/]+)/?$']);
        $this->assertSame([Plugin::class, 'activate'], $GLOBALS['wp_test']['activation'][0][1]);
        $this->assertSame(['x', Plugin::PAGE_VAR], Plugin::queryVars(['x']));
    }

    public function testPermissionTree(): void
    {
        $this->assertSame('configuration.menu-builder', CrmAccess::treePermission('menu-builder'));
        $this->assertSame(self::has('tasks') ? 'organisation.tasks' : '', CrmAccess::treePermission('tasks'));
        $this->assertSame(self::has('tasks') ? 'configuration.task-types' : '', CrmAccess::treePermission('task-types'));
        $this->assertSame(self::has('users') ? 'configuration.users' : '', CrmAccess::treePermission('users'));
        $this->assertSame(self::has('dashboards') ? 'organisation.dashboard' : '', CrmAccess::treePermission('dashboard'));
        $this->assertSame(self::has('calendar') ? 'organisation.agenda' : '', CrmAccess::pagePermission('agenda'));
        $this->assertSame(self::has('contacts') ? 'relations.contacts' : '', CrmAccess::pagePermission('contacts'));
        if (self::has('tasks')) $this->assertSame(\CrmNext\Modules\Tasks\TaskAccess::PERMISSION, CrmAccess::treePermission('tasks'));
        $keys = (Hooks::get('access.permission_keys'))();
        $this->assertContains('configuration', $keys);
        $this->assertContains('configuration.menu-builder', $keys);
    }

    public function testAjaxModuleMap(): void
    {
        $this->assertSame(['configuration.menu-builder'], CrmAjaxAccess::permissions('crm_menus_save', []));
        $this->assertSame(['configuration.users'], CrmAjaxAccess::permissions('crm_archive_user', []));
        $this->assertSame([], CrmAjaxAccess::permissions('triplan_assignments', []));
        $this->assertSame([], CrmAjaxAccess::permissions('triplan_record_presence', []));
        $this->assertSame(['configuration.object-history'], CrmAjaxAccess::permissions('triplan_object_history', []));
        $this->assertNull(CrmAjaxAccess::permissions('heartbeat', []));
        $this->assertSame(self::has('calendar') ? ['organisation.agenda'] : null, CrmAjaxAccess::permissions('crm_next_calendar', []));
        $this->assertSame(self::has('contacts') ? ['relations.contacts'] : null, CrmAjaxAccess::permissions('crm_next_contacts', []));
        $GLOBALS['_wp_stubs']['post_types'] = [7 => 'tp_task', 9 => 'crm_next_contact'];
        $this->assertSame('organisation.tasks', CrmAjaxAccess::recordPermission(7));
        $this->assertSame('', CrmAjaxAccess::recordPermission(8));
        $this->assertSame(self::has('contacts') ? 'relations.contacts' : '', CrmAjaxAccess::recordPermission(9));
    }

    public function testContactsRecordsAndPresence(): void
    {
        $this->assertSame(self::has('contacts') ? ['crm_next_contact' => 'Contact'] : [], (Hooks::get('records.types'))());
        $this->assertTrue(self::hooked('init', [Access::class, 'presenceRoles']));
        Access::presenceRoles();
        $this->assertContains('administrator', Hooks::all('presence.roles'));
        if (!self::has('contacts')) {
            $this->assertNull(Hooks::get('contacts.phone_countries'));
            return;
        }
        $this->assertSame(['phoneCountries' => [
            ['code' => '+33', 'country' => 'France', 'label' => 'France (+33)'],
            ['code' => '+212', 'country' => 'Maroc', 'label' => 'Maroc (+212)'],
        ]], \CrmNext\Modules\Contacts\CrmNextContacts::shellConfig([]));
        $this->assertSame(['new', 'active', 'inactive'], array_column(\CrmNext\Modules\Contacts\CrmNextContacts::statuses(), 'value'));
    }

    public function testCreationMenu(): void
    {
        $this->assertSame(['creationTypes' => []], Modules::creationTypes([]));
        $GLOBALS['_current_user_id'] = 1;
        $GLOBALS['_current_user_roles'] = ['administrator'];
        try {
            $types = Modules::creationTypes([])['creationTypes'];
        } finally {
            $GLOBALS['_current_user_id'] = 0;
            $GLOBALS['_current_user_roles'] = [];
        }
        $expected = array_merge(self::has('contacts') ? ['contact'] : [], self::has('tasks') ? ['task'] : []);
        $this->assertSame($expected, array_keys($types));
    }

    public function testMenuTargetsBecomeLocalCrmPaths(): void
    {
        $normalize = Hooks::get('navigation.normalize');
        $cases = [
            '/CRM/tasks' => '/tasks', 'https://site.test/CRM/users?role_id=3&x=1' => '/users?role_id=3', '/CRM/' => '/home',
            '/CRM/tasks#list' => '/tasks#list', 'https://evil.test/CRM/tasks' => '', '//evil.test/CRM/tasks' => '',
            '/CRM/login' => '', '/CRM/../wp-admin' => '', '/wp-admin/' => '', 'javascript:alert(1)' => '',
        ];
        foreach ($cases as $url => $path) $this->assertSame($path, $normalize($url, 'team'), $url);
        $this->assertSame('', $normalize('/CRM/tasks', 'public'));
        $this->assertContains(['title' => 'Accueil', 'url' => '/CRM/home'], (Hooks::get('menus.pages'))());
    }

    public function testSignOutLinkIsPlainAndReturnsToTheCrmLogin(): void
    {
        // WordPress escapes the link for HTML (&amp;); the page opens it from JSON, so the core makes it plain (#1510).
        $this->assertStringContainsString('&amp;', (Hooks::get('navigation.logout_url'))());
        $url = CrmNext::logoutUrl();
        $this->assertStringNotContainsString('&amp;', $url);
        $this->assertStringContainsString('?action=logout&redirect_to=' . urlencode('https://site.test/CRM/login') . '&_wpnonce=', $url);
    }

    public function testExampleDashboard(): void
    {
        if (!self::has('dashboards')) {
            $this->assertNull(Hooks::get('dashboards.definitions'));
            return;
        }
        $dashboards = \CrmNext\Modules\Dashboards\CrmNextDashboards::class;
        $config = $dashboards::config([])['dashboards'];
        $this->assertSame([['key' => 'overview', 'page' => 'dashboard', 'label' => 'Vue d’ensemble']], $config['pages']);
        $this->assertSame('organisation.dashboard', $dashboards::permission('overview'));
        $this->assertSame(['activity', 'trend'], array_column($dashboards::definitions('overview'), 'id'));
        $filters = $dashboards::filters('overview', 'trend', ['type' => 'bar', 'start' => '2026-01-01', 'end' => '2026-01-31']);
        $this->assertSame(['start' => '2026-01-01', 'end' => '2026-01-31', 'type' => 'bar'], $filters);
        $this->expectException(\InvalidArgumentException::class);
        $dashboards::filters('overview', 'trend', ['type' => 'pie']);
    }

    public function testSignInPagesAndLanguage(): void
    {
        $pages = CrmNext::signInPages();
        $this->assertArrayHasKey('login', $pages);
        $this->assertSame(self::has('users'), isset($pages['password']));
        $this->assertSame(self::has('personal-pages'), isset($pages['profile-verify']));
        $i18n = CrmNextLocale::settings();
        $this->assertSame('fr', $i18n['default']);
        $this->assertSame(['fr', 'en'], $i18n['locales']);
        $this->assertSame('EUR', $i18n['currency']);
        $this->assertSame(self::has('holidays-morocco') ? ['morocco'] : [], $i18n['holidays']);
    }

    public function testTheSignInCardHasTheProjectColoursAndItsLogoOrElseTheLetter(): void
    {
        // The card always loads app.css, for the project's colours (the starter's neutral ones by default). A logo is
        // drawn by app.css (the kickoff appends it); the starter's plain square is no logo, so the card keeps the name's
        // first letter until Shell says app.css draws one (HAS_LOGO).
        $logo = preg_match('~\.brand-symbol\s*\{[^}]*url\(~', (string) file_get_contents(dirname(__DIR__, 3) . '/assets/crm-next/app.css')) === 1;
        $this->assertSame('app.css', CrmNext::brand()['stylesheet']);
        $this->assertSame($logo ? '' : '1', CrmNext::brand()['letterMark']);
        $views = dirname((new \ReflectionClass(CrmNext::class))->getFileName()) . '/Views/';
        $stores = array_map(static fn(string $store) => new \ReflectionProperty(Hooks::class, $store), ['values', 'lists']);
        $saved = array_map(static fn(\ReflectionProperty $store) => $store->getValue(), $stores);
        try {
            // The card around the core's sign-in form, without the login flow's WordPress state.
            Hooks::provide('signin.forgot_url', static fn(): string => 'https://site.test/forgot');
            Hooks::add('renderer.sign_in_pages', ['starter-card' => static fn(): array => ['title' => 'Connexion',
                'auth' => ['mode' => 'password'], 'form' => $views . 'crm-next-auth-login.php']]);
            $page = 'starter-card';
            ob_start();
            include $views . 'crm-next-auth.php';
            $card = (string) ob_get_clean();
        } finally {
            foreach ($stores as $index => $store) $store->setValue(null, $saved[$index]);
        }
        $name = esc_html(Shell::NAME) . '</a>';
        $this->assertMatchesRegularExpression('~<link rel="stylesheet" href="[^"]*assets/crm-next/app\.css\?v=~', $card);
        if ($logo) {
            $this->assertStringContainsString('<span class="brand-symbol" aria-hidden="true"></span>' . $name, $card);
        } else {
            $this->assertStringContainsString('<span class="next-auth-letter" aria-hidden="true">' . esc_html(mb_substr(Shell::NAME, 0, 1)) . '</span>' . $name, $card);
            $this->assertStringNotContainsString('brand-symbol', $card);
        }
    }

    public function testTheTabIconIsTheProjectFileOrElseEmpty(): void
    {
        // Shell's TAB_ICON (the kickoff's approved icon, else a raster logo) replaces the page's empty icon; without one
        // the page keeps it, so the browser asks for no /favicon.ico. The page is the project's own index.html.
        $bundle = dirname(__DIR__, 3) . '/assets/crm-next/';
        $page = CrmNext::document((string) file_get_contents($bundle . 'index.html'), ['i18n' => ['locale' => 'fr'],
            'assetBase' => 'https://site.test/', 'user' => ['name' => 'Ada', 'initials' => 'A'], 'environment' => '',
            'route' => ['title' => 'Accueil']]);
        $icon = CrmNext::brand()['icon'];
        if ($icon === '') {
            $this->assertStringContainsString('<link rel="icon" href="data:,">', $page);
            return;
        }
        $this->assertNotFalse(@getimagesize($bundle . $icon), $icon . ' is not an image in the bundle');
        $this->assertMatchesRegularExpression('~<link rel="icon" href="[^"]*assets/crm-next/' . preg_quote($icon, '~') . '\?v=~', $page);
        $this->assertStringNotContainsString('data:,', $page);
    }
}
