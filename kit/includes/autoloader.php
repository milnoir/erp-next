<?php
/**
 * Class loading without Composer at run time (PSR-4).
 *
 * - CrmNext\                → includes/CrmNext/  CRM Next core and modules, copied from Triplan CRM
 *                                                by scripts/crm-next.mjs (never edit them here).
 * - {{PHP_NAMESPACE}}\      → includes/          The project's own code.
 */

if (!defined('ABSPATH')) {
    exit;
}

spl_autoload_register(static function (string $class): void {
    $roots = [
        'CrmNext\\' => __DIR__ . '/CrmNext/',
        '{{PHP_NAMESPACE}}\\' => __DIR__ . '/',
    ];
    foreach ($roots as $prefix => $directory) {
        if (strncmp($class, $prefix, strlen($prefix)) !== 0) continue;
        $file = $directory . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
        if (is_file($file)) require_once $file;
        return;
    }
});
