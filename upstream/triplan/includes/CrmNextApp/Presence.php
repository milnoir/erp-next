<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Access\{CrmAccess, CrmRoles};
use CrmNext\Core\Hooks;
use CrmNext\Core\Presence\RecordPresence;
use TriplanCRM\Support\Permissions;

/** Triplan's rules for the core record presence (CrmNext\Core\Presence), moved unchanged (#1048). */
final class Presence
{
    public static function register(): void
    {
        Hooks::add('presence.actions', [
            'save_lead' => ['lead_id', 'lead_ids'], 'save_activity_lead' => ['lead_id'],
            'delete_lead' => ['lead_id', 'lead_ids'], 'change_lead_status' => ['lead_id', 'lead_ids'],
            'change_lead_paied' => ['lead_id', 'lead_ids'], 'change_lead_edition' => ['lead_id'],
            'change_lead_edition_bulk' => ['lead_ids'],
            'save_contact' => ['contact_id'], 'delete_contact' => ['contact_id'],
            'merge_contact_duplicate' => ['contact_id', 'duplicate_id'],
            'unlink_contact_duplicate' => ['contact_id', 'duplicate_id'],
            'remove_contact_duplicate' => ['contact_id', 'duplicate_id'],
            'save_evaluation' => ['evaluation_id'], 'update_edition' => ['id'],
            'triplan_edition_table' => ['id', 'edition_ids'],
            'triplan_wa_group_organiser' => ['record_id'],
            'triplan_wa_group_sales' => ['record_id'],
            'triplan_wa_group_action' => ['record_id'],
            'delete_edition' => ['id', 'edition_id'], 'change_editions_bulk' => ['edition_ids'],
            'move_edition_staff_assignment' => ['from_edition_id', 'to_edition_id'],
            'change_edition_date' => ['id', 'edition_id'], 'change_available_places' => ['id', 'edition_id'],
            'save_edition_rooming' => ['edition_id'], 'save_prestataire' => ['id'], 'delete_prestataire' => ['id'],
            'record_lead_payment_transaction' => ['lead_id'], 'delete_lead_payment_transaction' => ['lead_id'],
            'transfer_lead_payment' => ['lead_id', 'target_lead_id'],
            'change_lead_link' => ['lead_id', 'target_lead_id'],
            'review_bank_transfer_payment' => ['lead_id'],
            'upload_lead_bank_transfer_proof' => ['lead_id'],
            'set_manual_seat_block' => ['lead_id'],
            'triplan_save_destination_editor' => ['destination_id'], 'update_destination_color' => ['id'],
            'triplan_save_activity_organisation' => ['activity_id'],
            'triplan_save_travel_promotion' => ['promotion_id'], 'triplan_archive_travel_promotion' => ['promotion_id'],
            'triplan_object_history' => [],
        ]);
        Hooks::add('presence.revision_reads', ['get_single_lead' => 'lead_id', 'get_single_contact' => 'contact_id']);
        // The driver-sharing job clears its marker seconds after a transport save; counting it
        // marked the open record as changed (#1000).
        Hooks::add('presence.ignored_meta', '_triplan_driver_sharing_pending');
        Hooks::add('presence.can_edit', [self::class, 'canEdit']);
        Hooks::add('presence.related', [self::class, 'contactLeads']);
        Hooks::add('presence.target_resolvers', [self::class, 'historyTargets']);
        Hooks::add('presence.target_sources', [self::class, 'bulkEditionTargets']);
        Hooks::add('presence.target_expanders', [self::class, 'groupTargets'], [self::class, 'leadContactTargets'], [self::class, 'leadLinkTargets']);
        Hooks::add('presence.roles', 'commercial', 'organisateur', 'accompagnateur');
        // The other CRM roles come from options that are not autoloaded: read for a presence request only (#1705).
        add_action('wp_ajax_triplan_record_presence', [self::class, 'admitCrmRoles'], -100);
        Hooks::add('presence.reads', ['evaluation' => [self::class, 'readEvaluation'], 'edition' => [self::class, 'readEdition']]);
        Hooks::add('presence.poll', [self::class, 'bookingPayments']);
    }

    /** Every CRM role may ask for presence, those created in the CRM included; canEdit() still decides for each record. */
    public static function admitCrmRoles(): void
    {
        Hooks::add('presence.roles', ...array_keys(CrmRoles::manageable()));
    }

    /** Triplan's record roles; null leaves other types to the edit_post capability. */
    public static function canEdit(string $type, int $id): ?bool
    {
        if (in_array($type, ['lead', 'contact'], true)) return Permissions::currentUserHasAnyRole(['administrator', 'commercial']) || self::menuOpens($id);
        if (in_array($type, ['edition', 'destination', 'prestataire'], true)) return Permissions::currentUserHasAnyRole(['administrator', 'commercial', 'organisateur']) || self::menuOpens($id);
        if ($type === 'evaluation') return current_user_can('manage_options');
        if ($type === 'code_promo') return \TriplanCRM\Promotions\TravelPromotionAccess::canManage();
        return null;
    }

    /**
     * Whether a role's menu opens this record, for presence requests only. Permissions reads the access a menu gives
     * from the request's action, and a poll has no module of its own: the lease « acquire » gave was never renewed
     * (#1705). Other requests keep the permission of their own action.
     */
    private static function menuOpens(int $id): bool
    {
        if (($_REQUEST['action'] ?? '') !== 'triplan_record_presence') return false;
        foreach (Access::recordPermissions($id) as $permission) if (CrmAccess::explicitlyAllows($permission)) return true;
        return false;
    }

    /** A contact change also changes the leads that show it. */
    public static function contactLeads(array $ids): array
    {
        global $wpdb;
        $leads = [];
        foreach ($ids as $id) {
            if (get_post_type($id) !== 'contact') continue;
            foreach ($wpdb->get_col($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key = 'lead_contact' AND meta_value = %s", (string) $id)) as $leadId) $leads[] = (int) $leadId;
        }
        return $leads;
    }

    /** A history restore writes the version's record; other history operations write none. */
    public static function historyTargets(string $action, array $input): ?array
    {
        if ($action !== 'triplan_object_history') return null;
        if (($input['operation'] ?? '') !== 'restore') return [];
        $version = \TriplanCRM\History\HistoryStore::get(absint($input['version_id'] ?? 0));
        return [(int) $version['object_id']];
    }

    public static function bulkEditionTargets(string $action, array $input): array
    {
        $ids = [];
        if ($action === 'change_lead_edition_bulk') {
            $leads = json_decode(wp_unslash((string) ($input['leads'] ?? '[]')), true);
            foreach (is_array($leads) ? $leads : [] as $lead) if (is_array($lead) && !empty($lead['lead_id'])) $ids[] = (int) $lead['lead_id'];
        }
        return $ids;
    }

    public static function groupTargets(string $action, array $input, array $ids): array
    {
        if (in_array($action, ['change_lead_status', 'delete_lead'], true) && ($input['action_scope'] ?? 'single') === 'group') {
            $ids = \TriplanCRM\Services\Leads\LeadGroupActions::expandIds($ids, $action === 'delete_lead');
        }
        return $ids;
    }

    public static function leadContactTargets(string $action, array $input, array $ids): array
    {
        if (in_array($action, ['save_lead', 'save_activity_lead'], true)) {
            $contactId = (int) get_post_meta((int) ($input['lead_id'] ?? 0), 'lead_contact', true);
            if ($contactId > 0) $ids[] = $contactId;
        }
        return $ids;
    }

    /** Linking or unlinking two leads also writes the other travellers of their bookings (#1697). */
    public static function leadLinkTargets(string $action, array $input, array $ids): array
    {
        return $action === 'change_lead_link' ? array_merge($ids, \TriplanCRM\Services\Leads\LeadLinks::targets($input)) : $ids;
    }

    public static function readEvaluation(int $id, int $revision): void
    {
        wp_send_json_success(['evaluation' => \Models\Evaluation::map_evaluation_row(get_post($id)), 'revision' => $revision]);
    }

    public static function readEdition(int $id, int $revision): void
    {
        $date = (new \Models\Edition($id))->get_schema_field('edition_depart_date');
        foreach (\Models\Edition::get_by_date_range($date, $date) as $edition) {
            if ((int) $edition['id'] === $id) { wp_send_json_success(['edition' => $edition, 'revision' => $revision]); return; }
        }
        wp_send_json_error(['message' => 'Édition introuvable.'], 404);
    }

    /** The booking payment projection a poll may ask for (booking_ids), validated before the poll's own ids. */
    public static function bookingPayments(int $user): ?callable
    {
        $bookingIds = json_decode(wp_unslash((string) ($_POST['booking_ids'] ?? '[]')), true);
        if (!is_array($bookingIds) || count($bookingIds) > 100) throw new \InvalidArgumentException('Trop de dossiers dans la requête.');
        if (!$bookingIds) return null;
        return static function (array $payload) use ($bookingIds, $user): array {
            $payload['booking_payment'] = (object) \TriplanCRM\Website\Booking\DestinationPaymentRecovery::heartbeat($bookingIds, $user);
            return $payload;
        };
    }

    /** Classic CRM pages: presence configuration, styles and scripts. */
    public static function assets(bool $styles = true): void
    {
        echo '<div hidden id="triplan-presence-config" data-url="' . esc_url(admin_url('admin-ajax.php')) . '" data-nonce="' . esc_attr(wp_create_nonce('triplan_record_presence')) . '" data-user-id="' . get_current_user_id() . '" data-actions="' . esc_attr(wp_json_encode(RecordPresence::actions())) . '"></div>';
        if ($styles) echo '<link rel="stylesheet" href="' . esc_url(TRIPLAN_CRM_URL . 'assets/css/admin/record-presence.css?v=' . triplan_asset_version('assets/css/admin/record-presence.css')) . '">';
        echo '<script src="' . esc_url(TRIPLAN_CRM_URL . 'assets/js/admin/record-presence-drafts.js?v=' . triplan_asset_version('assets/js/admin/record-presence-drafts.js')) . '"></script>';
        echo '<script src="' . esc_url(TRIPLAN_CRM_URL . 'assets/js/admin/record-presence.js?v=' . triplan_asset_version('assets/js/admin/record-presence.js')) . '"></script>';
    }
}
