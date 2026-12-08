<?php
namespace CrmNext\Core;

/** Site-level facts the application provides through Hooks (docs/crm-next-core.md#php-hooks). */
final class App
{
    /** Whether CRM Next runs on this site (hook next.available; yes when the application does not say). */
    public static function available(): bool
    {
        $available = Hooks::get('next.available');
        return $available ? (bool) $available() : true;
    }

    /** The application's name in server logs (hook app.name). */
    public static function name(): string
    {
        return (string) Hooks::get('app.name', 'CRM Next');
    }

    /**
     * The private file directory outside the web root (hook storage.private_directory: callable(): ?string),
     * or null when the site has none. Comment files and private images refuse to store without it.
     */
    public static function privateDirectory(): ?string
    {
        $directory = Hooks::get('storage.private_directory');
        return $directory ? $directory() : null;
    }

    /** Writes a server log line under the application's name: « [name] message ». */
    public static function log(string $message): void
    {
        error_log('[' . self::name() . '] ' . $message);
    }

    /** Hands a structured event to the application's logger (hook app.logger: callable(channel, data)); none: dropped. */
    public static function record(string $channel, array $data): void
    {
        $logger = Hooks::get('app.logger');
        if ($logger) $logger($channel, $data);
    }

    /** A file of the plugin that holds CRM Next (hook app.root: callable(): {path, url}, each with a trailing slash). */
    public static function path(string $relative = ''): string
    {
        return self::root()['path'] . ltrim($relative, '/');
    }

    /** The public address of a plugin file (hook app.root). */
    public static function url(string $relative = ''): string
    {
        return self::root()['url'] . ltrim($relative, '/');
    }

    /** @return array{path:string,url:string} */
    private static function root(): array
    {
        $root = Hooks::get('app.root');
        // Without the hook: the plugin folder that holds includes/CrmNext/.
        return $root ? $root() : ['path' => dirname(__DIR__, 3) . '/', 'url' => plugin_dir_url(dirname(__DIR__, 2))];
    }
}
