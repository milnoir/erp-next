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
// An attachment's type, from $GLOBALS['_wp_stubs']['mime_types'][<id>] (campaign cards' photos, #967).
if (!function_exists('get_post_mime_type')) {
    function get_post_mime_type($post = null) { return $GLOBALS['_wp_stubs']['mime_types'][(int) $post] ?? false; }
}
// Several rows under one key are kept as a list, which get_post_meta() then returns whole (the app's payments, #1752).
if (!function_exists('add_post_meta')) {
    function add_post_meta($post_id, $key, $value, $unique = false) {
        if (in_array($key, $GLOBALS['_wp_stubs']['add_post_meta_failures'] ?? [], true)) return false;
        $rows = (array) ($GLOBALS['_wp_post_meta'][$post_id][$key] ?? []);
        if ($unique && $rows) return false;
        $GLOBALS['_wp_post_meta'][$post_id][$key] = [...$rows, $value];
        unset($GLOBALS['_wp_stubs']['post_meta_read'][$post_id]);
        return count($rows) + 1;
    }
}
// What the lead lists read in groups (#2006).
if (!function_exists('acf_get_numeric')) {
    function acf_get_numeric($value) { return is_array($value) ? array_map('intval', array_filter($value, 'is_numeric')) : (is_numeric($value) ? (int) $value : 0); }
}
if (!function_exists('acf_get_posts')) {
    /** Like ACF: only what the question accepts, in the order asked. */
    function acf_get_posts($args = []) {
        $posts = get_posts($args); $order = array_flip($args['post__in']);
        usort($posts, static fn($a, $b) => $order[$a->ID] <=> $order[$b->ID]);
        return $posts;
    }
}
if (!function_exists('_prime_post_caches')) {
    function _prime_post_caches($ids, $terms = true, $meta = true) { $GLOBALS['_wp_stubs']['primed_posts'][] = $ids; }
}
if (!function_exists('update_meta_cache')) {
    function update_meta_cache($type, $ids) { return []; }
}
if (!function_exists('get_object_term_cache')) {
    function get_object_term_cache($id, $taxonomy) { return $GLOBALS['_wp_stubs']['object_term_cache'][$id][$taxonomy] ?? false; }
}
// The WordPress role registry, from $GLOBALS['_crm_roles_registry'] (roles created in the CRM, #1705).
if (!function_exists('get_role')) {
    function get_role($slug) { return isset($GLOBALS['_crm_roles_registry']->roles[$slug]) ? (object) $GLOBALS['_crm_roles_registry']->roles[$slug] : null; }
}
function triplan_is_excluded_tracking_user() {
    return !empty($GLOBALS['_wp_stubs']['excluded_tracking_user']);
}

// ACF field groups shown on a post, from $GLOBALS['_wp_stubs']['acf_field_groups'] = [['post_type' => 'lead',
// 'fields' => [...]]]; none by default, so services keep writing by name.
if (!function_exists('acf_get_field_groups')) {
    function acf_get_field_groups($filter = []) {
        $type = isset($filter['post_id']) ? get_post_type((int) $filter['post_id']) : ($filter['post_type'] ?? null);
        return array_values(array_filter(
            $GLOBALS['_wp_stubs']['acf_field_groups'] ?? [],
            static fn(array $group): bool => $type === null || ($group['post_type'] ?? '') === $type
        ));
    }
}
if (!function_exists('acf_get_fields')) {
    function acf_get_fields($group) { return is_array($group) ? ($group['fields'] ?? []) : []; }
}

// A REST answer as handlers build it (the availability routes, #1432): its data and status only.
if (!class_exists('WP_REST_Response')) {
    class WP_REST_Response {
        public function __construct(private $data = null, private int $status = 200, private array $headers = []) {}
        public function get_data() { return $this->data; }
        public function get_status(): int { return $this->status; }
        public function header($name, $value, $replace = true): void { $this->headers[$name] = $value; }
        public function get_headers(): array { return $this->headers; }
    }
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

// Tests never query the DNS: every domain receives mail except the reserved `.invalid` ones (#974).
\TriplanCRM\Marketing\EmailDomains::useLookup(static fn(string $domain): bool => !str_ends_with($domain, '.invalid'));

// Moved core classes keep the test stubs of their old namespace (#1048).
if (!function_exists('update_meta_cache')) { function update_meta_cache($type, $ids) { return []; } }
if (!function_exists('wp_check_invalid_utf8')) { function wp_check_invalid_utf8($text) { return mb_check_encoding((string) $text, 'UTF-8') ? (string) $text : ''; } }
require_once __DIR__ . '/core-namespace-stubs.php';
