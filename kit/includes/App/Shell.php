<?php
namespace {{PHP_NAMESPACE}}\App;

use CrmNext\Core\App;
use CrmNext\Core\Hooks;

/** The project's parts of the CRM Next page and sign-in: brand, page titles, interface language. */
final class Shell
{
    /** The project's name in the CRM, the sign-in card and server logs. */
    public const NAME = <<<'NAME'
{{PROJECT_NAME}}
NAME;

    /** Whether app.css draws the project's own logo (.brand-symbol). The sign-in card loads app.css for the project's
     * colours and shows that logo, or the name's first letter while this is false (the starter's plain square is no
     * logo). The kickoff sets it when it applies an approved logo; set it yourself once app.css draws one. */
    private const HAS_LOGO = false;

    /** The browser tab's icon, a bundle file: a square PNG readable at 16 px on light and dark tabs. Empty keeps an
     * empty icon. The kickoff sets the approved icon, else the logo when it is a raster file; set it yourself when
     * you add one (identity/ holds the approved files). The local preview reads it here too. */
    private const TAB_ICON = '';

    /** Staging host: the brand shows « Staging » there. */
    private const STAGING_HOST = '{{STAGING_HOST}}';

    /** Titles of the generic module pages; menu items name the others. */
    private const TITLES = [
        'home' => 'Accueil',
        'profile' => 'Mon profil',
        'calendar' => 'Mon calendrier',
        'tasks' => 'Tâches',
        'task-types' => 'Types de tâches',
        'users' => 'Utilisateurs',
        'roles' => 'Rôles',
        'menu-builder' => 'Menus',
        'dashboard' => 'Tableaux de bord',
    ];

    public static function register(): void
    {
        Hooks::provide('renderer.brand', self::brand());
        Hooks::add('renderer.titles', self::TITLES);
        // The route's query keys: the renderer's own (this list replaces them, so it repeats them all), and the contact
        // a contacts link opens (contacts module). A bell link opens a comment with comment_id.
        Hooks::provide('renderer.query_keys', ['tab', 'view', 'doc', 'id', 'user_id', 'role_id', 'task_id', 'type_id',
            'comment_id', 'preview', 'access_denied', 'contact_id']);
        // Interface language (#1047 in Triplan CRM): French by default, English on request; amounts in euros;
        // the public-holiday datasets copied with the project (assets/crm-next/holidays/).
        Hooks::provide('i18n.defaults', [
            'default' => 'fr',
            'locales' => ['fr', 'en'],
            'currency' => 'EUR',
            'holidays' => array_map(static fn($file) => basename($file, '.js'), glob(App::path('assets/crm-next/holidays/*.js')) ?: []),
        ]);
    }

    /** Shell texts, sign-in colours and mark, tab icon (CrmNext::brand()); the core keeps its home label, translated. */
    private static function brand(): array
    {
        $staging = strtolower((string) parse_url((string) get_option('home', ''), PHP_URL_HOST)) === self::STAGING_HOST;
        $initial = function_exists('mb_substr') ? mb_substr(self::NAME, 0, 1) : substr(self::NAME, 0, 1);
        return [
            'title' => self::NAME . ($staging ? ' · Staging' : ''),
            'name' => self::NAME,
            'team' => self::NAME,
            'teamInitial' => function_exists('mb_strtoupper') ? mb_strtoupper($initial) : strtoupper($initial),
            'environment' => $staging ? 'Staging' : '',
            'stylesheet' => 'app.css',
            'letterMark' => !self::HAS_LOGO,
            'icon' => self::TAB_ICON,
        ];
    }
}
