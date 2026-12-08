<?php
namespace CrmNext\Core\I18n;

use CrmNext\Core\{App, Hooks};

/**
 * CRM Next interface language (#1047). French is the source language; another locale translates it with the
 * dictionaries in assets/crm-next/i18n/<locale>/*.js (strict JSON inside CrmNextI18n.add(...)), shared with
 * the front end. The application offers its locales through the `crm_next_i18n` filter; each user chooses one
 * of them in « Mon profil ». The filter also names the public-holiday datasets shown on calendars
 * (assets/crm-next/holidays/<name>.js). The application's own defaults (currency, holiday datasets…) come first
 * (hook i18n.defaults).
 */
final class CrmNextLocale
{
    public const META = '_crm_next_locale';
    public const TOKEN = '<!--CRM_NEXT_I18N-->';
    public const SOURCE = 'fr';
    private const USER_NAME = '<!--TRIPLAN_NEXT_USER_NAME-->';
    private const DEFAULTS = [
        'default' => self::SOURCE,
        'locales' => [self::SOURCE],
        // Intl tags for numbers and dates, the currency, and the money pattern of each locale.
        'intl' => ['fr' => 'fr-FR', 'en' => 'en-GB'],
        'currency' => 'EUR',
        'money' => ['fr' => '{amount} {currency}', 'en' => '{currency} {amount}'],
        // Public-holiday datasets on calendars; an empty list shows none and hides their switch.
        'holidays' => [],
    ];
    /** @var array<string,array<string,string>> */
    private static array $dictionaries = [];

    /** @return array{default:string,locales:list<string>,intl:array<string,string>,currency:string,money:array<string,string>,holidays:list<string>} */
    public static function settings(): array
    {
        $defaults = self::defaults();
        $settings = apply_filters('crm_next_i18n', $defaults);
        $settings = is_array($settings) ? $settings : [];
        $locales = [self::SOURCE];
        foreach ((array) ($settings['locales'] ?? []) as $locale) {
            if (is_string($locale) && self::exists($locale) && !in_array($locale, $locales, true)) $locales[] = $locale;
        }
        $default = is_string($settings['default'] ?? null) && in_array($settings['default'], $locales, true) ? $settings['default'] : self::SOURCE;
        $strings = static fn($value, array $fallback): array => array_merge($fallback, array_filter(is_array($value) ? $value : [], static fn($item, $key) => is_string($key) && is_string($item) && $item !== '', ARRAY_FILTER_USE_BOTH));
        $currency = is_string($settings['currency'] ?? null) && preg_match('/\A[A-Za-z]{3}\z/', $settings['currency']) ? strtoupper($settings['currency']) : $defaults['currency'];
        $holidays = array_values(array_unique(array_filter((array) ($settings['holidays'] ?? []), static fn($name) => is_string($name)
            && preg_match('/\A[a-z][a-z0-9-]*\z/', $name) && is_file(App::path('assets/crm-next/holidays/' . $name . '.js')))));
        return ['default' => $default, 'locales' => $locales, 'intl' => $strings($settings['intl'] ?? null, $defaults['intl']),
            'currency' => $currency, 'money' => $strings($settings['money'] ?? null, $defaults['money']), 'holidays' => $holidays];
    }

    /** The core defaults with the application's own (hook i18n.defaults: the same keys), before the filter. */
    private static function defaults(): array
    {
        return array_merge(self::DEFAULTS, array_intersect_key((array) Hooks::get('i18n.defaults', []), self::DEFAULTS));
    }

    /** The user's chosen locale when the application still offers it, else the application default. */
    public static function current(int $user = 0): string
    {
        $settings = self::settings();
        $user = $user ?: (int) get_current_user_id();
        $chosen = $user ? get_user_meta($user, self::META, true) : '';
        return is_string($chosen) && in_array($chosen, $settings['locales'], true) ? $chosen : $settings['default'];
    }

    /** Saves the current user's choice; only a locale the application offers. */
    public static function save(string $locale): string
    {
        $user = (int) get_current_user_id();
        if ($user <= 0) throw new \DomainException('Session expirée. Reconnectez-vous.', 403);
        if (!in_array($locale, self::settings()['locales'], true)) throw new \InvalidArgumentException('Langue indisponible.');
        update_user_meta($user, self::META, $locale);
        return $locale;
    }

    /** TriplanNextConfig.i18n for the current user. */
    public static function config(): array
    {
        $settings = self::settings();
        $locale = self::current();
        return ['locale' => $locale, 'locales' => $settings['locales'], 'intl' => $settings['intl'], 'currency' => $settings['currency'], 'money' => $settings['money'], 'holidays' => $settings['holidays']];
    }

    /** Server-side counterpart of CrmNextI18n.t(): same dictionaries, same {name} placeholders. */
    public static function t(string $text, array $values = [], string $context = '', ?string $locale = null): string
    {
        $locale ??= self::current();
        $translated = $locale === self::SOURCE ? null : (self::dictionary($locale)[$context === '' ? $text : $context . "\u{0004}" . $text] ?? null);
        $result = is_string($translated) && $translated !== '' ? $translated : $text;
        return $values ? preg_replace_callback('/\{(\w+)\}/', static fn($match) => array_key_exists($match[1], $values) ? (string) $values[$match[1]] : $match[0], $result) : $result;
    }

    /**
     * A stored label shown to the user: translated while it is still its built-in French default, as typed once
     * someone changed it (owner decision, 2026-12-07). French is unchanged.
     */
    public static function shown(string $stored, string $default, string $context = ''): string
    {
        return $default !== '' && $stored === $default ? self::t($default, [], $context) : $stored;
    }

    /** The label to store from a form: the built-in default's translation, sent back unchanged, stays the default. */
    public static function stored(string $submitted, string $default, string $context = ''): string
    {
        return $default !== '' && $submitted === self::t($default, [], $context) ? $default : $submitted;
    }

    /** @param array<array-key,string> $labels A built-in label list (never stored) in the user's language. */
    public static function labels(array $labels, string $context = ''): array
    {
        return array_map(static fn($label) => is_string($label) ? self::t($label, [], $context) : $label, $labels);
    }

    /** <script> tags of the locale's dictionaries, for the shell token right after i18n.js. None for French. */
    public static function scripts(string $locale): string
    {
        if ($locale === self::SOURCE || !self::exists($locale)) return '';
        return implode('', array_map(static fn($file) => '<script defer src="i18n/' . $locale . '/' . basename($file) . '"></script>', self::files($locale)));
    }

    /**
     * The generated shell's static texts in the locale: element texts and aria-label, title, placeholder and alt values
     * equal to a dictionary key (the user name token stands for {name}). Runs before the shell tokens are filled;
     * French is returned unchanged. Translations hold no markup characters (checked by build-crm-next.py --check).
     */
    public static function shell(string $html, string $locale): string
    {
        $entries = $locale === self::SOURCE ? [] : self::dictionary($locale);
        if (!$entries) return $html;
        $translate = static function (string $text) use ($entries): ?string {
            $found = $entries[str_replace(self::USER_NAME, '{name}', $text)] ?? null;
            return is_string($found) ? str_replace('{name}', self::USER_NAME, $found) : null;
        };
        $html = preg_replace_callback('/\b(aria-label|title|placeholder|alt)="([^"]+)"/', static fn($match) => ($found = $translate($match[2])) === null ? $match[0] : $match[1] . '="' . $found . '"', $html) ?? $html;
        return preg_replace_callback('/>([ \t\r\n]*)([^<>]*?[^<> \t\r\n])([ \t\r\n]*)</', static fn($match) => ($found = $translate($match[2])) === null ? $match[0] : '>' . $match[1] . $found . $match[3] . '<', $html) ?? $html;
    }

    /** @return array<string,string> French source text → translation, merged from every dictionary file of the locale. */
    public static function dictionary(string $locale): array
    {
        if (isset(self::$dictionaries[$locale])) return self::$dictionaries[$locale];
        $entries = [];
        foreach (self::exists($locale) ? self::files($locale) : [] as $file) {
            $entries += self::parse((string) file_get_contents($file), $locale);
        }
        return self::$dictionaries[$locale] = $entries;
    }

    /** @return array<string,string> The entries of one dictionary file; anything malformed is ignored. */
    public static function parse(string $source, string $locale): array
    {
        if (!preg_match('~\A\s*(?:/\*.*?\*/\s*)?CrmNextI18n\.add\(\'([a-z]{2})\',\s*(\{.*\})\);\s*\z~s', $source, $match) || $match[1] !== $locale) return [];
        $entries = json_decode($match[2], true);
        return is_array($entries) ? array_filter($entries, static fn($value, $key) => is_string($key) && is_string($value) && $value !== '', ARRAY_FILTER_USE_BOTH) : [];
    }

    public static function reset(): void
    {
        self::$dictionaries = [];
    }

    private static function exists(string $locale): bool
    {
        return $locale === self::SOURCE || (preg_match('/\A[a-z]{2}\z/', $locale) && is_dir(self::directory($locale)));
    }

    /** @return list<string> */
    private static function files(string $locale): array
    {
        $files = glob(self::directory($locale) . '*.js') ?: [];
        sort($files);
        return $files;
    }

    private static function directory(string $locale): string
    {
        return App::path('assets/crm-next/i18n/' . $locale . '/');
    }
}
