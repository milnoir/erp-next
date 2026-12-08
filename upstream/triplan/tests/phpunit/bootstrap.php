<?php
/**
 * PHPUnit bootstrap — defines WordPress/ACF stub functions so the models
 * can be loaded without a real WordPress installation.
 *
 * The WordPress, ACF and Action Scheduler stubs and the CRM Next autoloader live in the generic
 * crm-next-bootstrap.php (#1096), shared with projects built on the CRM Next core. This file adds
 * Triplan's part: its autoloaders, its own stubs and its registrations on the core.
 *
 * Tests set values via the $GLOBALS['_wp_stubs'] array before exercising code:
 *   $GLOBALS['_wp_stubs']['get_field']['reward_points_log:42'] = [...];
 *
 * Response stubs (wp_send_json_*) capture output in $GLOBALS['_wp_response']
 * instead of calling exit, so AJAX handler tests can assert on the result.
 */

require_once __DIR__ . '/crm-next-bootstrap.php';

// ── Triplan autoloaders ────────────────────────────────────────────────────
$projectRoot = dirname(__DIR__, 2);
require_once $projectRoot . '/includes/autoloader.php';
// Shared vendor directories can contain an optimized map for a different worktree.
// Always exercise this checkout's application classes before Composer's cached map.
spl_autoload_register(static function (string $class) use ($projectRoot): void {
    foreach (['TriplanCRM\\' => '/includes/', 'Models\\' => '/includes/Models/'] as $prefix => $directory) {
        if (!str_starts_with($class, $prefix)) continue;
        $file = $projectRoot . $directory . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
        if (is_file($file)) require_once $file;
        return;
    }
}, true, true);

// ── Triplan stubs and constants ────────────────────────────────────────────
function triplan_is_excluded_tracking_user() {
    return !empty($GLOBALS['_wp_stubs']['excluded_tracking_user']);
}

if (!defined('GOOGLE_SHEETS_URL'))      define('GOOGLE_SHEETS_URL', 'https://script.google.com/macros/s/test');
if (!defined('GOOGLE_ANALYTICS_MEASUREMENT_ID')) define('GOOGLE_ANALYTICS_MEASUREMENT_ID', 'G-SERVER123');
if (!defined('META_PIXEL_ID'))           define('META_PIXEL_ID', 'test_pixel');
if (!defined('META_API_VERSION'))        define('META_API_VERSION', 'v22.0');
if (!defined('META_CAPI_URL'))          define('META_CAPI_URL', 'https://graph.facebook.com/test');
if (!defined('META_ACCESS_TOKEN'))      define('META_ACCESS_TOKEN', 'test_token');
if (!defined('META_TEST_EVENT_CODE'))   define('META_TEST_EVENT_CODE', 'TEST123');
if (!defined('TIKTOK_EVENTS_URL'))      define('TIKTOK_EVENTS_URL', 'https://business-api.tiktok.com/test');
if (!defined('TIKTOK_ACCESS_TOKEN'))    define('TIKTOK_ACCESS_TOKEN', 'test_token');

// Triplan registers its rules on the CRM Next PHP core, as triplan-crm.php does at plugin load.
\TriplanCRM\CrmNextApp\Registrations::boot();

// Moved core classes keep the test stubs of their old namespace (#1048).
require_once __DIR__ . '/core-namespace-stubs.php';
