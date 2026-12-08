<?php
/**
 * Classes moved to the CRM Next core (#1048) call WordPress functions from their new namespace. Some test files
 * stub those functions in the classes' old namespace; these forwarders keep the moved classes on the same stubs
 * (the old namespace's stub when a loaded test file defines it, otherwise the global function), as before.
 */

namespace Triplan\Tests {
    function oldNamespaceStub(string $oldNamespace, string $function, array $arguments)
    {
        $stub = $oldNamespace . '\\' . $function;
        // A function name in a string is always global: no namespace fallback.
        return \function_exists($stub) ? $stub(...$arguments) : $function(...$arguments);
    }

    /**
     * Several moved classes can share a new namespace while their old namespaces differ: the old namespace of the
     * class that called the forwarder ('' when that class used the global function).
     */
    function callerNamespace(array $oldNamespaces): string
    {
        $class = \debug_backtrace(\DEBUG_BACKTRACE_IGNORE_ARGS, 4)[3]['class'] ?? '';
        return $oldNamespaces[\substr((string) \strrchr('\\' . $class, '\\'), 1)] ?? '';
    }

    function callerStub(array $oldNamespaces, string $function, array $arguments)
    {
        $namespace = callerNamespace($oldNamespaces);
        return $namespace === '' ? $function(...$arguments) : oldNamespaceStub($namespace, $function, $arguments);
    }
}

namespace CrmNext\Modules\RichEditor {
    use function Triplan\Tests\oldNamespaceStub;
    const OLD_NAMESPACE = 'TriplanCRM\\Services';
    function wp_kses(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'wp_kses', $arguments); }
    function get_post_meta(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_post_meta', $arguments); }
    function get_userdata(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_userdata', $arguments); }
    function get_post(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_post', $arguments); }
    function wp_get_attachment_metadata(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'wp_get_attachment_metadata', $arguments); }
    function mysql2date(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'mysql2date', $arguments); }
    function size_format(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'size_format', $arguments); }
}

namespace CrmNext\Modules\Media {
    use function Triplan\Tests\oldNamespaceStub;
    const OLD_NAMESPACE = 'TriplanCRM\\Support\\Admin';
    function wp_set_object_terms(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'wp_set_object_terms', $arguments); }
    function term_exists(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'term_exists', $arguments); }
    function wp_slash(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'wp_slash', $arguments); }
    function wp_update_post(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'wp_update_post', $arguments); }
    function get_post_meta(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_post_meta', $arguments); }
    function add_post_meta(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'add_post_meta', $arguments); }
    function get_post(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_post', $arguments); }
    function wp_get_object_terms(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'wp_get_object_terms', $arguments); }
    function wp_check_filetype_and_ext(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'wp_check_filetype_and_ext', $arguments); }
    function get_terms(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_terms', $arguments); }
    function get_term(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_term', $arguments); }
    function wp_update_term(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'wp_update_term', $arguments); }
    function get_term_meta(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_term_meta', $arguments); }
    function update_term_meta(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'update_term_meta', $arguments); }
    function delete_term_meta(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'delete_term_meta', $arguments); }
    function add_term_meta(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'add_term_meta', $arguments); }
    function get_userdata(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_userdata', $arguments); }
    function cache_users(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'cache_users', $arguments); }
}

namespace CrmNext\Modules\Comments {
    use function Triplan\Tests\oldNamespaceStub;
    const OLD_NAMESPACE = 'TriplanCRM\\Services';
    function get_post_meta(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_post_meta', $arguments); }
    function get_userdata(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_userdata', $arguments); }
    function get_post(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_post', $arguments); }
}

namespace CrmNext\Modules\Tasks {
    use function Triplan\Tests\oldNamespaceStub;
    const OLD_NAMESPACE = 'TriplanCRM\\Services\\Assignments';
    function get_userdata(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_userdata', $arguments); }
    function clean_post_cache(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'clean_post_cache', $arguments); }
}

namespace CrmNext\Modules\Users {
    // Frames: callerNamespace, callerStub, the forwarder below, then the method (or closure) that called it.
    use function Triplan\Tests\callerStub;
    const SERVICES = ['CrmUsers' => 'TriplanCRM\\Services', 'CrmUserIdentity' => 'TriplanCRM\\Services', 'CrmPassword' => 'TriplanCRM\\Services', 'CrmNextUsers' => 'TriplanCRM\\Support\\Admin'];
    // The invitation (now in CrmUsers) used the global functions; only CrmUserIdentity used these stubs.
    const IDENTITY = ['CrmUserIdentity' => 'TriplanCRM\\Services'];
    function get_userdata(...$arguments) { return callerStub(SERVICES, 'get_userdata', $arguments); }
    function get_avatar_url(...$arguments) { return callerStub(SERVICES, 'get_avatar_url', $arguments); }
    function retrieve_password(...$arguments) { return callerStub(SERVICES, 'retrieve_password', $arguments); }
    function wp_update_user(...$arguments) { return callerStub(SERVICES, 'wp_update_user', $arguments); }
    function clean_user_cache(...$arguments) { return callerStub(SERVICES, 'clean_user_cache', $arguments); }
    function wp_roles(...$arguments) { return callerStub(SERVICES, 'wp_roles', $arguments); }
    function email_exists(...$arguments) { return callerStub(IDENTITY, 'email_exists', $arguments); }
    function username_exists(...$arguments) { return callerStub(IDENTITY, 'username_exists', $arguments); }
    function wp_insert_user(...$arguments) { return callerStub(IDENTITY, 'wp_insert_user', $arguments); }
    function wp_check_password(...$arguments) { return callerStub(SERVICES, 'wp_check_password', $arguments); }
    function get_user_by(...$arguments) { return callerStub(SERVICES, 'get_user_by', $arguments); }
    function check_password_reset_key(...$arguments) { return callerStub(SERVICES, 'check_password_reset_key', $arguments); }
    function reset_password(...$arguments) { return callerStub(SERVICES, 'reset_password', $arguments); }
}

namespace CrmNext\Modules\PersonalPages {
    use function Triplan\Tests\callerStub;
    // CrmNextPersonal (formerly TriplanCRM\Support\Admin) calls none of these stubbed functions.
    const SERVICES = ['CrmProfile' => 'TriplanCRM\\Services', 'CrmAvatar' => 'TriplanCRM\\Services'];
    function get_userdata(...$arguments) { return callerStub(SERVICES, 'get_userdata', $arguments); }
    function get_user_by(...$arguments) { return callerStub(SERVICES, 'get_user_by', $arguments); }
}

namespace CrmNext\Modules\Contacts {
    use function Triplan\Tests\oldNamespaceStub;
    const OLD_NAMESPACE = 'TriplanCRM\\Support\\Contacts';
    function get_post_meta(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'get_post_meta', $arguments); }
    function add_post_meta(...$arguments) { return oldNamespaceStub(OLD_NAMESPACE, 'add_post_meta', $arguments); }
}
