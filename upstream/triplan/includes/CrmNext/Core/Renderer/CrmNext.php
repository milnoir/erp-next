<?php
namespace CrmNext\Core\Renderer;

use CrmNext\Core\{App, Hooks};
use CrmNext\Core\Access\{CrmAccess, CrmNextActionAccess, CrmRoles};
use CrmNext\Core\Auth\CrmLoginFlow;
use CrmNext\Core\I18n\CrmNextLocale;
use CrmNext\Core\Preferences\{CrmNextTabGroups, CrmNextTablePreferences, CrmNextWorkspacePreferences};

/**
 * The CRM Next page: its document, bootstrap configuration and sign-in card. Page and AJAX authorization remain
 * server-owned. The application adds its pages, route details and configuration through Hooks
 * (docs/crm-next-core.md#php-hooks).
 */
final class CrmNext
{
    public const BOOTSTRAP = '<!--TRIPLAN_NEXT_BOOTSTRAP-->';
    /** shell.html's tab icon: an empty one, so the browser asks for no /favicon.ico. */
    private const NO_ICON = '<link rel="icon" href="data:,">';
    /** Route query values the page always receives; the application adds its own (hook renderer.query_keys). */
    private const QUERY_KEYS = ['tab', 'view', 'doc', 'id', 'user_id', 'role_id', 'task_id', 'type_id', 'contact_id', 'comment_id', 'preview', 'access_denied'];
    /** Shell texts when the application gives none (hook renderer.brand). */
    private const BRAND = ['title' => 'CRM Next', 'name' => 'CRM Next', 'homeLabel' => 'Accueil du CRM', 'team' => 'CRM Next', 'teamInitial' => 'C', 'space' => '', 'environment' => '', 'stylesheet' => '', 'letterMark' => '', 'icon' => ''];
    /** Transient holding the last computed asset version and the file fingerprint it belongs to (#1271). */
    private const VERSION_CACHE = 'crm_next_asset_version';
    /** Bundle files hashed with LF line endings, so a Windows checkout gives the same version. */
    private const TEXT_EXTENSIONS = ['js', 'css', 'html', 'json', 'svg', 'txt', 'md', 'map'];

    /** Whether CRM Next serves this site (App::available(), hook next.available). */
    public static function available(): bool
    {
        return App::available();
    }

    /** Called only from the CRM document route, after CrmAccess::guardPage(). */
    public static function render(string $page): void
    {
        if (!self::available()) throw new \LogicException('The new CRM frontend is staging-only.');
        if (!defined('DONOTCACHEPAGE')) define('DONOTCACHEPAGE', true);
        nocache_headers();
        header('X-Robots-Tag: noindex, nofollow');
        header('Referrer-Policy: no-referrer');
        if (isset(self::signInPages()[$page])) {
            include __DIR__ . '/Views/crm-next-auth.php';
            return;
        }
        $config = self::config($page, $_GET);
        include __DIR__ . '/Views/crm-next.php';
    }

    /**
     * Pages shown on the sign-in card instead of the workspace: `login` and the application's own
     * (hook renderer.sign_in_pages: list of `page => callable(): {title, auth, form, scripts?, styles?}`).
     *
     * @return array<string,callable>
     */
    public static function signInPages(): array
    {
        return array_merge(['login' => [self::class, 'loginPage']], ...Hooks::all('renderer.sign_in_pages'));
    }

    /** The sign-in page (CrmLoginFlow). A signed-in user goes to their workspace (hook navigation.landing). */
    public static function loginPage(): array
    {
        if (is_user_logged_in()) {
            $requested = isset($_REQUEST['redirect_to']) && is_scalar($_REQUEST['redirect_to']) ? (string) wp_unslash($_REQUEST['redirect_to']) : '';
            $landing = Hooks::get('navigation.landing');
            wp_safe_redirect($landing ? $landing((int) get_current_user_id(), $requested) : home_url('/CRM/home')); exit;
        }
        $scriptsBefore = function_exists('wp_scripts') ? wp_scripts()->queue : [];
        $stylesBefore = function_exists('wp_styles') ? wp_styles()->queue : [];
        $auth = CrmLoginFlow::state();
        // Only the two-step verification plugins' assets; the classic CRM and theme hooks never run.
        return [
            'title' => (string) ($auth['title'] ?? 'Se connecter'),
            'auth' => $auth,
            'form' => __DIR__ . '/Views/crm-next-auth-login.php',
            'scripts' => function_exists('wp_scripts') ? array_values(array_diff(wp_scripts()->queue, $scriptsBefore)) : [],
            'styles' => function_exists('wp_styles') ? array_values(array_diff(wp_styles()->queue, $stylesBefore)) : [],
        ];
    }

    public static function config(string $page, array $query = []): array
    {
        if (!self::available() || !is_user_logged_in() || !CrmAccess::admitted()) {
            throw new \DomainException('Accès CRM refusé.');
        }
        $routePermission = CrmAccess::pagePermission($page, $query);
        $open = array_merge(['home', 'profile'], Hooks::all('access.open_pages'));
        // The application's own route rules decide first (true: open, false: denied); then the page permission.
        $allowedRoute = null;
        foreach (Hooks::all('renderer.route_rule') as $rule) {
            $allowedRoute = $rule($page, $query);
            if ($allowedRoute !== null) break;
        }
        $allowedRoute ??= in_array($page, $open, true) || CrmAccess::allows($routePermission);
        if (!$allowedRoute) throw new \DomainException('Accès au module refusé.');
        $user = wp_get_current_user();
        $roleLabels = array_intersect_key(CrmRoles::shown(), array_flip((array) $user->roles));
        $name = trim((string) ($user->display_name ?: $user->user_login));
        $parts = preg_split('/\s+/u', $name, -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $initials = $parts ? mb_strtoupper(mb_substr($parts[0], 0, 1) . (count($parts) > 1 ? mb_substr(end($parts), 0, 1) : '')) : '';
        $menu = Hooks::get('renderer.navigation');
        $navigation = $menu ? $menu() : [];
        $allowed = $open;
        $titles = [];
        $collect = static function (array $items) use (&$collect, &$allowed, &$titles): void {
            foreach ($items as $item) {
                if (!empty($item['page'])) { $allowed[] = $item['page']; $titles[$item['page']] = $item['title']; }
                if (!empty($item['children'])) $collect($item['children']);
            }
        };
        foreach ($navigation as $items) $collect($items);
        // Pages outside the menu the user may still open.
        foreach (Hooks::all('renderer.pages') as $pages) array_push($allowed, ...$pages());
        // Linked/personal pages already passed their record-aware page guard.
        $allowed[] = $page;
        $routeQuery = [];
        foreach (array_unique(array_merge(self::QUERY_KEYS, (array) Hooks::get('renderer.query_keys', []))) as $key) {
            if (isset($query[$key]) && is_scalar($query[$key])) $routeQuery[$key] = sanitize_text_field(wp_unslash((string) $query[$key]));
        }
        $titles = array_merge($titles, ...Hooks::all('renderer.titles'));
        $route = ['page' => $page, 'query' => $routeQuery, 'title' => $titles[$page] ?? ucwords(str_replace('-', ' ', $page))];
        foreach (Hooks::all('renderer.route') as $extend) $route = $extend($route, $routePermission);
        $avatar = Hooks::get('renderer.avatar_url');
        $config = [
            'ajaxUrl' => admin_url('admin-ajax.php'),
            'nonce' => wp_create_nonce('triplan_nonce'),
            'workspaceSections' => CrmNextWorkspacePreferences::current(),
            // Groups of open tabs saved to the account (#1677), with the record names the user may read.
            'tabGroups' => (object) CrmNextTabGroups::forPage(),
            // Table layouts saved to the account; an object even when empty, as the table code expects.
            'prefs' => (object) CrmNextTablePreferences::current(),
            'presenceNonce' => wp_create_nonce('triplan_record_presence'),
            'richNonce' => wp_create_nonce('triplan-rich-editor'),
            'historyNonce' => wp_create_nonce('triplan_object_history'),
            'canViewRevisions' => current_user_can('manage_options'),
            'recordActions' => CrmNextActionAccess::permissions(),
            'user' => ['id'=>(int) $user->ID, 'name'=>$name, 'initials'=>$initials, 'roleLabel'=>implode(' · ', $roleLabels), 'avatarUrl'=>$avatar ? $avatar((int) $user->ID) : ''],
            'account' => ['profileUrl'=>home_url('/CRM/profile')],
            'route' => $route,
            'allowedPages' => array_values(array_unique($allowed)),
            'navigation' => $navigation,
            'baseUrl' => home_url('/CRM/'),
            'assetBase' => App::url('assets/crm-next/'),
            'assetVersion' => self::assetVersion(App::path('assets/crm-next')),
            'logoutUrl' => self::logoutUrl(),
            'environment' => self::brand()['environment'],
            // Interface language, number/date formats and currency (#1047).
            'i18n' => CrmNextLocale::config(),
        ];
        // The application's own keys (hook renderer.config: list of callable(config): keys to add or replace).
        foreach (Hooks::all('renderer.config') as $extend) $config = array_merge($config, $extend($config));
        return $config;
    }

    /**
     * The sign-out link as a plain URL (#1510): the application's (hook navigation.logout_url: callable(): string) or
     * WordPress's. wp_logout_url() escapes for HTML (&amp;), but the page reads the link from JSON and opens it as is,
     * so the nonce would arrive under the wrong name and WordPress would ask to confirm. Pages escape it on output.
     */
    public static function logoutUrl(): string
    {
        $logout = Hooks::get('navigation.logout_url');
        return str_replace('&amp;', '&', $logout ? (string) $logout() : wp_logout_url());
    }

    /**
     * The bundle's version for lazy-loaded files (#1271): the first 20 hex characters of a SHA-256 over every bundle
     * file's path and content (text files with LF line endings), computed here instead of being committed. A cheap
     * fingerprint of paths, sizes and modification times keys the cached result, so the files are read again only
     * after one is added, removed or rewritten; a deployment that copies no bundle file keeps the version.
     */
    private static function assetVersion(string $bundle): string
    {
        $bundle = rtrim($bundle, '/\\');
        if (!is_dir($bundle)) return '';
        $files = [];
        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($bundle, \FilesystemIterator::SKIP_DOTS)) as $file) {
            // bundle-manifest.json held the committed version until #1271; an older copy of it must not count.
            if ($file->isFile() && $file->getFilename() !== 'bundle-manifest.json') {
                $files[str_replace('\\', '/', substr($file->getPathname(), strlen($bundle) + 1))] = $file;
            }
        }
        ksort($files, SORT_STRING);
        $fingerprint = hash_init('sha256');
        foreach ($files as $path => $file) hash_update($fingerprint, $path . "\0" . $file->getSize() . "\0" . $file->getMTime() . "\n");
        $key = hash_final($fingerprint);
        $cached = get_transient(self::VERSION_CACHE);
        if (is_array($cached) && ($cached['key'] ?? null) === $key && is_string($cached['version'] ?? null)) return $cached['version'];
        $digest = hash_init('sha256');
        foreach ($files as $path => $file) {
            $content = (string) file_get_contents($file->getPathname());
            if (in_array(strtolower($file->getExtension()), self::TEXT_EXTENSIONS, true)) $content = str_replace("\r\n", "\n", $content);
            hash_update($digest, $path . "\0" . $content . "\0");
        }
        $version = substr(hash_final($digest), 0, 20);
        set_transient(self::VERSION_CACHE, ['key' => $key, 'version' => $version], WEEK_IN_SECONDS);
        return $version;
    }

    /** A versioned front-end file (hook assets.version: callable(file): version; else its modification time). */
    public static function asset(string $path): string
    {
        $file = 'assets/crm-next/' . ltrim($path, '/');
        $version = Hooks::get('assets.version');
        $version = $version ? $version($file) : (is_file(App::path($file)) ? filemtime(App::path($file)) : 0);
        return App::url($file) . '?v=' . $version;
    }

    /**
     * Shell brand and environment label (#1017): the application's values (hook renderer.brand), each overridable
     * through the `triplan_crm_next_brand` filter. The generated shell carries one TRIPLAN_NEXT_BRAND_* token per text.
     * `stylesheet` is the bundle file that draws the mark (.brand-symbol): the sign-in card loads it (#1565).
     * `letterMark` (true): that sheet only gives the colours, the card keeps the name's first letter (#1583).
     * `icon` is the bundle file of the browser tab's icon (#1571).
     *
     * @return array{title:string,name:string,homeLabel:string,team:string,teamInitial:string,space:string,environment:string,stylesheet:string,letterMark:string,icon:string}
     */
    public static function brand(): array
    {
        $defaults = array_merge(self::BRAND, array_intersect_key((array) Hooks::get('renderer.brand', []), self::BRAND));
        $brand = apply_filters('triplan_crm_next_brand', $defaults);
        $brand = is_array($brand) ? array_intersect_key($brand, $defaults) : [];
        $brand = array_map('strval', array_merge($defaults, array_filter($brand, 'is_scalar')));
        // The core's own home label follows the user's language; an application's label is its own (#1047).
        $brand['homeLabel'] = CrmNextLocale::shown($brand['homeLabel'], self::BRAND['homeLabel']);
        return $brand;
    }

    /** The tab icon's link (#1571): the brand's bundle file, or the empty icon. */
    public static function iconLink(): string
    {
        $icon = self::brand()['icon'];
        return $icon === '' ? self::NO_ICON : '<link rel="icon" href="' . esc_url(self::asset($icon)) . '">';
    }

    public static function document(string $html, array $config): string
    {
        if (substr_count($html, self::BOOTSTRAP) !== 1) throw new \RuntimeException('CRM frontend bootstrap is missing or duplicated.');
        // Interface language (#1047): the shell's static texts first, while the tokens are still in place.
        $locale = (string) ($config['i18n']['locale'] ?? CrmNextLocale::SOURCE);
        $html = CrmNextLocale::shell($html, $locale);
        $json = wp_json_encode($config, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
        $bootstrap = '<base href="' . esc_url($config['assetBase']) . '"><meta name="robots" content="noindex,nofollow"><script>window.CrmNextConfig=window.TriplanNextConfig=' . $json . ';try{document.documentElement.dataset.theme=localStorage.getItem("triplan-next-theme")==="dark"?"dark":"light";}catch{}</script>';
        $html = str_replace([self::BOOTSTRAP, '<!--TRIPLAN_NEXT_USER_NAME-->', '<!--TRIPLAN_NEXT_USER_INITIALS-->', '<!--TRIPLAN_NEXT_ENVIRONMENT-->', '<!--TRIPLAN_NEXT_PAGE_TITLE-->'], [$bootstrap, esc_html($config['user']['name']), esc_html($config['user']['initials']), esc_html($config['environment']), esc_html($config['route']['title'])], $html);
        // The page language and, after i18n.js, the locale's dictionaries (none in French).
        $html = str_replace(['<html lang="fr">', CrmNextLocale::TOKEN], ['<html lang="' . esc_attr($locale) . '">', CrmNextLocale::scripts($locale)], $html);
        $html = str_replace(self::NO_ICON, self::iconLink(), $html);
        $brand = self::brand();
        $html = str_replace(
            ['<!--TRIPLAN_NEXT_BRAND_TITLE-->', '<!--TRIPLAN_NEXT_BRAND_NAME-->', '<!--TRIPLAN_NEXT_BRAND_HOME_LABEL-->', '<!--TRIPLAN_NEXT_BRAND_TEAM-->', '<!--TRIPLAN_NEXT_BRAND_TEAM_INITIAL-->', '<!--TRIPLAN_NEXT_BRAND_SPACE-->'],
            [esc_html($brand['title']), esc_html($brand['name']), esc_attr($brand['homeLabel']), esc_html($brand['team']), esc_html($brand['teamInitial']), esc_html($brand['space'])],
            $html
        );
        return preg_replace_callback('/\b(src|href)="([^":?#]+\.(?:css|js))"/i', static function ($match) {
            if (str_starts_with($match[2], '/') || str_contains($match[2], '..')) return $match[0];
            return $match[1] . '="' . esc_url(self::asset($match[2])) . '"';
        }, $html);
    }
}
