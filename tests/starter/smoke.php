<?php
/**
 * Smoke test of an assembled plugin starter (scripts/test-starter.mjs): loads the main plugin file on minimal
 * WordPress stubs, then checks the project's registrations on the CRM Next core.
 *
 * php tests/starter/smoke.php <project folder> <main file> <project name>
 */

[, $root, $mainFile, $projectName] = $argv + [null, null, null, null];
if (!$root || !$mainFile || !$projectName) {
    fwrite(STDERR, "Usage: php smoke.php <project folder> <main file> <project name>\n");
    exit(2);
}
$root = rtrim(str_replace('\\', '/', realpath($root)), '/') . '/';

// --- WordPress stubs: hooks are recorded, the site lives at https://site.test/.
define('ABSPATH', $root);
$GLOBALS['hooks'] = [];
$GLOBALS['rewrites'] = [];
$GLOBALS['activation'] = [];
$GLOBALS['options'] = ['home' => 'https://site.test'];
function add_action($hook, $callback, $priority = 10, $args = 1) { $GLOBALS['hooks'][$hook][] = [$callback, $priority]; return true; }
function add_filter($hook, $callback, $priority = 10, $args = 1) { return add_action($hook, $callback, $priority, $args); }
function apply_filters($hook, $value, ...$args) { return $value; }
function register_activation_hook($file, $callback) { $GLOBALS['activation'][] = [$file, $callback]; }
function register_deactivation_hook($file, $callback) {}
function add_rewrite_rule($regex, $query, $after = 'bottom') { $GLOBALS['rewrites'][$regex] = $query; }
function get_option($name, $default = false) { return $GLOBALS['options'][$name] ?? $default; }
function home_url($path = '') { return 'https://site.test' . $path; }
function plugin_dir_url($file) { return 'https://site.test/wp-content/plugins/' . basename(dirname($file)) . '/'; }
function wp_logout_url($redirect = '') { return home_url('/wp-login.php?action=logout&redirect_to=' . rawurlencode($redirect)); }
function get_post_type($id) { return $id === 7 ? 'tp_task' : false; }
function get_current_user_id() { return 0; }
function get_user_meta($user, $key = '', $single = false) { return $single ? '' : []; }
function sanitize_key($key) { return preg_replace('/[^a-z0-9_\-]/', '', strtolower((string) $key)); }

$failures = 0;
function check(string $label, bool $ok): void
{
    global $failures;
    if (!$ok) $failures++;
    echo ($ok ? '  ok   ' : '  FAIL ') . $label . "\n";
}
function hooked(string $hook, $callback): bool
{
    foreach ($GLOBALS['hooks'][$hook] ?? [] as [$registered]) if ($registered === $callback) return true;
    return false;
}

require $root . $mainFile;

use CrmNext\Core\Hooks;
use CrmNext\Core\Access\{CrmAccess, CrmAjaxAccess};
use CrmNext\Core\Renderer\CrmNext as Renderer;
use CrmNext\Core\I18n\CrmNextLocale;

echo "Plugin starter smoke test ($mainFile)\n";
check('app.name is the project name', Hooks::get('app.name') === $projectName);
$appRoot = (Hooks::get('app.root'))();
check('app.root is the plugin folder', str_replace('\\', '/', $appRoot['path']) === $root
    && $appRoot['url'] === 'https://site.test/wp-content/plugins/' . basename($root) . '/');
check('brand: name, team and initial', Renderer::brand()['name'] === $projectName && Renderer::brand()['team'] === $projectName
    && Renderer::brand()['teamInitial'] === mb_strtoupper(mb_substr($projectName, 0, 1)) && Renderer::brand()['environment'] === '');
check('core services started (sign-in, page access, AJAX access, presence, history, preferences)',
    hooked('template_redirect', [CrmNext\Core\Auth\CrmLoginFlow::class, 'handleCrmLoginRequest'])
    && hooked('template_redirect', [CrmAccess::class, 'guardPage'])
    && hooked('admin_init', [CrmAjaxAccess::class, 'guard'])
    && hooked('wp_ajax_triplan_record_presence', [CrmNext\Core\Presence\RecordPresence::class, 'handle'])
    && hooked('wp_ajax_triplan_object_history', [CrmNext\Core\History\HistoryAdmin::class, 'handle'])
    && hooked('wp_ajax_triplan_next_workspace_preferences', [CrmNext\Core\Preferences\CrmNextWorkspacePreferences::class, 'request']));
$modules = json_decode(file_get_contents($root . 'crm-next.lock.json'), true)['modules'];
$services = [
    'tasks' => ['wp_ajax_triplan_assignments', [CrmNext\Modules\Tasks\TaskModule::class, 'ajax']],
    'users' => ['wp_ajax_crm_invite_user', [CrmNext\Modules\Users\CrmUsers::class, 'inviteRequest']],
    'personal-pages' => ['wp_ajax_crm_profile_request', [CrmNext\Modules\PersonalPages\CrmProfile::class, 'request']],
    'rich-editor' => ['wp_ajax_triplan_rich_image', [CrmNext\Modules\RichEditor\CrmRichContent::class, 'uploadRequest']],
    'media' => ['wp_ajax_triplan_next_media', [CrmNext\Modules\Media\CrmNextMedia::class, 'request']],
];
foreach ($services as $module => [$hook, $callback]) {
    check("$module module " . (in_array($module, $modules, true) ? 'started' : 'absent, not started'), hooked($hook, $callback) === in_array($module, $modules, true));
}
check('menus module always present and started', in_array('menus', $modules, true) && isset($GLOBALS['hooks']['wp_ajax_crm_menus_list']));

// Route: /CRM/ opens the home page, /CRM/<page> any page.
$routes = array_values(array_filter($GLOBALS['hooks']['init'], static fn($entry) => is_array($entry[0]) && $entry[0][1] === 'routes'))[0][0] ?? null;
if ($routes) $routes();
check('route /CRM/ → home, /CRM/<page> → page', ($GLOBALS['rewrites']['^CRM/?$'] ?? '') === 'index.php?triplan_crm_page=home'
    && ($GLOBALS['rewrites']['^CRM/([^/]+)/?$'] ?? '') === 'index.php?triplan_crm_page=$matches[1]');
check('activation flushes the routes', count($GLOBALS['activation']) === 1 && basename($GLOBALS['activation'][0][0]) === $mainFile);

// Access: the tree's fixed keys, page permissions, AJAX module map.
$tree = CrmAccess::menuTree();
check('tree: configuration.menu-builder', CrmAccess::treePermission('menu-builder') === 'configuration.menu-builder');
check('tree: tasks and task types follow the tasks module', (CrmAccess::treePermission('tasks') === 'organisation.tasks') === in_array('tasks', $modules, true)
    && (CrmAccess::treePermission('task-types') === 'configuration.task-types') === in_array('tasks', $modules, true));
check('tree: users follow the users module', (CrmAccess::treePermission('users') === 'configuration.users') === in_array('users', $modules, true));
check('tasks module permission key matches the tree', !in_array('tasks', $modules, true) || CrmNext\Modules\Tasks\TaskAccess::PERMISSION === CrmAccess::treePermission('tasks'));
$keys = (Hooks::get('access.permission_keys'))();
check('permission keys list sections and items', in_array('configuration', $keys, true) && in_array('configuration.menu-builder', $keys, true));
check('AJAX: menus need the menu builder', CrmAjaxAccess::permissions('crm_menus_save', []) === ['configuration.menu-builder']);
check('AJAX: user administration needs users', CrmAjaxAccess::permissions('crm_archive_user', []) === ['configuration.users']);
check('AJAX: personal services are open to admitted users', CrmAjaxAccess::permissions('triplan_assignments', []) === [] && CrmAjaxAccess::permissions('triplan_record_presence', []) === []);
check('AJAX: unrelated actions are left alone', CrmAjaxAccess::permissions('heartbeat', []) === null);
check('AJAX: a task record needs the tasks permission', CrmAjaxAccess::recordPermission(7) === 'organisation.tasks' && CrmAjaxAccess::recordPermission(8) === '');

// Navigation: menu targets become local CRM paths.
$normalize = Hooks::get('navigation.normalize');
$cases = [
    ['/CRM/tasks', '/tasks'], ['https://site.test/CRM/users?role_id=3&x=1', '/users?role_id=3'], ['/CRM/', '/home'],
    ['https://evil.test/CRM/tasks', ''], ['//evil.test/CRM/tasks', ''], ['/CRM/login', ''], ['/CRM/../wp-admin', ''],
    ['/wp-admin/', ''], ['javascript:alert(1)', ''], ['/CRM/tasks#list', '/tasks#list'],
];
$bad = array_filter($cases, static fn($case) => $normalize($case[0], 'team') !== $case[1]);
check('navigation.normalize keeps local CRM pages only', !$bad);
check('menu pages include home and the tree', in_array(['title' => 'Accueil', 'url' => '/CRM/home'], (Hooks::get('menus.pages'))(), true));

// Sign-in card pages and interface language.
$signIn = Renderer::signInPages();
check('sign-in pages: login' . (in_array('users', $modules, true) ? ', password' : '') . (in_array('personal-pages', $modules, true) ? ', profile-verify' : ''),
    isset($signIn['login']) && isset($signIn['password']) === in_array('users', $modules, true)
    && isset($signIn['profile-verify']) === in_array('personal-pages', $modules, true));
$i18n = CrmNextLocale::settings();
check('interface language: French by default, English offered, euros', $i18n['default'] === 'fr' && $i18n['locales'] === ['fr', 'en'] && $i18n['currency'] === 'EUR');
check('holiday datasets follow the copied modules', $i18n['holidays'] === (in_array('holidays-morocco', $modules, true) ? ['morocco'] : []));

echo $failures ? "✗ $failures failed\n" : "✓ all passed\n";
exit($failures ? 1 : 0);
