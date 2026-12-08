<?php
namespace CrmNext\Modules\Calendar;

/**
 * The calendar module's own events (#1116): a private post type whose state is one JSON meta, with the start and end
 * as epochs for range reads. Dates on the wire are wall times of the site's time zone: « Y-m-d » for an all-day event
 * (end exclusive), « Y-m-d\TH:i » otherwise. Each write checks the version read before it, under a named lock; a
 * creation is idempotent by its request key. No lease or history in this version.
 */
final class CalendarEvents
{
    public const TYPE = 'crm_next_event';
    public const DATA = '_crm_next_event';
    public const START = '_crm_next_event_start';
    public const END = '_crm_next_event_end';
    public const REQUEST = '_crm_next_event_request';
    /** Events read for one range at most. */
    public const LIMIT = 500;
    private const DAY = 'Y-m-d';
    private const MOMENT = 'Y-m-d\TH:i';

    public static function register(): void
    {
        register_post_type(self::TYPE, ['label' => 'Événements', 'public' => false, 'publicly_queryable' => false, 'show_ui' => false,
            'show_in_rest' => false, 'exclude_from_search' => true, 'rewrite' => false, 'query_var' => false, 'supports' => [],
            'capabilities' => ['create_posts' => 'do_not_allow', 'edit_posts' => 'do_not_allow', 'read_private_posts' => 'do_not_allow'], 'map_meta_cap' => true]);
    }

    /** The epoch of a wire date or wall time in the site's time zone, or null when it is not one. */
    public static function epoch(string $value, bool $allDay): ?int
    {
        $date = \DateTimeImmutable::createFromFormat('!' . ($allDay ? self::DAY : self::MOMENT), $value, wp_timezone());
        return $date && $date->format($allDay ? self::DAY : self::MOMENT) === $value ? $date->getTimestamp() : null;
    }

    /** Stored events of the range [from, to), ordered by start; with $user, only the ones that user created or attends. */
    public static function range(int $from, int $to, int $user = 0): array
    {
        $ids = get_posts(['post_type' => self::TYPE, 'post_status' => 'publish', 'numberposts' => self::LIMIT, 'fields' => 'ids',
            'no_found_rows' => true, 'orderby' => 'meta_value_num', 'meta_key' => self::START, 'order' => 'ASC',
            'meta_query' => [['key' => self::START, 'value' => $to, 'compare' => '<', 'type' => 'NUMERIC'],
                ['key' => self::END, 'value' => $from, 'compare' => '>', 'type' => 'NUMERIC']]]);
        $events = [];
        foreach ($ids as $id) {
            $event = self::read((int) $id);
            if ($event && (!$user || $event['author'] === $user || in_array($user, $event['attendees'], true))) $events[] = $event;
        }
        return $events;
    }

    /** A live event, or null. */
    public static function read(int $id): ?array
    {
        if ($id <= 0 || get_post_type($id) !== self::TYPE || get_post_status($id) !== 'publish') return null;
        $raw = get_post_meta($id, self::DATA, true);
        $data = is_string($raw) ? json_decode($raw, true) : null;
        if (!is_array($data) || !isset($data['title'], $data['start'], $data['end'])) return null;
        $event = ['id' => $id, 'title' => (string) $data['title'], 'start' => (string) $data['start'], 'end' => (string) $data['end'],
            'allDay' => !empty($data['allDay']), 'location' => (string) ($data['location'] ?? ''), 'notes' => (string) ($data['notes'] ?? ''),
            'attendees' => array_values(array_map('intval', (array) ($data['attendees'] ?? []))), 'author' => (int) ($data['author'] ?? 0)];
        $event['version'] = self::version($event);
        return $event;
    }

    public static function version(array $event): string
    {
        unset($event['version']);
        return hash('sha256', (string) wp_json_encode($event));
    }

    /**
     * The checked fields of a form: title, all day, start and end (end exclusive for an all-day event), location,
     * attendees among the allowed users, notes.
     */
    public static function fields(array $input, array $allowedAttendees): array
    {
        $title = trim(sanitize_text_field((string) ($input['title'] ?? '')));
        if ($title === '' || mb_strlen($title) > 200) throw new \InvalidArgumentException('Titre obligatoire (200 caractères au plus).');
        $allDay = !empty($input['allDay']);
        $start = (string) ($input['start'] ?? ''); $end = (string) ($input['end'] ?? '');
        $from = self::epoch($start, $allDay); $to = self::epoch($end, $allDay);
        if ($from === null || $to === null) throw new \InvalidArgumentException('Dates invalides.');
        if ($to <= $from) throw new \InvalidArgumentException('La fin doit suivre le début.');
        if ($to - $from > 366 * 86400) throw new \InvalidArgumentException('Un événement dure une année au plus.');
        $location = trim(sanitize_text_field((string) ($input['location'] ?? '')));
        if (mb_strlen($location) > 200) throw new \InvalidArgumentException('Lieu trop long (200 caractères au plus).');
        $notes = trim(sanitize_textarea_field((string) ($input['notes'] ?? '')));
        if (mb_strlen($notes) > 5000) throw new \InvalidArgumentException('Notes trop longues (5 000 caractères au plus).');
        $attendees = [];
        foreach ((array) ($input['attendees'] ?? []) as $value) {
            $id = filter_var($value, FILTER_VALIDATE_INT);
            if ($id === false || !in_array($id, $allowedAttendees, true)) throw new \InvalidArgumentException('Participant inconnu.');
            $attendees[$id] = $id;
        }
        if (count($attendees) > 50) throw new \InvalidArgumentException('50 participants au plus.');
        return ['title' => $title, 'start' => $start, 'end' => $end, 'allDay' => $allDay, 'location' => $location, 'notes' => $notes,
            'attendees' => array_values($attendees)];
    }

    /** The author and administrators change an event. */
    public static function canEdit(array $event, int $user): bool
    {
        return $user > 0 && ($event['author'] === $user || user_can($user, 'manage_options'));
    }

    /** Creates an event once per request key and user; a repeated request answers the event it created. */
    public static function create(array $fields, int $user, string $requestKey): array
    {
        if (!preg_match('/^[A-Za-z0-9_-]{8,80}$/', $requestKey)) throw new \InvalidArgumentException('Clé de requête invalide.');
        return self::locked('create:' . $user . ':' . $requestKey, static function () use ($fields, $user, $requestKey): array {
            $known = get_posts(['post_type' => self::TYPE, 'post_status' => 'any', 'numberposts' => 1, 'fields' => 'ids', 'no_found_rows' => true,
                'author' => $user, 'meta_key' => self::REQUEST, 'meta_value' => $requestKey]);
            if ($known) {
                $event = self::read((int) $known[0]);
                if (!$event) throw new \DomainException('Cet événement a été supprimé.', 409);
                return $event;
            }
            $id = wp_insert_post(['post_type' => self::TYPE, 'post_status' => 'publish', 'post_title' => $fields['title'], 'post_author' => $user], true);
            if (is_wp_error($id) || !$id) throw new \RuntimeException('Événement non créé.');
            update_post_meta((int) $id, self::REQUEST, $requestKey);
            return self::store((int) $id, $fields + ['author' => $user]);
        });
    }

    /** Saves a form over the version the user read. */
    public static function update(int $id, array $fields, string $version, int $user): array
    {
        return self::locked('event:' . $id, static function () use ($id, $fields, $version, $user): array {
            $event = self::current($id, $version, $user);
            wp_update_post(['ID' => $id, 'post_title' => $fields['title']]);
            return self::store($id, $fields + ['author' => $event['author']]);
        });
    }

    /** Moves an event to the trash, over the version the user read. */
    public static function trash(int $id, string $version, int $user): void
    {
        self::locked('event:' . $id, static function () use ($id, $version, $user): void {
            self::current($id, $version, $user);
            wp_trash_post($id);
            if (get_post_status($id) !== 'trash') throw new \RuntimeException('Suppression non confirmée.');
        });
    }

    private static function current(int $id, string $version, int $user): array
    {
        $event = self::read($id);
        if (!$event) throw new \DomainException('Événement introuvable ou supprimé.', 404);
        if (!self::canEdit($event, $user)) throw new \DomainException('Seul l’auteur ou un administrateur modifie cet événement.', 403);
        if (!hash_equals($event['version'], $version)) throw new \DomainException('Cet événement a changé entre-temps. Relisez-le avant de réessayer.', 409);
        return $event;
    }

    private static function store(int $id, array $data): array
    {
        $allDay = !empty($data['allDay']);
        $encoded = (string) wp_json_encode(['title' => $data['title'], 'start' => $data['start'], 'end' => $data['end'], 'allDay' => $allDay,
            'location' => $data['location'], 'notes' => $data['notes'], 'attendees' => $data['attendees'], 'author' => (int) $data['author']], JSON_UNESCAPED_UNICODE);
        update_post_meta($id, self::DATA, $encoded);
        update_post_meta($id, self::START, self::epoch($data['start'], $allDay));
        update_post_meta($id, self::END, self::epoch($data['end'], $allDay));
        $event = get_post_meta($id, self::DATA, true) === $encoded ? self::read($id) : null;
        if (!$event) throw new \RuntimeException('Enregistrement non confirmé.');
        return $event;
    }

    private static function locked(string $key, callable $callback)
    {
        global $wpdb;
        $name = 'crm_next_event_' . substr(hash('sha256', $wpdb->prefix . ':' . $key), 0, 40);
        if ((int) $wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, %d)', $name, 5)) !== 1) throw new \DomainException('Cet événement est en cours de modification. Réessayez dans un instant.', 409);
        try { return $callback(); }
        finally { $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $name)); }
    }
}
