<?php
namespace CrmNext\Core;

/**
 * The application's hooks into the PHP core, the counterpart of the front end's CrmNextHooks.
 * The application provides them once at plugin load (Triplan: TriplanCRM\CrmNextApp\Registrations),
 * before any core service runs. A core service reads a hook when it needs it and keeps a neutral
 * fallback when nothing is provided. Every hook is listed in docs/crm-next-core.md.
 */
final class Hooks
{
    private static array $values = [];
    private static array $lists = [];

    /** One value per name; a later call replaces it. */
    public static function provide(string $name, $value): void
    {
        self::$values[$name] = $value;
    }

    public static function get(string $name, $fallback = null)
    {
        return array_key_exists($name, self::$values) ? self::$values[$name] : $fallback;
    }

    /** A list keeps every value, in the order added. */
    public static function add(string $name, ...$values): void
    {
        foreach ($values as $value) self::$lists[$name][] = $value;
    }

    public static function all(string $name): array
    {
        return self::$lists[$name] ?? [];
    }
}
