<?php
/**
 * PHPUnit bootstrap: minimal WordPress stubs, then the plugin itself ({{PLUGIN_MAIN_FILE}}).
 * Hooks, rewrite rules and activation callbacks are recorded in $GLOBALS['wp_test'] for the tests.
 * The site lives at https://site.test/; no user is signed in.
 */

define('ABSPATH', dirname(__DIR__, 2) . '/');

$GLOBALS['wp_test'] = ['hooks' => [], 'rewrites' => [], 'activation' => [], 'options' => ['home' => 'https://site.test']];

function add_action($hook, $callback, $priority = 10, $args = 1) { $GLOBALS['wp_test']['hooks'][$hook][] = [$callback, $priority]; return true; }
function add_filter($hook, $callback, $priority = 10, $args = 1) { return add_action($hook, $callback, $priority, $args); }
function apply_filters($hook, $value, ...$args) { return $value; }
function register_activation_hook($file, $callback) { $GLOBALS['wp_test']['activation'][] = [$file, $callback]; }
function register_deactivation_hook($file, $callback) {}
function add_rewrite_rule($regex, $query, $after = 'bottom') { $GLOBALS['wp_test']['rewrites'][$regex] = $query; }
function get_option($name, $default = false) { return $GLOBALS['wp_test']['options'][$name] ?? $default; }
function home_url($path = '') { return 'https://site.test' . $path; }
function plugin_dir_url($file) { return 'https://site.test/wp-content/plugins/' . basename(dirname($file)) . '/'; }
function wp_logout_url($redirect = '') { return home_url('/wp-login.php?action=logout&redirect_to=' . rawurlencode($redirect)); }
function get_post_type($id) { return $GLOBALS['wp_test']['post_types'][$id] ?? false; }
function get_current_user_id() { return 0; }
function get_user_meta($user, $key = '', $single = false) { return $single ? '' : []; }
function sanitize_key($key) { return preg_replace('/[^a-z0-9_\-]/', '', strtolower((string) $key)); }

require dirname(__DIR__, 2) . '/{{PLUGIN_MAIN_FILE}}';
