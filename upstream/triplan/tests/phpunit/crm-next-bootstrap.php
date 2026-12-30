<?php
/**
 * Generic PHPUnit bootstrap of the CRM Next PHP core (#1096): WordPress, ACF and Action Scheduler stub
 * functions, so the core and its modules load without a real WordPress installation. It names no
 * application. An application's own bootstrap (Triplan: tests/phpunit/bootstrap.php) requires it first,
 * then adds its autoloaders, stubs and registrations; a project built on the core can use it as it is.
 *
 * Tests set values via the $GLOBALS['_wp_stubs'] array before exercising code:
 *   $GLOBALS['_wp_stubs']['get_field']['field_name:42'] = [...];
 *
 * Response stubs (wp_send_json_*) capture output in $GLOBALS['_wp_response']
 * instead of calling exit, so AJAX handler tests can assert on the result.
 */

// ── Autoloaders ────────────────────────────────────────────────────────────
$projectRoot = dirname(__DIR__, 2);
if (is_file($projectRoot . '/vendor/autoload.php')) require_once $projectRoot . '/vendor/autoload.php';
// Shared vendor directories can contain an optimized map for a different worktree.
// Always exercise this checkout's CRM Next classes and test helpers before Composer's cached map.
spl_autoload_register(static function (string $class) use ($projectRoot): void {
    foreach (['CrmNext\\Tests\\' => '/tests/phpunit/CrmNext/', 'CrmNext\\' => '/includes/CrmNext/'] as $prefix => $directory) {
        if (!str_starts_with($class, $prefix)) continue;
        $file = $projectRoot . $directory . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
        if (is_file($file)) require_once $file;
        return;
    }
}, true, true);

// ── Stub state ─────────────────────────────────────────────────────────────
$GLOBALS['_wp_stubs']   = [];   // keyed by function:arg
$GLOBALS['_wp_response'] = null; // captured wp_send_json_* call
$GLOBALS['_current_user_caps'] = []; // 'administrator' | 'commercial' | ...
$GLOBALS['_current_user_roles'] = [];
$GLOBALS['_current_user_id']   = 0;
$GLOBALS['_is_logged_in']      = false;
$GLOBALS['_wp_post_meta']      = []; // post_id => [key => value]
$GLOBALS['_wp_user_meta']      = []; // user_id => [key => value]
$GLOBALS['_wp_options']        = []; // option_name => value
$GLOBALS['_wp_transients']     = []; // transient_name => [value, expires_at]

if (!function_exists('get_current_blog_id')) {
    function get_current_blog_id() { return 1; }
}
if (!function_exists('wp_attachment_is_image')) {
    function wp_attachment_is_image($id) { return in_array((int) $id, $GLOBALS['_wp_stubs']['image_attachments'] ?? [], true); }
}

if (!function_exists('wp_parse_url')) {
    function wp_parse_url($url, $component = -1) { return parse_url($url, $component); }
}

if (!function_exists('get_bloginfo')) {
    function get_bloginfo($key) { return $key === 'name' ? 'Triplan' : ''; }
}

if (!function_exists('shortcode_atts')) {
    function shortcode_atts($defaults, $attributes, $shortcode = '') {
        return array_replace($defaults, array_intersect_key((array) $attributes, $defaults));
    }
}

if (!defined('ARRAY_A')) {
    define('ARRAY_A', 'ARRAY_A');
}
if (!defined('ARRAY_N')) {
    define('ARRAY_N', 'ARRAY_N');
}

if (!function_exists('maybe_unserialize')) {
    function maybe_unserialize($value) {
        if (!is_string($value)) {
            return $value;
        }

        $decoded = @unserialize(trim($value));
        return $decoded === false && trim($value) !== 'b:0;' ? $value : $decoded;
    }
}

if (!function_exists('remove_accents')) {
    function remove_accents($value) {
        return strtr((string) $value, [
            'à' => 'a', 'â' => 'a', 'ä' => 'a', 'À' => 'A', 'Â' => 'A', 'Ä' => 'A',
            'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e', 'É' => 'E', 'È' => 'E', 'Ê' => 'E', 'Ë' => 'E',
            'î' => 'i', 'ï' => 'i', 'Î' => 'I', 'Ï' => 'I', 'ô' => 'o', 'ö' => 'o', 'Ô' => 'O', 'Ö' => 'O',
            'ù' => 'u', 'û' => 'u', 'ü' => 'u', 'Ù' => 'U', 'Û' => 'U', 'Ü' => 'U', 'ç' => 'c', 'Ç' => 'C',
        ]);
    }
}

// ACF marker class so FieldManager routes reads/writes through the get_field/
// update_field stubs by name, mirroring the ACF-present production environment.
if (!class_exists('ACF')) {
    class ACF {}
}

// ── ACF stubs ──────────────────────────────────────────────────────────────
function get_field($key, $post_id = false, $format_value = true) {
    $map_key = "{$key}:{$post_id}";
    if (array_key_exists($map_key, $GLOBALS['_wp_stubs']['get_field'] ?? [])) {
        $value = $GLOBALS['_wp_stubs']['get_field'][$map_key];
    } else {
        $value = get_post_meta((int) $post_id, $key, true);
    }
    $formatter = $GLOBALS['_wp_stubs']['field_formatters'][$key] ?? null;
    return $format_value && is_callable($formatter) ? $formatter($value) : $value;
}

function acf_get_store($name) {
    return new class {
        public function get(): array {
            $values = [];
            foreach ($GLOBALS['_wp_stubs']['get_field'] ?? [] as $key => $value) {
                $separator = strrpos($key, ':');
                if ($separator !== false) $values[substr($key, $separator + 1) . ':' . substr($key, 0, $separator)] = $value;
            }
            return $values;
        }
        public function remove($key): void {
            [$id, $field] = explode(':', $key, 2);
            unset($GLOBALS['_wp_stubs']['get_field'][$field . ':' . $id]);
        }
    };
}

function update_field($key, $value, $post_id = false) {
    // Mirror ACF repeater storage for the promotion one-use history: the
    // parent raw meta stores the row count while get_field returns row data.
    $raw_value = $key === 'contact_used_promo_codes' && is_array($value)
        ? count($value)
        : $value;
    $updated = update_post_meta((int) $post_id, $key, $raw_value);
    if ($updated) {
        $GLOBALS['_wp_stubs']['get_field']["{$key}:{$post_id}"] = $value;
    }
    return $updated;
}

// ── WP post stubs ──────────────────────────────────────────────────────────
if (!function_exists('get_gmt_from_date')) {
    function get_gmt_from_date($date) { return $date; }
}

function wp_insert_post(array $data) {
    static $next_id = 1000;
    $GLOBALS['_wp_stubs']['posts'][$next_id] = $data;
    if (isset($GLOBALS['_wp_stubs']['after_insert_post'])) ($GLOBALS['_wp_stubs']['after_insert_post'])($next_id, $data);
    return $next_id++;
}

function wp_update_post(array $data) {
    $post_id = (int) ($data['ID'] ?? 0);
    if ($post_id > 0) {
        if (array_key_exists('post_status', $data)) {
            $GLOBALS['_wp_stubs']['post_status'][$post_id] = $data['post_status'];
        }
        if (array_key_exists('post_title', $data)) {
            $GLOBALS['_wp_stubs']['titles'][$post_id] = $data['post_title'];
        }
        $GLOBALS['_wp_stubs']['updated_posts'][$post_id] = $data;
    }

    return $post_id;
}

function wp_trash_post($post_id) {
    $GLOBALS['_wp_stubs']['post_status'][(int) $post_id] = 'trash';
    return true;
}

function wp_untrash_post($post_id) {
    $GLOBALS['_wp_stubs']['post_status'][(int) $post_id] = 'draft';
    return true;
}

function get_posts(array $args = []) {
    if (isset($GLOBALS['_wp_stubs']['get_posts_callback']) && is_callable($GLOBALS['_wp_stubs']['get_posts_callback'])) {
        return (array) call_user_func($GLOBALS['_wp_stubs']['get_posts_callback'], $args);
    }
    return $GLOBALS['_wp_stubs']['get_posts'] ?? [];
}

function get_the_title($post_id = 0) {
    return $GLOBALS['_wp_stubs']['titles'][$post_id] ?? '';
}

function get_permalink($post_id = 0) {
    return "https://triplan.ma/?p={$post_id}";
}

function get_the_post_thumbnail_url($post_id = 0, $size = 'post-thumbnail') { return $GLOBALS['_wp_stubs']['thumbnail_url'][$post_id] ?? false; }

function get_post_status($post_id) {
    return $GLOBALS['_wp_stubs']['post_status'][$post_id] ?? 'publish';
}

function wp_get_post_parent_id($post_id) {
    return (int) ($GLOBALS['_wp_stubs']['post_parent'][(int) $post_id] ?? 0);
}

function wp_get_post_terms($post_id, $taxonomy, $args = []) {
    $terms = $GLOBALS['_wp_stubs']['object_terms'][$post_id][$taxonomy] ?? [];
    $fields = $args['fields'] ?? '';
    if ($fields === 'slugs') return $terms;
    return array_map(function($slug) { return (object)['slug' => $slug, 'name' => $slug]; }, $terms);
}

/**
 * A post's details, as this request sees them. WordPress reads them all at once and remembers them, so what another
 * request writes meanwhile stays unseen until the copy is dropped. Asked for by a test with
 * $GLOBALS['_wp_stubs']['remember_post_meta'] = true; the other request writes straight into $GLOBALS['_wp_post_meta'].
 */
function _wp_stub_post_meta($post_id): array {
    $details = $GLOBALS['_wp_post_meta'][$post_id] ?? [];
    if (empty($GLOBALS['_wp_stubs']['remember_post_meta'])) return $details;
    return $GLOBALS['_wp_stubs']['post_meta_read'][$post_id] ??= $details;
}

function get_post_meta($post_id, $key = '', $single = false) {
    if ($key === '') return _wp_stub_post_meta($post_id);
    $val = _wp_stub_post_meta($post_id)[$key] ?? null;
    return $single ? $val : $val;
}

function update_post_meta($post_id, $key, $value) {
    $failure_key = (int) $post_id . ':' . (string) $key;
    $remaining_failures = (int) ($GLOBALS['_wp_stubs']['update_post_meta_failures'][$failure_key] ?? 0);
    if ($remaining_failures > 0) {
        $GLOBALS['_wp_stubs']['update_post_meta_failures'][$failure_key] = $remaining_failures - 1;
        return false;
    }

    // WordPress takes one backslash of each away. Asked for by a test, with wp_slash(): the others were written without.
    $GLOBALS['_wp_post_meta'][$post_id][$key] = empty($GLOBALS['_wp_stubs']['real_slashes']) ? $value : wp_unslash($value);
    unset($GLOBALS['_wp_stubs']['post_meta_read'][$post_id]);
    return true;
}

function delete_post_meta($post_id, $key) {
    unset($GLOBALS['_wp_post_meta'][$post_id][$key], $GLOBALS['_wp_stubs']['post_meta_read'][$post_id]);
    return true;
}

function get_term_meta($term_id, $key = '', $single = false) { return null; }
function update_term_meta($term_id, $key, $value) { return true; }
function delete_term_meta($term_id, $key) { return true; }
function get_comment_meta($comment_id, $key = '', $single = false) { return null; }
function update_comment_meta($comment_id, $key, $value) { return true; }
function delete_comment_meta($comment_id, $key) { return true; }

// ── WP user / auth stubs ───────────────────────────────────────────────────
function current_user_can($cap) {
    return in_array($cap, $GLOBALS['_current_user_caps'], true);
}

function user_can($user, $cap) {
    $id = is_object($user) ? (int) $user->ID : (int) $user;
    return in_array($cap, $GLOBALS['_wp_stubs']['user_caps'][$id] ?? ($id === (int) get_current_user_id() ? $GLOBALS['_current_user_caps'] : []), true);
}

function is_user_logged_in() {
    return $GLOBALS['_is_logged_in'];
}

function get_current_user_id() {
    return $GLOBALS['_current_user_id'];
}

function update_user_meta($user_id, $key, $value) {
    $GLOBALS['_wp_user_meta'][$user_id][$key] = $value;
    return true;
}

function add_user_meta($user_id, $key, $value, $unique = false) {
    if ($unique && array_key_exists($key, $GLOBALS['_wp_user_meta'][$user_id] ?? [])) {
        return false;
    }

    $GLOBALS['_wp_user_meta'][$user_id][$key] = $value;
    return true;
}

function delete_user_meta($user_id, $key, $value = '') {
    if ($value !== '' && ($GLOBALS['_wp_user_meta'][$user_id][$key] ?? null) !== $value) return false;
    unset($GLOBALS['_wp_user_meta'][$user_id][$key]);
    return true;
}

function get_user_meta($user_id, $key = '', $single = false) {
    if ($key === '') return $GLOBALS['_wp_user_meta'][$user_id] ?? [];
    $val = $GLOBALS['_wp_user_meta'][$user_id][$key] ?? null;
    return $single ? $val : [$val];
}

function get_option($key, $default = false) {
    return $GLOBALS['_wp_options'][$key] ?? $default;
}

function add_option($key, $value, $deprecated = '', $autoload = false) {
    if (array_key_exists($key, $GLOBALS['_wp_options'])) return false;
    return update_option($key, $value, $autoload);
}

function update_option($key, $value, $autoload = false) {
    if (in_array($key, $GLOBALS['_wp_stubs']['update_option_failure_keys'] ?? [], true)) return false;
    $GLOBALS['_wp_options'][$key] = $value;
    return true;
}

function delete_option($key) {
    unset($GLOBALS['_wp_options'][$key]);
    return true;
}

function metadata_exists($meta_type, $object_id, $meta_key) {
    if ($meta_type === 'user') return array_key_exists($meta_key, $GLOBALS['_wp_user_meta'][(int) $object_id] ?? []);
    if ($meta_type !== 'post') return false;

    return array_key_exists($meta_key, _wp_stub_post_meta((int) $object_id));
}

function get_transient($key) {
    // What this request has already read, asked for by a test: another request may have written since.
    if (isset($GLOBALS['_wp_stubs']['transients_read'][$key])) {
        return $GLOBALS['_wp_stubs']['transients_read'][$key];
    }
    $entry = $GLOBALS['_wp_transients'][$key] ?? null;
    if (!is_array($entry) || ($entry['expires_at'] ?? 0) < time()) {
        unset($GLOBALS['_wp_transients'][$key]);
        return false;
    }

    return $entry['value'];
}

function set_transient($key, $value, $expiration = 0) {
    unset($GLOBALS['_wp_stubs']['transients_read'][$key]);
    $GLOBALS['_wp_transients'][$key] = [
        'value' => $value,
        'expires_at' => time() + max(1, (int) $expiration),
    ];
    return true;
}

function delete_transient($key) {
    unset($GLOBALS['_wp_transients'][$key]);
    return true;
}

// ── WP nonce / security stubs ──────────────────────────────────────────────
function check_ajax_referer($action = -1, $query_arg = false, $die = true) {
    $GLOBALS['_wp_stubs']['checked_nonces'][] = [
        'action' => $action, 'query_arg' => $query_arg, 'die' => $die,
    ];
    if (($GLOBALS['_wp_stubs']['nonce_valid'] ?? true) === false) {
        if ($die) throw new \RuntimeException('wp_ajax_nonce_rejected');
        return false;
    }
    return 1;
}

function wp_verify_nonce($nonce, $action = -1) {
    $GLOBALS['_wp_stubs']['checked_nonces'][] = ['action' => $action, 'nonce' => $nonce];
    return ($GLOBALS['_wp_stubs']['nonce_valid'] ?? true) === false ? false : 1;
}

function wp_salt($scheme = 'auth') {
    return 'triplan-phpunit-' . (string) $scheme . '-salt';
}

function nocache_headers() {
    $GLOBALS['_wp_stubs']['nocache_headers'] = true;
}

// ── WP response stubs ──────────────────────────────────────────────────────
function wp_send_json_success($data = null, $status_code = null) {
    $GLOBALS['_wp_response'] = ['success' => true, 'data' => $data, 'status' => $status_code ?? 200];
}

function wp_send_json_error($data = null, $status_code = null) {
    $GLOBALS['_wp_response'] = ['success' => false, 'data' => $data, 'status' => $status_code ?? 400];
}

function wp_send_json($data, $status_code = null) {
    $GLOBALS['_wp_response'] = ['raw' => $data, 'status' => $status_code ?? 200];
}

// ── WP sanitization stubs ──────────────────────────────────────────────────
function sanitize_text_field($str) {
    return is_string($str) ? trim(strip_tags($str)) : '';
}

function sanitize_textarea_field($str) {
    if (!is_string($str)) {
        return '';
    }

    return trim((string) preg_replace('/\r\n?/', "\n", strip_tags($str)));
}

function sanitize_key($key) {
    $key = strtolower((string) $key);
    return preg_replace('/[^a-z0-9_\-]/', '', $key) ?? '';
}

function sanitize_hex_color($color) {
    return preg_match('/^#([A-Fa-f0-9]{3}){1,2}$/D', (string) $color) ? (string) $color : null;
}

function wp_unslash($value) {
    if (is_array($value)) {
        return array_map('wp_unslash', $value);
    }

    return is_string($value) ? stripslashes($value) : $value;
}

// The metadata stub stores values directly, without WordPress's slash removal.
function wp_slash($value) { return empty($GLOBALS['_wp_stubs']['real_slashes']) || !is_string($value) ? $value : addslashes($value); }
function clean_post_cache($post) { wp_cache_delete(is_object($post) ? $post->ID : $post, 'post_meta'); }

function wp_strip_all_tags($str) {
    return strip_tags((string) $str);
}

function esc_sql($str) {
    return addslashes((string) $str);
}

function rest_sanitize_boolean($val) {
    return filter_var($val, FILTER_VALIDATE_BOOLEAN);
}

function wp_json_encode($data, $options = 0, $depth = 512) {
    return json_encode($data, $options, $depth);
}

function wp_mail($to, $subject, $message, $headers = '', $attachments = []) {
    $GLOBALS['_wp_stubs']['sent_mails'][] = [
        'to' => $to,
        'subject' => $subject,
        'message' => $message,
        'headers' => $headers,
        'attachments' => $attachments,
    ];
    // The mail server's reply, as PHPMailer keeps it when it refuses a message.
    if (isset($GLOBALS['_wp_stubs']['wp_mail_reply'])) {
        $GLOBALS['phpmailer'] = (object) ['ErrorInfo' => $GLOBALS['_wp_stubs']['wp_mail_reply']];
        $callbacks = array_column($GLOBALS['_wp_stubs']['registered_actions']['wp_mail_failed'] ?? [], 'callback');
        foreach (array_unique($callbacks, SORT_REGULAR) as $callback) {
            $callback(new WP_Error('wp_mail_failed', explode(' SMTP server error', $GLOBALS['_wp_stubs']['wp_mail_reply'])[0]));
        }
        return false;
    }
    return $GLOBALS['_wp_stubs']['wp_mail_result'] ?? true;
}

// ── WP i18n stubs ──────────────────────────────────────────────────────────
function date_i18n($format, $timestamp = false) {
    return date($format, $timestamp ?: time());
}

function _n($single, $plural, $number, $domain = 'default') {
    return (int) $number === 1 ? $single : $plural;
}
function __($text, $domain = 'default') {
    return $text;
}

function _e($text, $domain = 'default') {
    echo $text;
}

// ── WP misc ───────────────────────────────────────────────────────────────
function add_action($hook, $callback, $priority = 10, $accepted_args = 1) {
    $GLOBALS['_wp_stubs']['registered_actions'][$hook][] = [
        'callback' => $callback,
        'priority' => (int) $priority,
        'accepted_args' => max(0, (int) $accepted_args),
    ];
    return true;
}
function remove_action($hook, $callback, $priority = 10) {
    $known = $GLOBALS['_wp_stubs']['registered_actions'][$hook] ?? [];
    $GLOBALS['_wp_stubs']['registered_actions'][$hook] = array_values(array_filter($known, static fn(array $row): bool => $row['callback'] !== $callback || $row['priority'] !== (int) $priority));
    return count($known) !== count($GLOBALS['_wp_stubs']['registered_actions'][$hook]);
}
function do_action($hook, ...$args) {
    $GLOBALS['_wp_stubs']['fired_actions'][] = [
        'hook' => (string) $hook,
        'args' => $args,
    ];

    // Most unit tests only need hook registration to be harmless. Tests that
    // exercise an integration can opt in to real callback execution.
    if (empty($GLOBALS['_wp_stubs']['execute_actions'])) {
        return;
    }

    $actions = $GLOBALS['_wp_stubs']['registered_actions'][$hook] ?? [];
    usort($actions, static fn(array $left, array $right): int => $left['priority'] <=> $right['priority']);
    foreach ($actions as $action) {
        call_user_func_array(
            $action['callback'],
            array_slice($args, 0, (int) $action['accepted_args'])
        );
    }
}
function add_filter($hook, $callback, $priority = 10, $accepted_args = 1) {}
function remove_filter($hook, $callback, $priority = 10) { return true; }
function apply_filters($hook, $value, ...$args) {
    $callback = $GLOBALS['_wp_stubs']['filters'][$hook] ?? null;
    return is_callable($callback) ? $callback($value, ...$args) : $value;
}
function add_menu_page($page_title, $menu_title, $capability, $menu_slug, $callback = '', $icon_url = '', $position = null) { return $menu_slug; }
function plugin_dir_path($file) { return dirname($file) . '/'; }
function plugin_dir_url($file)  { return 'https://triplan.ma/wp-content/plugins/Triplan-CRM/'; }
function admin_url($path = '') { return 'https://triplan.ma/wp-admin/' . ltrim($path, '/'); }
function wp_date($format, $timestamp = null, $timezone = null) {
    $timestamp = $timestamp ?? time();
    if ($timezone instanceof DateTimeZone) {
        return (new DateTimeImmutable('@' . $timestamp))
            ->setTimezone($timezone)
            ->format($format);
    }

    return date($format, $timestamp);
}

// ── WP_User stub class ─────────────────────────────────────────────────────
if (!class_exists('WP_User')) {
    class WP_User {
        public $ID;
        public $user_email = 'test@triplan.ma';
        public $user_login = '';
        public $display_name = '';
        public $first_name  = '';
        public $last_name   = '';
        public $roles = [];
        public $caps = [];
        public $user_registered = '';

        public function __construct($id = 0, $name = '', $site_id = '') {
            if ($id instanceof \WP_User) {
                foreach (get_object_vars($id) as $key => $value) if (property_exists(self::class, $key)) $this->$key = $value;
                return;
            }
            $this->ID = $id;
            if (!is_object($id)) {
                $this->roles = $GLOBALS['_wp_stubs']['user_roles'][$id] ?? [];
                $this->user_registered = $GLOBALS['_wp_stubs']['user_registered'][$id] ?? '';
            }
            if (is_string($id) && strpos($id, '@') !== false) {
                $this->user_email = $id;
            }
        }

        public function exists()             { return !empty($this->ID); }
        public function set_role($role)      { $this->roles = [$role]; $GLOBALS['_wp_stubs']['roles_set'][] = [$this->ID, $role]; }
        public function add_role($role)      { $this->roles[] = $role; }
        public function remove_role($role)   { $this->roles = array_values(array_diff($this->roles, [$role])); }
        public function has_cap($cap)        { return current_user_can($cap); }
    }
}

// ── WP_Query stub class ────────────────────────────────────────────────────
if (!class_exists('WP_Query')) {
    class WP_Query {
        public $posts = [];
        public $found_posts = 0;
        public $max_num_pages = 1;
        public function __construct($args = []) {
            $GLOBALS['_wp_stubs']['last_wp_query_args'][] = $args;
            $posts = $GLOBALS['_wp_stubs']['wp_query_posts'] ?? [];
            $this->posts = $posts instanceof \Closure ? $posts($args) : $posts;
            $found = $GLOBALS['_wp_stubs']['wp_query_found_posts'] ?? count($this->posts);
            $this->found_posts = $found instanceof \Closure ? $found($args) : $found;
            $this->max_num_pages = $GLOBALS['_wp_stubs']['wp_query_max_num_pages'] ?? 1;
        }
        public function have_posts() { return !empty($this->posts); }
    }
}

// ── $wpdb global stub ──────────────────────────────────────────────────────
if (!isset($GLOBALS['wpdb'])) {
    $GLOBALS['wpdb'] = new class {
        public $prefix = 'wp_';
        public $posts    = 'wp_posts';
        public $postmeta = 'wp_postmeta';
        public $term_relationships = 'wp_term_relationships';
        public $term_taxonomy = 'wp_term_taxonomy';
        public $terms = 'wp_terms';
        public function get_results($query, $output = null) { return $GLOBALS['_wp_stubs']['wpdb_results'] ?? []; }
        public function get_col($query) { return $GLOBALS['_wp_stubs']['wpdb_col'] ?? []; }
        public function prepare($query, ...$args) { return $query; }
        public function esc_like($value) { return addcslashes((string) $value, '_%\\'); }
    };
}

// ── Taxonomy stubs ─────────────────────────────────────────────────────────
function get_term_by($field, $value, $taxonomy) {
    return $GLOBALS['_wp_stubs']['terms_by'][$taxonomy][$field][$value] ?? false;
}
function wp_insert_term($name, $taxonomy, $args = []) {
    $id = count($GLOBALS['_wp_stubs']['inserted_terms'] ?? []) + 1000;
    $slug = $args['slug'] ?? sanitize_key($name);
    $term = (object) ['name' => $name, 'slug' => $slug, 'term_id' => $id, 'term_taxonomy_id' => $id];
    $GLOBALS['_wp_stubs']['terms_by'][$taxonomy]['slug'][$slug] = $term;
    $GLOBALS['_wp_stubs']['terms_by'][$taxonomy]['term_taxonomy_id'][$id] = $term;
    $GLOBALS['_wp_stubs']['inserted_terms'][] = $term;
    return ['term_id' => $id, 'term_taxonomy_id' => $id];
}
function wp_set_object_terms($object_id, $terms, $taxonomy, $append = false) {
    $GLOBALS['_wp_stubs']['object_terms'][$object_id][$taxonomy] = (array) $terms;
    return $terms;
}

function wp_get_object_terms($object_id, $taxonomy, $args = []) {
    $terms = $GLOBALS['_wp_stubs']['object_terms'][$object_id][$taxonomy] ?? [];
    $fields = $args['fields'] ?? '';
    if ($fields === 'slugs') return $terms;
    return array_map(function($slug) { return (object)['slug' => $slug, 'name' => $slug]; }, $terms);
}

function has_term($term, $taxonomy, $object_id) {
    $key = "{$term}:{$taxonomy}:{$object_id}";
    return $GLOBALS['_wp_stubs']['has_term'][$key] ?? false;
}

function taxonomy_exists($taxonomy) {
    return in_array((string) $taxonomy, $GLOBALS['_wp_stubs']['taxonomies'] ?? [], true);
}

// ── Remote post stub ───────────────────────────────────────────────────────
function wp_remote_request($url, $args = []) {
    return ($args['method'] ?? 'GET') === 'POST' ? wp_remote_post($url, $args) : wp_remote_get($url, $args);
}
function wp_remote_get($url, $args = []) {
    $GLOBALS['_wp_stubs']['remote_gets'][] = ['url' => $url, 'args' => $args];
    $response = $GLOBALS['_wp_stubs']['remote_get_response']
        ?? ['response' => ['code' => 200], 'body' => '{"success":true}'];
    return is_callable($response) ? $response($url, $args) : $response;
}

function wp_remote_post($url, $args = []) {
    $GLOBALS['_wp_stubs']['remote_posts'][] = ['url' => $url, 'args' => $args];
    $response = $GLOBALS['_wp_stubs']['remote_post_response']
        ?? ['response' => ['code' => 200], 'body' => '{"success":true}'];
    return is_callable($response) ? $response($url, $args) : $response;
}

if (!class_exists('WP_Error')) {
    class WP_Error {
        public array $errors = [];
        public array $error_data = [];
        public function __construct($code = '', $message = '', $data = '') {
            if ($code !== '') $this->add($code, $message, $data);
        }
        public function add($code, $message, $data = ''): void {
            $this->errors[$code][] = $message;
            if ($data !== '') $this->error_data[$code] = $data;
        }
        public function get_error_codes(): array { return array_keys($this->errors); }
        public function get_error_code() { return $this->get_error_codes()[0] ?? ''; }
        public function get_error_messages($code = ''): array {
            return $code !== '' ? ($this->errors[$code] ?? []) : array_merge([], ...array_values($this->errors));
        }
        public function get_error_message($code = '') { return $this->get_error_messages($code ?: $this->get_error_code())[0] ?? ''; }
        public function get_error_data($code = '') { return $this->error_data[$code ?: $this->get_error_code()] ?? null; }
        public function has_errors(): bool { return $this->errors !== []; }
    }
}
function is_wp_error($thing) { return $thing instanceof WP_Error; }
function wp_remote_retrieve_response_code($response) {
    return is_array($response) ? (int) ($response['response']['code'] ?? 0) : 0;
}
function wp_remote_retrieve_body($response) {
    return is_array($response) ? (string) ($response['body'] ?? '') : '';
}
function wp_remote_retrieve_header($response, $header) {
    foreach (is_array($response) ? ($response['headers'] ?? []) : [] as $key => $value) {
        if (strcasecmp((string) $key, (string) $header) === 0) return $value;
    }
    return '';
}

// ── Scheduler stub ─────────────────────────────────────────────────────────
function as_schedule_single_action(
    $timestamp,
    $hook,
    $args = [],
    $group = '',
    $unique = false,
    $priority = 10
) {
    if (in_array($hook, $GLOBALS['_wp_stubs']['as_schedule_failure_hooks'] ?? [], true)) {
        return 0;
    }

    if ($unique) {
        $existing = as_has_scheduled_action($hook, $args, $group);
        if ($existing) {
            return 0;
        }
    }

    $observer = $GLOBALS['_wp_stubs']['as_schedule_observer'] ?? null;
    if (is_callable($observer)) {
        $observer($hook, $args, $group, $timestamp);
    }

    $id = count($GLOBALS['_wp_stubs']['scheduled_actions'] ?? []) + 1;
    $GLOBALS['_wp_stubs']['scheduled_actions'][] = [
        'id' => $id,
        'timestamp' => $timestamp,
        'hook' => $hook,
        'args' => $args,
        'group' => $group,
        'unique' => (bool) $unique,
        'priority' => (int) $priority,
        'recurring' => false,
    ];
    return $id;
}

function as_schedule_recurring_action(
    $timestamp,
    $interval,
    $hook,
    $args = [],
    $group = '',
    $unique = false,
    $priority = 10
) {
    $id = as_schedule_single_action($timestamp, $hook, $args, $group, $unique, $priority);
    foreach ($GLOBALS['_wp_stubs']['scheduled_actions'] as &$action) {
        if (($action['id'] ?? 0) === $id) {
            $action['recurring'] = true;
            $action['interval'] = (int) $interval;
            break;
        }
    }
    unset($action);
    return $id;
}

function as_enqueue_async_action($hook, $args = [], $group = '', $unique = false, $priority = 10) {
    return as_schedule_single_action(time(), $hook, $args, $group, $unique, $priority);
}

function as_has_scheduled_action($hook, $args = null, $group = '') {
    foreach ($GLOBALS['_wp_stubs']['scheduled_actions'] ?? [] as $action) {
        if (($action['hook'] ?? '') !== $hook) {
            continue;
        }
        if ($args !== null && ($action['args'] ?? []) !== $args) {
            continue;
        }
        if ($group !== '' && ($action['group'] ?? '') !== $group) {
            continue;
        }
        return true;
    }
    return false;
}

/** Same filters as Action Scheduler; a job is « pending » unless the test gives it another status. */
function as_get_scheduled_actions($args = [], $return_format = 'OBJECT') {
    $found = array_values(array_filter($GLOBALS['_wp_stubs']['scheduled_actions'] ?? [], static function (array $action) use ($args): bool {
        foreach (['hook', 'args', 'group', 'status'] as $key) {
            if (isset($args[$key]) && ($action[$key] ?? ($key === 'status' ? 'pending' : null)) !== $args[$key]) return false;
        }
        return true;
    }));
    $found = array_slice($found, 0, (int) ($args['per_page'] ?? 5));
    return $return_format === 'ids' ? array_column($found, 'id') : $found;
}

function as_next_scheduled_action($hook, $args = null, $group = '') {
    $next = false;
    foreach ($GLOBALS['_wp_stubs']['scheduled_actions'] ?? [] as $action) {
        if (($action['hook'] ?? '') !== $hook) {
            continue;
        }
        if ($args !== null && ($action['args'] ?? []) !== $args) {
            continue;
        }
        if ($group !== '' && ($action['group'] ?? '') !== $group) {
            continue;
        }
        $timestamp = (int) ($action['timestamp'] ?? 0);
        if ($next === false || $timestamp < $next) {
            $next = $timestamp;
        }
    }
    return $next;
}

function as_unschedule_all_actions($hook, $args = null, $group = '') {
    $GLOBALS['_wp_stubs']['unscheduled_actions'][] = [
        'hook' => $hook,
        'args' => $args,
        'group' => $group,
    ];
    $before = count($GLOBALS['_wp_stubs']['scheduled_actions'] ?? []);
    $GLOBALS['_wp_stubs']['scheduled_actions'] = array_values(array_filter(
        $GLOBALS['_wp_stubs']['scheduled_actions'] ?? [],
        static function (array $action) use ($hook, $args, $group): bool {
            if (($action['hook'] ?? '') !== $hook) {
                return true;
            }
            if ($args !== null && ($action['args'] ?? []) !== $args) {
                return true;
            }
            if ($group !== '' && ($action['group'] ?? '') !== $group) {
                return true;
            }
            return false;
        }
    ));
    return $before - count($GLOBALS['_wp_stubs']['scheduled_actions']);
}

function wp_schedule_single_event($timestamp, $hook, $args = [], $wp_error = false) {
    if (in_array($hook, $GLOBALS['_wp_stubs']['wp_schedule_failure_hooks'] ?? [], true)) {
        return false;
    }

    $GLOBALS['_wp_stubs']['scheduled_events'][] = [
        'timestamp' => (int) $timestamp,
        'hook' => (string) $hook,
        'args' => array_values((array) $args),
    ];
    return true;
}

function wp_next_scheduled($hook, $args = []) {
    $next = false;
    foreach ($GLOBALS['_wp_stubs']['scheduled_events'] ?? [] as $event) {
        if (($event['hook'] ?? '') !== $hook || ($event['args'] ?? []) !== array_values((array) $args)) {
            continue;
        }
        $timestamp = (int) ($event['timestamp'] ?? 0);
        if ($next === false || $timestamp < $next) {
            $next = $timestamp;
        }
    }
    return $next;
}

function wp_clear_scheduled_hook($hook, $args = []) {
    $before = count($GLOBALS['_wp_stubs']['scheduled_events'] ?? []);
    $GLOBALS['_wp_stubs']['scheduled_events'] = array_values(array_filter(
        $GLOBALS['_wp_stubs']['scheduled_events'] ?? [],
        static function (array $event) use ($hook, $args): bool {
            return ($event['hook'] ?? '') !== $hook
                || ($event['args'] ?? []) !== array_values((array) $args);
        }
    ));
    return $before - count($GLOBALS['_wp_stubs']['scheduled_events']);
}

// ── Misc WP stubs ──────────────────────────────────────────────────────────
function current_time($format) {
    if ($format === 'timestamp') return time();
    // A date, as in WordPress: strtotime() reads a bare number as a date on some days only.
    return date($format === 'mysql' ? 'Y-m-d H:i:s' : $format);
}
function current_datetime() {
    return new \DateTimeImmutable($GLOBALS['_wp_stubs']['now'] ?? 'now', wp_timezone());
}

function home_url($path = '')  { return ($GLOBALS['_wp_stubs']['home_url'] ?? 'https://triplan.ma') . $path; }
function site_url($path = '')  { return 'https://triplan.ma' . $path; }
function wp_upload_dir() {
    return $GLOBALS['_wp_stubs']['wp_upload_dir'] ?? [
        'error' => 'Upload directory is not configured in this test.',
    ];
}
function wp_kses_post($str)    { return $str; }
// Keeps the allowed tags (attributes are not filtered). Only AssignmentsTest stubbed it, in its own namespace, so the
// legacy suite, which leaves that file out, could not run anything that sanitizes rich text (CrmNextProvidersTest).
if (!function_exists('wp_kses')) {
    function wp_kses($html, $allowed = [], $protocols = []) { return strip_tags((string) $html, is_array($allowed) ? array_keys($allowed) : null); }
}
function esc_html($str)        { return htmlspecialchars((string) $str, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8', false); }
function esc_textarea($str)    { return htmlspecialchars((string) $str, ENT_QUOTES, 'UTF-8'); }
// WordPress's sign-out link as wp_nonce_url() returns it: escaped for HTML (&amp;) and signed (#1397, #1510).
if (!function_exists('wp_logout_url')) {
    function wp_logout_url($redirect = '') {
        $redirect = $redirect !== '' ? '&redirect_to=' . urlencode($redirect) : '';
        return esc_html(site_url('/wp-login.php?action=logout' . $redirect . '&_wpnonce=logout-nonce'));
    }
}
function sanitize_html_class($str, $fallback = '') { return preg_replace('/[^a-zA-Z0-9_-]/', '', (string) $str) ?: $fallback; }
function wp_rand($min = 0, $max = 0) { return $min; }
function checked($value, $current = true, $display = true) { $result = (string) $value === (string) $current ? ' checked="checked"' : ''; if ($display) echo $result; return $result; }
function selected($value, $current = true, $display = true) { $result = (string) $value === (string) $current ? ' selected="selected"' : ''; if ($display) echo $result; return $result; }
function wp_create_nonce($action = -1) { return 'test-nonce'; }
function esc_attr($str)        { return htmlspecialchars((string) $str, ENT_QUOTES, 'UTF-8'); }
function esc_html__($text, $domain = 'default') { return $text; }
function esc_url($url)         { return (string) $url; }
function esc_url_raw($url)     { return (string) $url; }
function sanitize_title($title) {
    $title = strtolower(remove_accents(wp_strip_all_tags((string) $title)));
    $title = preg_replace('/[^a-z0-9 _-]+/', '', $title) ?? '';
    return trim((string) (preg_replace('/[\s_-]+/', '-', $title) ?? ''), '-');
}
function sanitize_email($email) {
    $sanitized = filter_var((string) $email, FILTER_SANITIZE_EMAIL);
    return is_string($sanitized) ? $sanitized : '';
}
function is_email($email)      { return filter_var((string) $email, FILTER_VALIDATE_EMAIL) ?: false; }
function wp_reset_postdata()   {}
if (!function_exists('post_type_exists')) {
    function post_type_exists($post_type) { return !in_array((string) $post_type, $GLOBALS['_wp_stubs']['missing_post_types'] ?? [], true); }
}
if (!function_exists('mysql2date')) {
    function mysql2date($format, $date) { $time = strtotime((string) $date); return $time === false ? false : date($format, $time); }
}
function add_query_arg($args, $url = '', $target_url = null) {
    if (!is_array($args)) {
        $args = [(string) $args => $url];
        $url = $target_url ?? '';
    }
    $url = (string) $url;
    return $url . (strpos($url, '?') === false ? '?' : '&') . http_build_query($args);
}
function get_post_type($post_id) { return $GLOBALS['_wp_stubs']['post_types'][$post_id] ?? 'post'; }

function is_page($page = '') {
    return in_array($GLOBALS['_wp_stubs']['current_page'] ?? '', (array) $page, true);
}
function wp_delete_post($id, $force = false) {
    $GLOBALS['_wp_stubs']['deleted_posts'][] = (int) $id;
    return true;
}
function wp_delete_user($id) { return true; }
function get_users($args = []) { return isset($GLOBALS['_wp_stubs']['get_users_callback']) ? ($GLOBALS['_wp_stubs']['get_users_callback'])($args) : []; }
function get_user_by($field, $value) {
    $field = strtolower($field);
    if ($field === 'email' && isset($GLOBALS['_wp_stubs']['users_by_email'][strtolower((string) $value)])) {
        return $GLOBALS['_wp_stubs']['users_by_email'][strtolower((string) $value)];
    }
    if ($field === 'id' && isset($GLOBALS['_wp_stubs']['users_by_id'][(int) $value])) {
        return $GLOBALS['_wp_stubs']['users_by_id'][(int) $value];
    }

    return (object)['ID' => $value, 'user_email' => 'test@triplan.ma'];
}
function get_the_ID() { return $GLOBALS['_wp_stubs']['current_post_id'] ?? 0; }
function get_the_terms($post_id, $taxonomy) { return $GLOBALS['_wp_stubs']['post_terms'][$post_id][$taxonomy] ?? []; }
function get_post($id) {
    if (is_object($id)) return $id;
    return (object)[
        'ID' => (int) $id,
        'post_title' => "Post {$id}",
        'post_type' => $GLOBALS['_wp_stubs']['post_types'][(int) $id] ?? 'lead',
        'post_status' => $GLOBALS['_wp_stubs']['post_status'][(int) $id] ?? 'publish',
        'post_date' => $GLOBALS['_wp_stubs']['post_dates'][(int) $id] ?? '2026-04-01 10:00:00',
        'post_date_gmt' => $GLOBALS['_wp_stubs']['post_dates_gmt'][(int) $id] ?? '',
        'post_parent' => $GLOBALS['_wp_stubs']['post_parent'][(int) $id] ?? 0,
        'post_author' => $GLOBALS['_wp_stubs']['post_author'][(int) $id] ?? 0,
        'post_name' => $GLOBALS['_wp_stubs']['post_names'][(int) $id] ?? '',
        'post_content' => $GLOBALS['_wp_stubs']['posts'][(int) $id]['post_content'] ?? '',
    ];
}
function get_page_by_path($path, $output = 'OBJECT', $post_type = 'page') {
    $id = (int) ($GLOBALS['_wp_stubs']['pages_by_path'][$post_type][$path] ?? 0);
    return $id > 0 ? get_post($id) : null;
}
function get_post_time($format = 'U', $gmt = false, $post = null) { return get_the_date($format, $post); }
function get_the_date($format = '', $post = null) {
    $post_object = get_post($post);
    $post_date = $post_object->post_date ?? '2026-04-01 10:00:00';
    $timestamp = strtotime($post_date) ?: time();
    return $format ? date($format, $timestamp) : $post_date;
}
function get_post_field($field, $post = null, $context = 'display') {
    return get_post($post)->{$field} ?? '';
}
function wp_get_attachment_url($id) { return "https://triplan.ma/wp-content/uploads/{$id}.jpg"; }
function wp_get_attachment_image_url($id, $size = 'thumbnail') { return wp_get_attachment_url($id); }
// A media file on disk, by attachment id ($GLOBALS['_wp_stubs']['attached_files']); none by default.
if (!function_exists('get_attached_file')) {
    function get_attached_file($id, $unfiltered = false) { return $GLOBALS['_wp_stubs']['attached_files'][(int) $id] ?? false; }
}
function wp_delete_attachment($id, $force = false) { $GLOBALS['_wp_stubs']['deleted_attachments'][] = (int) $id; return true; }
function wp_get_attachment_image_src($id, $size = 'thumbnail', $icon = false) {
    return $GLOBALS['_wp_stubs']['attachment_image_src'][(int) $id][$size] ?? false;
}
function wp_get_attachment_image_srcset($id, $size = 'medium', $image_meta = null) {
    return $GLOBALS['_wp_stubs']['attachment_image_srcset'][(int) $id][$size] ?? false;
}
function wp_cache_delete($key, $group = '') {
    $GLOBALS['_wp_stubs']['cache_deletes'][] = ['key' => $key, 'group' => $group];
    if ($group === 'post_meta') unset($GLOBALS['_wp_stubs']['post_meta_read'][$key]);
    // A transient is an option, unless a cache outside the database holds its only copy.
    if (!wp_using_ext_object_cache()) {
        if ($group === 'options' && str_starts_with((string) $key, '_transient_')) {
            unset($GLOBALS['_wp_stubs']['transients_read'][substr((string) $key, strlen('_transient_'))]);
        }
    } elseif ($group === 'transient') {
        delete_transient($key);
        unset($GLOBALS['_wp_stubs']['transients_read'][$key]);
    }
    return true;
}
function wp_using_ext_object_cache($using = null) {
    return !empty($GLOBALS['_wp_stubs']['ext_object_cache']);
}
function wp_cache_get($key, $group = '', $force = false, &$found = null) {
    if ($force && $group === 'transient') {
        unset($GLOBALS['_wp_stubs']['transients_read'][$key]);
        return get_transient($key);
    }
    return false;
}
function acf_flush_value_cache($post_id = 0, $name = '') {
    $GLOBALS['_wp_stubs']['acf_value_cache_flushes'][] = [
        'post_id' => (int) $post_id,
        'name' => (string) $name,
    ];
    if ($name !== '') {
        unset($GLOBALS['_wp_stubs']['get_field'][(string) $name . ':' . (int) $post_id]);
        return;
    }
    foreach (array_keys($GLOBALS['_wp_stubs']['get_field'] ?? []) as $cache_key) {
        if (substr((string) $cache_key, -strlen(':' . (int) $post_id)) === ':' . (int) $post_id) {
            unset($GLOBALS['_wp_stubs']['get_field'][$cache_key]);
        }
    }
}
function wp_timezone() { return new \DateTimeZone('Africa/Casablanca'); }
function absint($value) { return abs((int) $value); }
function wp_generate_password($length = 12, $special_chars = true, $extra_special = false) {
    return str_repeat('x', $length);
}
function wp_generate_uuid4() {
    static $counter = 0;
    $counter++;
    return sprintf('00000000-0000-4000-8000-%012d', $counter);
}
function wp_create_user($email, $password, $login = '') {
    static $next_user_id = 500;
    $id = $next_user_id++;
    $GLOBALS['_wp_stubs']['users'][$id] = ['email' => $email];
    return $id;
}
function wp_update_user($data) { return $data['ID'] ?? 0; }
function get_userdata($id) {
    return $GLOBALS['_wp_stubs']['users_by_id'][(int)$id]
        ?? ((int)$id > 0 && (int)$id === (int)get_current_user_id() ? wp_get_current_user() : false);
}
function wp_get_current_user() {
    $id = $GLOBALS['_current_user_id'] ?? 0;
    $user = new \WP_User($id);
    $user->roles = $GLOBALS['_current_user_roles'] ?? [];
    return $user;
}

if (!defined('MINUTE_IN_SECONDS'))      define('MINUTE_IN_SECONDS', 60);
if (!defined('HOUR_IN_SECONDS'))        define('HOUR_IN_SECONDS', 3600);
if (!defined('DAY_IN_SECONDS'))         define('DAY_IN_SECONDS', 86400);
if (!defined('WEEK_IN_SECONDS'))        define('WEEK_IN_SECONDS', 604800);

/**
 * Helper: reset all stub state between tests.
 */
function wp_reset_stubs() {
    $GLOBALS['_wp_stubs']          = [];
    $GLOBALS['_wp_response']       = null;
    $GLOBALS['_current_user_caps'] = [];
    $GLOBALS['_current_user_roles'] = [];
    $GLOBALS['_current_user_id']   = 0;
    $GLOBALS['_is_logged_in']      = false;
    $GLOBALS['_wp_post_meta']      = [];
    $GLOBALS['_wp_user_meta']      = [];
    $GLOBALS['_wp_options']        = [];
    $GLOBALS['_wp_transients']     = [];
    $GLOBALS['_wp_stubs']['object_terms']       = [];
    $GLOBALS['_wp_stubs']['remote_posts']       = [];
    $GLOBALS['_wp_stubs']['remote_post_response'] = null;
    $GLOBALS['_wp_stubs']['remote_gets']        = [];
    $GLOBALS['_wp_stubs']['remote_get_response'] = null;
    $GLOBALS['_wp_stubs']['nonce_valid']        = true;
    $GLOBALS['_wp_stubs']['checked_nonces']     = [];
    $GLOBALS['_wp_stubs']['whatsapp_logs']      = [];
    $GLOBALS['_wp_stubs']['cron_audit_logs']    = [];
    $GLOBALS['_wp_stubs']['scheduled_actions']  = [];
    $GLOBALS['_wp_stubs']['unscheduled_actions'] = [];
    $GLOBALS['_wp_stubs']['as_schedule_failure_hooks'] = [];
    $GLOBALS['_wp_stubs']['scheduled_events']   = [];
    $GLOBALS['_wp_stubs']['wp_schedule_failure_hooks'] = [];
    $GLOBALS['_wp_stubs']['registered_actions'] = [];
    $GLOBALS['_wp_stubs']['fired_actions']      = [];
    $GLOBALS['_wp_stubs']['execute_actions']    = false;
    $GLOBALS['_wp_stubs']['post_types']         = [];
    $GLOBALS['_wp_stubs']['post_parent']        = [];
    $GLOBALS['_wp_stubs']['post_dates']         = [];
    $GLOBALS['_wp_stubs']['wp_query_posts']     = [];
    $GLOBALS['_wp_stubs']['wp_query_found_posts'] = 0;
    $GLOBALS['_wp_stubs']['last_wp_query_args'] = [];
    $GLOBALS['_wp_stubs']['wpdb_results']       = [];
    $GLOBALS['_wp_stubs']['wpdb_col']           = [];
    $GLOBALS['_wp_stubs']['update_post_meta_failures'] = [];
    $GLOBALS['_wp_stubs']['cache_deletes']      = [];
    $GLOBALS['_wp_stubs']['acf_value_cache_flushes'] = [];
    $GLOBALS['_wp_stubs']['has_term']           = [];
    $GLOBALS['_wp_stubs']['taxonomies']         = [];
}
