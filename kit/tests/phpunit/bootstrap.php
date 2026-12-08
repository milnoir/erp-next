<?php
/**
 * PHPUnit bootstrap: CRM Next's generic WordPress stubs (crm-next-bootstrap.php, copied with the core by
 * scripts/crm-next.mjs), the few more the plugin's own loading needs, then the plugin itself
 * ({{PLUGIN_MAIN_FILE}}). The site lives at https://site.test/ ($GLOBALS['_wp_stubs']['home_url']; the crm-next
 * suite resets the stub state between its tests). What the plugin registered while loading (hooks, rewrite rules,
 * activation callbacks) is kept in $GLOBALS['wp_test'] for the project's tests.
 */

if (!defined('ABSPATH')) define('ABSPATH', dirname(__DIR__, 2) . '/');

require __DIR__ . '/crm-next-bootstrap.php';

$GLOBALS['wp_test'] = ['hooks' => [], 'rewrites' => [], 'activation' => []];
$GLOBALS['_wp_stubs']['home_url'] = 'https://site.test';

if (!function_exists('register_activation_hook')) {
    function register_activation_hook($file, $callback) { $GLOBALS['wp_test']['activation'][] = [$file, $callback]; }
}
if (!function_exists('register_deactivation_hook')) {
    function register_deactivation_hook($file, $callback) {}
}
if (!function_exists('add_rewrite_rule')) {
    function add_rewrite_rule($regex, $query, $after = 'bottom') { $GLOBALS['wp_test']['rewrites'][$regex] = $query; }
}
if (!function_exists('flush_rewrite_rules')) {
    function flush_rewrite_rules($hard = true) {}
}
if (!function_exists('wp_logout_url')) {
    function wp_logout_url($redirect = '') { return home_url('/wp-login.php?action=logout&redirect_to=' . rawurlencode($redirect)); }
}

require dirname(__DIR__, 2) . '/{{PLUGIN_MAIN_FILE}}';

// The actions the plugin added while loading, as [callback, priority] per hook.
foreach ($GLOBALS['_wp_stubs']['registered_actions'] ?? [] as $hook => $actions) {
    foreach ($actions as $action) $GLOBALS['wp_test']['hooks'][$hook][] = [$action['callback'], $action['priority']];
}
