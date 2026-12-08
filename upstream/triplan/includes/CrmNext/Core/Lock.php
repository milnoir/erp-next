<?php
namespace CrmNext\Core;

/** Named database locks shared by every PHP process of the site (MySQL GET_LOCK). */
final class Lock
{
    /**
     * Runs the callback under the lock of a key, or answers 409 after five seconds. The lock names
     * (« tp_create_ » + hash) are shared with the application's creation service, so both see each other's work.
     */
    public static function run(string $key, callable $callback)
    {
        global $wpdb;
        $name = 'tp_create_' . substr(hash('sha256', $wpdb->prefix . ':' . $key), 0, 40);
        if ((int) $wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, %d)', $name, 5)) !== 1) throw new \DomainException('Une création est en cours. Réessayez dans un instant.', 409);
        try { return $callback(); }
        finally { $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $name)); }
    }
}
