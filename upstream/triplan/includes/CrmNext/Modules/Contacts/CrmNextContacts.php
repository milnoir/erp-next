<?php
namespace CrmNext\Modules\Contacts;

use CrmNext\Core\{App, Hooks};
use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\I18n\CrmNextLocale;
use CrmNext\Core\Presence\RecordPresence;

/**
 * CRM Next contacts (#1117, ERP Next phase 6): the « Contacts » page (route contacts) and its request crm_next_contacts,
 * for an application without contacts of its own. A contact is a post of ContactChannels::postType() (registered here
 * when it is the default crm_next_contact): identity, notes and status as meta, every field written at creation, and
 * its phones and e-mail addresses in the channels (ContactChannels). A save, trash or restore is a write under the
 * record's lease: the core presence guards the request (the application lists the post type in records.types). Access
 * is the permission of the CRM page « contacts » (CrmAccess::pagePermission). docs/crm-next-core.md lists the duties.
 */
final class CrmNextContacts
{
    public const PAGE = 'contacts';
    public const ACTION = 'crm_next_contacts';
    public const TYPE = 'crm_next_contact';
    /** Identity, notes and status: request field => meta key. */
    public const FIELDS = ['first_name' => 'contact_first_name', 'last_name' => 'contact_last_name', 'gender' => 'contact_gender',
        'birthday' => 'contact_birthday', 'city' => 'contact_city', 'address' => 'contact_address', 'notes' => 'contact_notes', 'status' => 'contact_status'];
    /** The full name, and the text the list's search reads (name, e-mail address, phone, city). */
    public const NAME = '_crm_next_contact_name';
    public const SEARCH = '_crm_next_contact_search';
    private const REQUEST = '_crm_next_contact_request';
    private const LIMITS = ['first_name' => 80, 'last_name' => 80, 'city' => 80, 'address' => 200, 'notes' => 5000];
    /** Column filters of the list on a text meta: column => meta key. */
    private const TEXT_FILTERS = ['full_name' => self::NAME, 'email' => 'contact_email', 'phone' => 'contact_formatted_phone', 'city' => 'contact_city'];
    private const PAGE_SIZE = 100;
    /** The statuses when the application gives none (hook contacts.statuses). */
    private const STATUSES = [['new', 'Nouveau', '#586a78'], ['active', 'Actif', '#17613d'], ['inactive', 'Inactif', '#80500d']];
    private const COLOR = '#586a78';

    public static function boot(): void
    {
        if (!App::available()) return;
        add_action('init', [self::class, 'register']);
        add_action('wp_ajax_' . self::ACTION, [self::class, 'request']);
        Hooks::add('renderer.pages', [self::class, 'pages']);
        Hooks::add('renderer.route', [self::class, 'route']);
        Hooks::add('renderer.config', [self::class, 'shellConfig']);
        Hooks::add('tabs.names', ['contact' => [self::class, 'tabNames']]);
        // A save, trash or restore names the contact in `id`; a read announces its revision. Read by RecordPresence::boot().
        Hooks::add('presence.actions', [self::ACTION => ['id']]);
        Hooks::add('presence.revision_reads', [self::ACTION => 'id']);
        Hooks::add('presence.can_edit', [self::class, 'canEdit']);
    }

    public static function register(): void
    {
        if (ContactChannels::postType() !== self::TYPE) return;
        register_post_type(self::TYPE, ['label' => 'Contacts', 'public' => false, 'publicly_queryable' => false, 'show_ui' => false,
            'show_in_rest' => false, 'exclude_from_search' => true, 'rewrite' => false, 'query_var' => false, 'supports' => [],
            'capabilities' => ['create_posts' => 'do_not_allow', 'edit_posts' => 'do_not_allow', 'read_private_posts' => 'do_not_allow'], 'map_meta_cap' => true]);
    }

    public static function permission(): string
    {
        return CrmAccess::pagePermission(self::PAGE);
    }

    public static function allowed(?\WP_User $user = null): bool
    {
        return CrmAccess::allows(self::permission(), $user);
    }

    /** presence.can_edit: whoever may open the contacts changes them; other types are the application's. */
    public static function canEdit(string $type, int $id): ?bool
    {
        return $type === ContactChannels::postType() ? self::allowed() : null;
    }

    /** renderer.pages: the contacts for those who may open them. */
    public static function pages(): array
    {
        return self::allowed() ? [self::PAGE] : [];
    }

    /** renderer.route: the page heading, in the user's language. */
    public static function route(array $route, string $permission): array
    {
        if (($route['page'] ?? '') === self::PAGE) $route['title'] = CrmNextLocale::t('Contacts');
        return $route;
    }

    /** renderer.config: the phone country codes of the channel card and the creation form (hook contacts.phone_countries), unless the application gives its own. */
    public static function shellConfig(array $config): array
    {
        if (!empty($config['phoneCountries'])) return [];
        $countries = Hooks::get('contacts.phone_countries');
        $rows = [];
        foreach ($countries ? (array) $countries() : [] as $row) {
            $code = (string) ($row['code'] ?? '');
            if (!preg_match('/^\+[1-9]\d{0,3}$/D', $code)) continue;
            $country = (string) ($row['country'] ?? '');
            $rows[] = ['code' => $code, 'country' => $country, 'label' => (string) ($row['label'] ?? ($country !== '' ? $country . ' (' . $code . ')' : $code))];
        }
        return ['phoneCountries' => $rows];
    }

    /** tabs.names: the contacts of saved tab groups (#1677). */
    public static function tabNames(array $ids): array
    {
        self::authorize();
        $names = [];
        foreach ($ids as $id) if (get_post_type((int) $id) === ContactChannels::postType()) $names[$id] = self::meta((int) $id, self::NAME);
        return $names;
    }

    private static function authorize(): int
    {
        if (!App::available() || !is_user_logged_in() || !self::allowed()) throw new \DomainException('Accès aux contacts refusé.', 403);
        return (int) get_current_user_id();
    }

    /** The statuses in order (hook contacts.statuses: callable(): [[value, French label, #rrggbb]]), labels in the user's language. */
    public static function statuses(): array
    {
        $source = Hooks::get('contacts.statuses');
        $statuses = [];
        foreach ($source ? (array) $source() : self::STATUSES as $row) {
            [$value, $label, $color] = array_pad(array_values((array) $row), 3, '');
            if (!is_string($value) || !preg_match('/^[a-z0-9_-]{1,40}$/D', $value) || !is_string($label) || trim($label) === '' || isset($statuses[$value])) continue;
            $statuses[$value] = ['value' => $value, 'label' => CrmNextLocale::t($label), 'color' => is_string($color) && preg_match('/^#[0-9a-f]{6}$/iD', $color) ? $color : self::COLOR];
        }
        return array_values($statuses);
    }

    public static function config(): array
    {
        self::authorize();
        return ['statuses' => self::statuses(), 'canCreate' => true];
    }

    /** One page of the list: live or trashed contacts, searched, filtered by status and column, ordered. */
    public static function listing(array $input): array
    {
        self::authorize();
        $base = ['post_type' => ContactChannels::postType(), 'post_status' => empty($input['trash']) ? 'publish' : 'trash', 'fields' => 'ids'];
        $total = (new \WP_Query($base + ['posts_per_page' => 1]))->found_posts;
        [$meta, $ids] = self::filters($input);
        $query = new \WP_Query($base + ['posts_per_page' => max(1, min(self::PAGE_SIZE, (int) ($input['length'] ?? 20))), 'offset' => max(0, (int) ($input['start'] ?? 0)),
            'meta_query' => $meta] + ($ids === null ? [] : ['post__in' => $ids ?: [0]]) + self::order($input));
        $found = array_map('intval', (array) $query->posts);
        if ($found && function_exists('update_meta_cache')) update_meta_cache('post', $found);
        return ['rows' => array_map([self::class, 'row'], $found), 'total' => (int) $total, 'filtered' => (int) $query->found_posts];
    }

    /** The list's meta clauses and its ids (null: any): search, status, and the column filters of the table (JSON). */
    private static function filters(array $input): array
    {
        $meta = ['relation' => 'AND'];
        $ids = null;
        $search = trim(sanitize_text_field(wp_unslash((string) ($input['search'] ?? ''))));
        if ($search !== '') $meta[] = ['key' => self::SEARCH, 'value' => mb_substr($search, 0, 100), 'compare' => 'LIKE'];
        $status = (string) ($input['status'] ?? '');
        if ($status !== '') $meta[] = ['key' => self::FIELDS['status'], 'value' => $status];
        $filters = json_decode(wp_unslash((string) ($input['filters'] ?? '')), true);
        foreach (is_array($filters) ? $filters : [] as $column => $value) {
            $values = self::values($value);
            if (!$values) continue;
            if ($column === 'status') $meta[] = ['key' => self::FIELDS['status'], 'value' => $values, 'compare' => 'IN'];
            elseif ($column === 'id') $ids = array_values(array_filter(array_map('intval', $values), static fn(int $id): bool => $id > 0));
            elseif (isset(self::TEXT_FILTERS[$column])) $meta[] = ['relation' => 'OR', ...array_map(static fn(string $text): array => ['key' => self::TEXT_FILTERS[$column], 'value' => $text, 'compare' => 'LIKE'], $values)];
        }
        return [$meta, $ids];
    }

    /** A column filter's values: a text (one per comma or line), {values: []}, {value} or a list; ten at most. */
    private static function values($value): array
    {
        if (is_array($value) && array_key_exists('values', $value)) $value = $value['values'];
        elseif (is_array($value) && array_key_exists('value', $value)) $value = $value['value'];
        $list = is_array($value) ? $value : preg_split('/[\n,]+/', is_scalar($value) ? (string) $value : '');
        $texts = [];
        foreach ($list as $item) if (is_scalar($item) && ($text = trim(sanitize_text_field((string) $item))) !== '') $texts[$text] = mb_substr($text, 0, 100);
        return array_slice(array_values($texts), 0, 10);
    }

    private static function order(array $input): array
    {
        $dir = strtolower((string) ($input['dir'] ?? '')) === 'asc' ? 'ASC' : 'DESC';
        $column = (string) ($input['order'] ?? '');
        if ($column === 'id') return ['orderby' => 'ID', 'order' => $dir];
        if ($column === 'full_name') return ['orderby' => ['title' => $dir, 'ID' => 'DESC']];
        if ($column === 'status' || $column === 'city') return ['meta_key' => self::FIELDS[$column], 'orderby' => ['meta_value' => $dir, 'ID' => 'DESC']];
        return ['orderby' => ['date' => $dir, 'ID' => $dir]];
    }

    private static function meta(int $id, string $key): string
    {
        $value = get_post_meta($id, $key, true);
        return is_scalar($value) ? (string) $value : '';
    }

    private static function label(string $status): string
    {
        foreach (self::statuses() as $row) if ($row['value'] === $status) return $row['label'];
        return $status;
    }

    /** A contact as a list row. */
    public static function row(int $id): array
    {
        $status = self::meta($id, self::FIELDS['status']);
        return ['id' => $id, 'full_name' => self::meta($id, self::NAME), 'first_name' => self::meta($id, self::FIELDS['first_name']), 'last_name' => self::meta($id, self::FIELDS['last_name']),
            'status' => $status, 'status_label' => self::label($status), 'phone' => self::meta($id, 'contact_formatted_phone'), 'email' => self::meta($id, 'contact_email'),
            'city' => self::meta($id, self::FIELDS['city']), 'created' => (string) get_post_time('Y-m-d', false, $id)];
    }

    public static function counts(): array
    {
        self::authorize();
        $count = static fn(array $args): int => (int) (new \WP_Query($args + ['post_type' => ContactChannels::postType(), 'post_status' => 'publish', 'fields' => 'ids', 'posts_per_page' => 1]))->found_posts;
        $counts = ['all' => $count([]), 'trash' => $count(['post_status' => 'trash'])];
        foreach (self::statuses() as $status) $counts[$status['value']] = $count(['meta_query' => [['key' => self::FIELDS['status'], 'value' => $status['value']]]]);
        return ['counts' => $counts];
    }

    /** A live or trashed contact of the module's post type; 404 otherwise. */
    private static function contact(int $id): int
    {
        if ($id <= 0 || get_post_type($id) !== ContactChannels::postType() || !in_array(get_post_status($id), ['publish', 'trash'], true)) throw new \DomainException('Contact introuvable.', 404);
        return $id;
    }

    public static function read(int $id): array
    {
        self::authorize();
        return ['contact' => self::present(self::contact($id))];
    }

    /** The record: identity, notes, status, the channels with their version, and the selected phone and address. */
    private static function present(int $id): array
    {
        $contact = ['id' => $id];
        foreach (self::FIELDS as $field => $key) $contact[$field] = self::meta($id, $key);
        $channels = ContactChannels::read($id);
        $selected = ContactChannels::selected($channels);
        return $contact + ['status_label' => self::label($contact['status']), 'trashed' => get_post_status($id) === 'trash', 'created' => (string) get_post_time('Y-m-d', false, $id),
            'email' => $selected['email'], 'phone' => $selected['phone'], 'country_code' => $selected['country_code']] + $channels;
    }

    /** The checked fields a patch holds: first name required, lengths, gender M or F, a real birth date, a known status. */
    public static function fields(array $patch): array
    {
        $values = [];
        foreach (self::FIELDS as $field => $key) {
            if (!array_key_exists($field, $patch)) continue;
            if (!is_string($patch[$field])) throw new \InvalidArgumentException('Champ invalide.');
            $value = trim($field === 'notes' ? sanitize_textarea_field($patch[$field]) : sanitize_text_field($patch[$field]));
            $limit = self::LIMITS[$field] ?? 0;
            if ($limit && mb_strlen($value) > $limit) throw new \InvalidArgumentException('Texte trop long : ' . $limit . ' caractères au plus.');
            if ($field === 'first_name' && $value === '') throw new \InvalidArgumentException('Le prénom est obligatoire.');
            if ($field === 'gender' && !in_array($value, ['', 'M', 'F'], true)) throw new \InvalidArgumentException('Genre invalide.');
            if ($field === 'birthday' && $value !== '') {
                $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $value);
                if (!$date || $date->format('Y-m-d') !== $value || $value > current_time('Y-m-d') || $value < '1900-01-01') throw new \InvalidArgumentException('Date de naissance invalide.');
            }
            if ($field === 'status' && !in_array($value, array_column(self::statuses(), 'value'), true)) throw new \InvalidArgumentException('Statut inconnu.');
            $values[$field] = $value;
        }
        return $values;
    }

    /** A write: a live contact the user may change (RecordPresence::canEdit, true only for a type in records.types). */
    private static function writable(int $id, bool $live = true): void
    {
        self::contact($id);
        if (!RecordPresence::canEdit($id)) throw new \DomainException('Accès au contact refusé.', 403);
        if ($live && get_post_status($id) === 'trash') throw new \DomainException('Ce contact est dans la corbeille. Restaurez-le pour le modifier.', 409);
    }

    private static function put(int $id, string $key, string $value): void
    {
        update_post_meta($id, $key, wp_slash($value));
        if (self::meta($id, $key) !== $value) throw new \RuntimeException('Enregistrement non confirmé.');
    }

    /** The full name, the post title and the search text follow the saved fields and channels. */
    private static function index(int $id): void
    {
        $name = trim(self::meta($id, self::FIELDS['first_name']) . ' ' . self::meta($id, self::FIELDS['last_name']));
        self::put($id, self::NAME, $name);
        self::put($id, self::SEARCH, implode(' ', array_filter([$name, self::meta($id, 'contact_email'), self::meta($id, 'contact_formatted_phone'), self::meta($id, self::FIELDS['city'])])));
        if (get_post_field('post_title', $id, 'raw') !== $name) wp_update_post(wp_slash(['ID' => $id, 'post_title' => $name]));
    }

    /**
     * Saves the fields a patch holds (request field => value) and, with contact_phones and contact_emails, the channels
     * read at channels_version. The request's _crm_presence names the lease; a failure restores what was written.
     */
    public static function save(int $id, array $patch, array $request): array
    {
        self::authorize();
        self::writable($id);
        $values = self::fields($patch);
        $channels = null;
        if (array_key_exists('contact_phones', $patch) || array_key_exists('contact_emails', $patch)) {
            $json = static fn($rows): string => wp_slash((string) wp_json_encode($rows, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
            $channels = ContactChannels::begin($id, ['contact_phones' => $json($patch['contact_phones'] ?? null), 'contact_emails' => $json($patch['contact_emails'] ?? null),
                'channels_version' => (string) ($patch['channels_version'] ?? ''), '_crm_presence' => (string) ($request['_crm_presence'] ?? '')]);
        }
        $before = [];
        foreach (array_keys($values) as $field) $before[$field] = self::meta($id, self::FIELDS[$field]);
        try {
            foreach ($values as $field => $value) self::put($id, self::FIELDS[$field], $value);
            if ($channels) ContactChannels::commit($channels);
            self::index($id);
        } catch (\Throwable $error) {
            foreach ($before as $field => $value) update_post_meta($id, self::FIELDS[$field], wp_slash($value));
            if ($channels) ContactChannels::rollback($channels);
            self::index($id);
            throw $error;
        }
        return ['contact' => self::present($id)];
    }

    /** Creates a contact once per request key and user: names, and an e-mail address and a phone when given. */
    public static function create(array $payload, string $requestKey): array
    {
        $user = self::authorize();
        if (!preg_match('/^[A-Za-z0-9_-]{8,80}$/D', $requestKey)) throw new \InvalidArgumentException('Clé de requête invalide.');
        $text = static fn(string $key): string => is_scalar($payload[$key] ?? null) ? trim((string) $payload[$key]) : '';
        $values = self::fields(['first_name' => $text('first_name'), 'last_name' => $text('last_name')]);
        $channels = ContactChannels::first($text('country_code'), $text('phone'), $text('email'));
        $status = self::statuses()[0]['value'] ?? '';
        return self::locked('create:' . $user . ':' . $requestKey, static function () use ($values, $channels, $status, $user, $requestKey): array {
            $known = get_posts(['post_type' => ContactChannels::postType(), 'post_status' => ['publish', 'trash'], 'numberposts' => 1, 'fields' => 'ids', 'no_found_rows' => true,
                'author' => $user, 'meta_key' => self::REQUEST, 'meta_value' => $requestKey]);
            if ($known) return ['id' => (int) $known[0], 'contact' => self::present((int) $known[0])];
            $name = trim($values['first_name'] . ' ' . $values['last_name']);
            $id = wp_insert_post(wp_slash(['post_type' => ContactChannels::postType(), 'post_status' => 'publish', 'post_title' => $name, 'post_author' => $user]), true);
            if (is_wp_error($id) || !$id) throw new \RuntimeException('Contact non créé.');
            $id = (int) $id;
            update_post_meta($id, self::REQUEST, $requestKey);
            foreach (self::FIELDS as $field => $key) self::put($id, $key, $field === 'status' ? $status : ($values[$field] ?? ''));
            ContactChannels::commit(['id' => $id, 'channels' => $channels, 'previous_email' => '']);
            self::index($id);
            return ['id' => $id, 'contact' => self::present($id)];
        });
    }

    public static function trash(int $id): array
    {
        self::authorize();
        self::writable($id, false);
        if (get_post_status($id) !== 'trash') wp_trash_post($id);
        if (get_post_status($id) !== 'trash') throw new \RuntimeException('Mise à la corbeille non confirmée.');
        return ['contact' => self::present($id)];
    }

    /** Restores a trashed contact as a live one (WordPress restores a draft by default). */
    public static function restore(int $id): array
    {
        self::authorize();
        self::writable($id, false);
        if (get_post_status($id) === 'trash') wp_untrash_post($id);
        if (get_post_status($id) !== 'publish') wp_update_post(['ID' => $id, 'post_status' => 'publish']);
        if (get_post_status($id) !== 'publish') throw new \RuntimeException('Restauration non confirmée.');
        return ['contact' => self::present($id)];
    }

    private static function locked(string $key, callable $callback)
    {
        global $wpdb;
        $name = 'crm_next_contact_' . substr(hash('sha256', $wpdb->prefix . ':' . $key), 0, 40);
        if ((int) $wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, %d)', $name, 5)) !== 1) throw new \DomainException('Ce contact est en cours de création. Réessayez dans un instant.', 409);
        try { return $callback(); }
        finally { $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $name)); }
    }

    public static function request(): void
    {
        $post = ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST';
        $input = $post ? $_POST : $_GET;
        $operation = (string) ($input['operation'] ?? 'config');
        $write = in_array($operation, ['save', 'create', 'trash', 'restore'], true);
        if (!App::available() || !check_ajax_referer('triplan_nonce', 'nonce', false)) { wp_send_json_error(['message' => 'Accès refusé ou session expirée.'], 403); return; }
        try {
            if ($write && !$post) throw new \DomainException('Écriture refusée.', 405);
            $id = (int) ($input['id'] ?? 0);
            $json = static function (string $name) use ($input): array {
                $value = json_decode(wp_unslash((string) ($input[$name] ?? '')), true);
                if (!is_array($value)) throw new \InvalidArgumentException('Requête invalide.');
                return $value;
            };
            $result = match ($operation) {
                'config' => self::config(),
                'list' => self::listing($input),
                'counts' => self::counts(),
                'read' => self::read($id),
                'save' => self::save($id, $json('patch'), $input),
                'create' => self::create($json('payload'), (string) ($input['request_key'] ?? '')),
                'trash' => self::trash($id),
                'restore' => self::restore($id),
                default => throw new \InvalidArgumentException('Action inconnue.'),
            };
            wp_send_json_success($result);
        } catch (\Throwable $error) {
            $status = in_array($error->getCode(), [403, 404, 405, 409], true) ? $error->getCode() : ($error instanceof \InvalidArgumentException ? 422 : 500);
            if ($status === 500) App::log('contacts ' . $operation . ': ' . $error->getMessage());
            wp_send_json_error(['message' => $status === 500 ? ($write ? 'Résultat de l’enregistrement inconnu. Relisez le contact avant de réessayer.' : 'Les contacts sont indisponibles. Réessayez.') : $error->getMessage(),
                'uncertain' => $write && $status === 500], $status);
        }
    }
}
