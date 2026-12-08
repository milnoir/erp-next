<?php
namespace CrmNext\Modules\Calendar;

use CrmNext\Core\{App, Hooks};
use CrmNext\Core\Access\{CrmAccess, CrmRoles};
use CrmNext\Core\I18n\CrmNextLocale;

/**
 * CRM Next calendar (#1116, ERP Next phase 6): the « Agenda » page (route agenda) and its request crm_next_calendar.
 * The page shows the items of its sources for a period: the module's own events (CalendarEvents), then the sources
 * other modules and the application register (hook calendar.sources, docs/crm-next-core.md). Access is the
 * permission of the CRM page « agenda » (CrmAccess::pagePermission).
 */
final class CrmNextCalendar
{
    public const PAGE = 'agenda';
    public const ACTION = 'crm_next_calendar';
    public const EVENTS = 'events';
    /** The longest period one read covers (a month grid shows 42 days). */
    private const MAX_DAYS = 62;
    private const COLOR = '#3960b0';

    public static function boot(): void
    {
        if (!App::available()) return;
        add_action('init', [CalendarEvents::class, 'register']);
        add_action('wp_ajax_' . self::ACTION, [self::class, 'request']);
        Hooks::add('renderer.pages', [self::class, 'pages']);
        Hooks::add('renderer.route', [self::class, 'route']);
    }

    public static function permission(): string
    {
        return CrmAccess::pagePermission(self::PAGE);
    }

    public static function allowed(?\WP_User $user = null): bool
    {
        return CrmAccess::allows(self::permission(), $user);
    }

    /** renderer.pages: the agenda for those who may open it, outside the menu too. */
    public static function pages(): array
    {
        return self::allowed() ? [self::PAGE] : [];
    }

    /** renderer.route: the page heading, in the user's language. */
    public static function route(array $route, string $permission): array
    {
        if (($route['page'] ?? '') === self::PAGE) $route['title'] = CrmNextLocale::t('Agenda');
        return $route;
    }

    private static function authorize(): int
    {
        if (!App::available() || !is_user_logged_in() || !self::allowed()) throw new \DomainException('Accès à l’agenda refusé.', 403);
        return (int) get_current_user_id();
    }

    /**
     * The sources after the module's events, from hook calendar.sources: each {key, label, color, icon, items, available?}.
     * items(start, end, filters) answers the items of [start, end) (« Y-m-d », end exclusive) with filters {scope: team|mine,
     * user}; each item is {id, title, start, end?, allDay, url?, color?, details?}; available() hides the source from a user.
     */
    public static function sources(): array
    {
        $sources = [self::EVENTS => ['key' => self::EVENTS, 'label' => 'Événements', 'color' => self::COLOR, 'icon' => 'calendar-day', 'items' => null]];
        foreach (Hooks::all('calendar.sources') as $source) {
            $key = (string) ($source['key'] ?? '');
            if (!preg_match('/^[a-z][a-z0-9_-]{0,30}$/', $key) || isset($sources[$key]) || !is_callable($source['items'] ?? null)) continue;
            if (isset($source['available']) && is_callable($source['available']) && !$source['available']()) continue;
            $sources[$key] = $source;
        }
        return $sources;
    }

    public static function config(): array
    {
        $user = self::authorize();
        $sources = [];
        foreach (self::sources() as $key => $source) {
            $sources[] = ['key' => $key, 'label' => CrmNextLocale::t((string) ($source['label'] ?? $key)), 'color' => self::color($source['color'] ?? '') ?: self::COLOR,
                'icon' => preg_match('/^[a-z0-9-]{1,40}$/', (string) ($source['icon'] ?? '')) ? (string) $source['icon'] : 'calendar'];
        }
        return ['sources' => $sources, 'members' => self::members(), 'userId' => $user, 'today' => current_time('Y-m-d')];
    }

    /** Staff who may open the agenda: the attendees an event may have. */
    public static function members(): array
    {
        $members = [];
        foreach (get_users(['role__in' => array_keys(CrmRoles::shown()), 'orderby' => 'display_name', 'order' => 'ASC']) as $user) {
            if (self::allowed($user)) $members[] = ['id' => (int) $user->ID, 'name' => self::name($user)];
        }
        return $members;
    }

    private static function name($user): string
    {
        if (!$user) return '';
        return trim(($user->first_name ?? '') . ' ' . ($user->last_name ?? '')) ?: (string) ($user->display_name ?? '');
    }

    private static function color($value): string
    {
        return is_string($value) && preg_match('/^#[0-9a-f]{6}$/i', $value) ? $value : '';
    }

    /** The items of a period, the start and end days included, from the requested sources (all when none). */
    public static function range(string $start, string $end, string $scope, array $keys = []): array
    {
        $user = self::authorize();
        $from = CalendarEvents::epoch($start, true); $to = CalendarEvents::epoch($end, true);
        if ($from === null || $to === null || $to < $from) throw new \InvalidArgumentException('Période invalide.');
        $after = (new \DateTimeImmutable($end, wp_timezone()))->modify('+1 day');
        if ($after->getTimestamp() - $from > self::MAX_DAYS * 86400) throw new \InvalidArgumentException('Période trop longue.');
        $filters = ['scope' => $scope === 'mine' ? 'mine' : 'team', 'user' => $user];
        $items = []; $failed = [];
        foreach (self::sources() as $key => $source) {
            if ($keys && !in_array($key, $keys, true)) continue;
            try {
                if ($key === self::EVENTS) {
                    foreach (CalendarEvents::range($from, $after->getTimestamp(), $filters['scope'] === 'mine' ? $user : 0) as $event) $items[] = self::eventItem($event, $user);
                    continue;
                }
                foreach ((array) $source['items']($start, $after->format('Y-m-d'), $filters) as $row) {
                    $item = is_array($row) ? self::item($key, $row) : null;
                    if ($item) $items[] = $item;
                }
            } catch (\Throwable $error) {
                $failed[] = $key;
                App::log('calendar source ' . $key . ': ' . $error->getMessage());
            }
        }
        usort($items, static fn(array $a, array $b): int => [$a['start'], $a['title']] <=> [$b['start'], $b['title']]);
        return ['items' => $items, 'failed' => $failed];
    }

    private static function eventItem(array $event, int $user): array
    {
        return ['id' => self::EVENTS . ':' . $event['id'], 'source' => self::EVENTS, 'event' => $event['id'], 'title' => $event['title'],
            'start' => $event['start'], 'end' => $event['end'], 'allDay' => $event['allDay'], 'url' => '', 'color' => '', 'details' => [],
            'editable' => CalendarEvents::canEdit($event, $user)];
    }

    /** A source's item as the page draws it; null when its dates are not wire dates. Links are CRM pages (« tasks?task_id=4 »). */
    private static function item(string $source, array $row): ?array
    {
        $allDay = !empty($row['allDay']);
        $start = (string) ($row['start'] ?? ''); $end = (string) ($row['end'] ?? '');
        $title = trim((string) ($row['title'] ?? ''));
        if ($title === '' || !is_scalar($row['id'] ?? null) || CalendarEvents::epoch($start, $allDay) === null) return null;
        if ($end !== '' && (CalendarEvents::epoch($end, $allDay) ?? 0) <= CalendarEvents::epoch($start, $allDay)) $end = '';
        $url = (string) ($row['url'] ?? '');
        $details = [];
        foreach (array_slice((array) ($row['details'] ?? []), 0, 8) as $detail) {
            if (is_array($detail) && count($detail) === 2 && is_scalar($detail[0]) && is_scalar($detail[1]) && (string) $detail[1] !== '') $details[] = [(string) $detail[0], (string) $detail[1]];
        }
        return ['id' => $source . ':' . $row['id'], 'source' => $source, 'event' => 0, 'title' => $title, 'start' => $start, 'end' => $end, 'allDay' => $allDay,
            'url' => preg_match('#^[a-z0-9][a-z0-9-]*(?:\?[^\s\#<>"]*)?$#i', $url) ? $url : '', 'color' => self::color($row['color'] ?? ''),
            'details' => $details, 'editable' => false];
    }

    /** One event with its people's names and whether the user may change it. */
    public static function event(int $id): array
    {
        $user = self::authorize();
        $event = CalendarEvents::read($id);
        if (!$event) throw new \DomainException('Événement introuvable ou supprimé.', 404);
        return self::present($event, $user);
    }

    private static function present(array $event, int $user): array
    {
        $person = static fn(int $id): array => ['id' => $id, 'name' => self::name(get_userdata($id)) ?: '#' . $id];
        return ['id' => $event['id'], 'title' => $event['title'], 'start' => $event['start'], 'end' => $event['end'], 'allDay' => $event['allDay'],
            'location' => $event['location'], 'notes' => $event['notes'], 'attendees' => array_map($person, $event['attendees']),
            'author' => $person($event['author']), 'canEdit' => CalendarEvents::canEdit($event, $user), 'version' => $event['version']];
    }

    public static function save(int $id, array $input, string $version, string $requestKey): array
    {
        $user = self::authorize();
        $fields = CalendarEvents::fields($input, array_column(self::members(), 'id'));
        $event = $id > 0 ? CalendarEvents::update($id, $fields, $version, $user) : CalendarEvents::create($fields, $user, $requestKey);
        return self::present($event, $user);
    }

    public static function delete(int $id, string $version): array
    {
        $user = self::authorize();
        CalendarEvents::trash($id, $version, $user);
        return ['deleted' => $id];
    }

    public static function request(): void
    {
        $post = ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST';
        $input = $post ? $_POST : $_GET;
        $operation = (string) ($input['operation'] ?? 'config');
        $write = in_array($operation, ['save', 'delete'], true);
        if (!App::available() || !check_ajax_referer('triplan_nonce', 'nonce', false)) { wp_send_json_error(['message' => 'Accès refusé ou session expirée.'], 403); return; }
        try {
            if ($write && !$post) throw new \DomainException('Écriture refusée.', 405);
            if ($operation === 'config') $result = self::config();
            elseif ($operation === 'range') $result = self::range((string) ($input['start'] ?? ''), (string) ($input['end'] ?? ''), (string) ($input['scope'] ?? 'team'),
                array_values(array_filter(explode(',', (string) ($input['sources'] ?? '')))));
            elseif ($operation === 'event') $result = self::event((int) ($input['id'] ?? 0));
            elseif ($operation === 'save') {
                $payload = json_decode(wp_unslash((string) ($input['payload'] ?? '')), true);
                if (!is_array($payload)) throw new \InvalidArgumentException('Requête invalide.');
                $result = self::save((int) ($input['id'] ?? 0), $payload, (string) ($input['version'] ?? ''), (string) ($input['request_key'] ?? ''));
            } elseif ($operation === 'delete') $result = self::delete((int) ($input['id'] ?? 0), (string) ($input['version'] ?? ''));
            else throw new \InvalidArgumentException('Action inconnue.');
            wp_send_json_success($result);
        } catch (\Throwable $error) {
            $status = in_array($error->getCode(), [403, 404, 405, 409], true) ? $error->getCode() : ($error instanceof \InvalidArgumentException ? 422 : 500);
            if ($status === 500) App::log('calendar ' . $operation . ': ' . $error->getMessage());
            wp_send_json_error(['message' => $status === 500 ? ($write ? 'Résultat de l’enregistrement inconnu. Relisez l’agenda avant de réessayer.' : 'L’agenda est indisponible. Réessayez.') : $error->getMessage(),
                'uncertain' => $write && $status === 500], $status);
        }
    }
}
