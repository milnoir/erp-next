<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\History\ObjectSnapshot;
use CrmNext\Core\Hooks;
use CrmNext\Core\Schema\AcfSchemaRegistry;
use TriplanCRM\History\LeadRevisionContext;
use TriplanCRM\History\PaymentHistory;
use TriplanCRM\Schema\AcfDataModel;

/** Triplan's rules for the core object history (CrmNext\Core\History), moved unchanged (#1048). */
final class History
{
    public static function register(): void
    {
        Hooks::provide('records.types', [self::class, 'types']);
        // Lead snapshots carry their contact blacklist and edition; payment ledger fields are versioned apart.
        Hooks::add('history.snapshot_context', [LeadRevisionContext::class, 'capture']);
        Hooks::add('history.record_filters', [PaymentHistory::class, 'recordOnly']);
        Hooks::add('history.linked_changes', [LeadRevisionContext::class, 'linkedBlacklistChanges']);
        Hooks::add('history.retired_types', [PaymentHistory::TYPE => [
            'restore' => 'Les paiements se corrigent depuis leur module, indépendamment des versions du lead.',
            'detail' => 'Le versionnement des paiements a été retiré.',
        ]]);
        Hooks::provide('history.untitled', [self::class, 'untitled']);
        Hooks::add('history.restored', [self::class, 'restored']);
        Hooks::provide('history.restore_policy', [self::class, 'restoreReason']);
        Hooks::add('history.visible_attribute', [self::class, 'visibleAttribute']);
        Hooks::add('history.attributes', [self::class, 'paymentStatus'], [self::class, 'evaluationAnswers'], [self::class, 'leadLinks']);
        Hooks::add('history.labels', [
            'evaluation_ignored' => 'Ignorée dans les KPIs', 'lead_payment_status' => 'Statut de paiement',
            'contact_blacklist' => 'Blacklist', 'contact_blacklist_reason' => 'Raison blacklist',
            'prestation_type' => 'Type de prestation', 'price' => 'Coût / prix indicatif',
            'prestataire_phone' => 'Téléphone', 'prestataire_email' => 'E-mail', 'prestataire_city' => 'Lieu',
            'prestataire_contact_principal' => 'Contact principal', 'prestataire_facture' => 'Facture disponible',
            'prestataire_applicability' => 'Applicabilité', 'prestataire_pricing'=>'Pricing', 'prestataire_company'=>'Coordonnées entreprise',
            'prestataire_notes' => 'Notes existantes', 'prestataire_contacts' => 'Contacts et rôles',
        ]);
        Hooks::add('history.sections', ['payment' => 'Transactions']);
        Hooks::add('history.display', [self::class, 'display']);
        Hooks::add('history.relation_fields', 'lead_items', 'lead_destination', 'lead_contact');
        Hooks::add('history.historical', [LeadRevisionContext::class, 'historical']);
        Hooks::add('history.view_fields', [self::class, 'editionFields']);
        Hooks::add('history.diff_projection', [self::class, 'evaluationAnswersDiff']);
    }

    /** Triplan's post types and the business registers with history. */
    public static function types(): array
    {
        $types = [];
        foreach (AcfDataModel::postTypes() as $type => $definition) {
            $types[$type] = $definition['labels']['singular_name'] ?? $type;
        }
        return $types + [
            'invoice' => 'Facture', 'company' => 'Entreprise', 'product' => 'Produit',
            'product_variation' => 'Variation produit', 'tp_stock_movement' => 'Mouvement de stock',
            'tp_field_event' => 'Événement terrain', 'tp_notification' => 'Notification terrain',
        ];
    }

    public static function untitled(int $id): string
    {
        return 'Paiements du lead #' . $id;
    }

    /** A restore replays no save hooks: the lead analytics row is refreshed explicitly. */
    public static function restored(string $type, int $id): void
    {
        if ($type === 'lead') \TriplanCRM\Analytics\LeadAnalyticsStore::queueSync($id);
    }

    /** Triplan’s restore rules, unchanged: business registers, identities, protected fields. */
    public static function restoreReason(string $type, string $path, $value = null): string
    {
        if (in_array($type, ['tp_stock_movement', 'tp_field_event', 'tp_notification', 'invoice'], true)) {
            return 'Registre métier : utilisez une correction dans le module d’origine.';
        }
        if (strpos(ObjectSnapshot::json($value), 'Valeur confidentielle masquée') !== false) {
            return 'Valeur confidentielle exclue de la restauration.';
        }
        if ($path === 'post:post_title' && in_array($type, ['lead', 'contact'], true)) return 'Identité liée : utilisez l’éditeur de la fiche.';
        if (in_array($path, ['post:post_title', 'post:post_content', 'post:post_excerpt'], true)) return '';
        if (strpos($path, 'meta:') !== 0) return 'Statut, relation ou identité : utilisez l’éditeur métier.';
        $key = substr($path, 5);
        if (in_array($key, ['prestataire_pricing','prestataire_company'], true)) return 'Utilisez la section Pricing & Convention du prestataire.';
        if ($key === 'prestataire_applicability') return 'Applicabilité : utilisez la fiche prestataire ou produit.';
        if (!ObjectSnapshot::includeMeta($key)) return 'Champ confidentiel.';
        if ($key === '_thumbnail_id' && in_array($type, ['destination', 'activite', 'product'], true)) return '';
        if ($key[0] === '_') return 'Référence technique gérée avec son champ.';
        $simple = [
            'lead' => ['inside_notes', 'lead_inside_notes', 'lead_notes', 'lead_note', 'lead_subject', 'lead_organisation', 'lead_city', 'lead_adress', 'lead_zip_code', 'lead_todo'],
            'contact' => ['contact_city', 'contact_address', 'contact_adress', 'contact_notes', 'contact_inside_notes', 'inside_notes', 'contact_birthday', 'contact_gender', 'contact_cin', 'contact_zip_code', 'contact_company', 'contact_position'],
            'edition' => ['edition_notes'],
            'product' => ['tp_product_short_description', 'tp_product_description'],
            'product_variation' => ['tp_product_short_description', 'tp_product_description'],
        ];
        if (isset($simple[$type])) {
            return in_array($key, $simple[$type], true) ? '' : 'Champ métier protégé : utilisez l’éditeur de la fiche.';
        }
        // Explicit schema types only: unknown internal fields never become writable by default.
        $field = AcfSchemaRegistry::topLevelFieldsForTarget('post_type:' . $type)[$key] ?? null;
        if (!$field || !in_array($field['type'] ?? '', ['text', 'textarea', 'wysiwyg', 'url', 'email'], true)) {
            return 'Champ structuré ou métier : utilisez l’éditeur de la fiche.';
        }
        if (preg_match('/(?:price|prix|cost|amount|montant|paid|paied|payment|paiment|status|statut|stock|capacity|capacite|places|count|score|reward|points|consent|optin|email_sent|code|owner|contact|lead|edition|date|time|heure)/i', $key)) {
            return 'Champ métier protégé : utilisez l’éditeur de la fiche.';
        }
        return '';
    }

    /** Triplan's history fields; null leaves the path to the core rules. */
    public static function visibleAttribute(string $type, string $path, ?array $field = null): ?bool
    {
        [$kind, $key] = explode(':', $path, 2);
        if ($kind === 'related') return $type === 'lead' && in_array($key, ['contact_blacklist','contact_blacklist_reason'], true);
        if ($kind === 'post') return in_array($type, ['lead', 'contact'], true) ? false : null;
        if ($kind !== 'meta') return null;
        if ($type === 'prestataire') return in_array($key, ['price','prestataire_phone','prestataire_email','prestataire_city',
            'prestataire_contact_principal','prestataire_facture','prestataire_notes','prestataire_contacts',
            'prestataire_convention','prestataire_convention_files','prestataire_applicability','prestataire_pricing','prestataire_company'], true);
        if ($type === 'evaluation' && ($key === 'evaluation_ignored' || str_starts_with($key, 'evaluation_custom_'))) return true;
        if ($type === 'edition' && preg_match('/^edition_(?:transport|hebergement|guide)_list(?:_|$)/', $key)) return false;
        $editable = [
            'lead' => ['contact','items','destination','first_name','last_name','cin','birthday','gender','phone','country_code','email','first_time','first_hike','notes','inside_notes','explicit_source','promo_code','custom_options','called','cancelation_reason','city','adress','zip_code','date','start_date','end_date','option','option_video','products','subject','organisation','team_size','message','need','budget','people','days','month','todo','parent_lead','related_leads'],
            'contact' => ['first_name','last_name','email','gender','country_code','phone','cin','birthday','notes','inside_notes','adress','address','zip_code','city','blacklist','blacklist_reason','company','position','type','marketing_consent','email_verified','email_not_owner','target','target_product'],
        ];
        if ($type === 'lead' && in_array($key, ['lead_payment_status','lead_paied'], true)) return true;
        if (isset($editable[$type])) return in_array($key, array_map(static fn($name) => $type . '_' . $name, $editable[$type]), true);
        if ($key === '_triplan_booking_form_fields') return true;
        return null;
    }

    /** One payment status per lead version, from lead_payment_status or the older lead_paied. */
    public static function paymentStatus(array $snapshot, array $schema): array
    {
        if ($snapshot['type'] === 'lead' && (isset($snapshot['lead_context_version']) || isset($snapshot['fields']['meta:lead_payment_status']) || isset($snapshot['fields']['meta:lead_paied']))) {
            $raw = trim((string) (LeadRevisionContext::value($snapshot, 'lead_payment_status') ?? ''));
            $raw = strtolower($raw !== '' ? $raw : (string) LeadRevisionContext::value($snapshot, 'lead_paied'));
            $raw = strtr($raw, ['é'=>'e','è'=>'e']);
            $status = in_array($raw, ['paid','payed','paied','true','1','yes','oui','on'], true) ? 'paid'
                : (in_array($raw, ['refunded','refund','rembourse','remboursee','reimbursed'], true) ? 'refunded' : 'unpaid');
            $snapshot['fields']['meta:lead_payment_status'] = [$status];
            unset($snapshot['fields']['meta:lead_paied']);
        }
        return [$snapshot, $schema];
    }

    /** The two sides of a booking's link, in French: their ACF labels are in English (#1697). */
    public static function leadLinks(array $snapshot, array $schema): array
    {
        if ($snapshot['type'] === 'lead') {
            foreach (['lead_parent_lead' => 'Référent de la réservation', 'lead_related_leads' => 'Voyageurs liés'] as $key => $label) {
                if (isset($schema[$key])) $schema[$key]['label'] = $label;
            }
        }
        return [$snapshot, $schema];
    }

    /**
     * Project custom submitted answers into individual human-readable history fields.
     * These virtual paths are display-only; restoration remains a domain correction.
     */
    public static function evaluationAnswers(array $snapshot, array $schema): array
    {
        if ($snapshot['type'] === 'evaluation') {
            $form = maybe_unserialize($snapshot['fields']['meta:_triplan_evaluation_form'][0] ?? '');
            $answers = maybe_unserialize($snapshot['fields']['meta:_triplan_evaluation_answers'][0] ?? '');
            foreach ((is_array($form) ? ($form['questions'] ?? []) : []) as $question) {
                if (empty($question['enabled']) || !str_starts_with($question['name'], 'custom_')) continue;
                $key = 'evaluation_' . $question['name'];
                $skipped = \TriplanCRM\Support\EvaluationForms::isNotApplicable($question, (array) $answers);
                $snapshot['fields']['meta:' . $key] = [$skipped ? 'Non applicable' : (string) ($answers[$question['name']] ?? '')];
                $schema[$key] = ['label' => $question['label']];
            }
        }
        return [$snapshot, $schema];
    }

    /** Diff-only listings do not carry the unchanged form definition. */
    public static function evaluationAnswersDiff(string $type, array $fields): array
    {
        if ($type !== 'evaluation') return $fields;
        $answers = maybe_unserialize($fields['meta:_triplan_evaluation_answers'][0] ?? '');
        foreach ((is_array($answers) ? $answers : []) as $name => $value) {
            if (str_starts_with($name, 'custom_') && (is_scalar($value) || $value === null)) {
                $fields['meta:evaluation_' . $name] = [$value === null ? 'Non applicable' : (string) $value];
            }
        }
        return $fields;
    }

    /** Display lines of Triplan's paths; null leaves the path to the core. */
    public static function display(string $path, $value, string $type): ?array
    {
        $lines = [];
        if ($type === 'lead' && in_array($path, ['meta:lead_parent_lead', 'meta:lead_related_leads'], true)) {
            foreach ((array) maybe_unserialize($value[0] ?? '') as $id) if ((int) $id > 0) $lines[] = '#' . (int) $id . ' · ' . get_the_title((int) $id);
            return $lines ?: ['Aucun'];
        }
        if ($type === 'prestataire' && $path === 'meta:prestataire_applicability') {
            try {
                $rules = \TriplanCRM\Services\PrestataireApplicability::normalize($value[0] ?? '');
                $lines[] = $rules['mode'] === 'all' ? 'Applicable partout' : 'Sélection de produits';
                $targets = $rules[$rules['mode'] === 'all' ? 'exclusions' : 'targets'];
                foreach ($targets as $target) {
                    $id = (int) (explode(':', $target)[1] ?? 0);
                    $label = $target === 'teambuilding' ? 'Teambuilding' : $target . ' · ' . get_the_title($id);
                    $lines[] = ($rules['mode'] === 'all' ? 'Exception : ' : '') . $label;
                }
            } catch (\InvalidArgumentException $error) { $lines[] = 'Configuration invalide'; }
            return $lines;
        }
        if ($type === 'prestataire' && $path === 'meta:prestataire_contacts') {
            $links = json_decode((string) ($value[0] ?? ''), true);
            foreach (is_array($links) ? $links : [] as $link) $lines[] = '#' . (int) ($link['contact_id'] ?? 0) . ' · ' . get_the_title((int) ($link['contact_id'] ?? 0)) . ' — ' . ($link['title'] ?? '');
            return $lines;
        }
        if ($type === 'prestataire' && $path === 'meta:prestataire_convention_files') {
            $ids = maybe_unserialize($value[0] ?? []);
            foreach ((array) $ids as $id) $lines[] = '#' . (int) $id . ' · ' . get_the_title((int) $id);
            return $lines;
        }
        if ($path === 'meta:evaluation_ignored') {
            return [($value[0] ?? '') === '1' ? 'Oui' : 'Non'];
        }
        if ($path === 'meta:lead_payment_status') {
            return [['paid'=>'Payé','unpaid'=>'En attente','refunded'=>'Remboursé'][$value[0]] ?? 'Non enregistré dans cette version'];
        }
        if (str_starts_with($path, 'related:')) {
            return [$value === null ? 'Non enregistré dans cette version' : ($path === 'related:contact_blacklist' ? ($value ? 'Oui' : 'Non') : (string) $value)];
        }
        if (str_starts_with($path, 'payment:')) {
            $labels = ['id'=>'N°', 'lead_id'=>'Lead', 'provider'=>'Origine', 'transaction_ref'=>'Référence', 'amount'=>'Montant', 'currency'=>'Devise', 'receiver'=>'Destinataire', 'target_account'=>'Cible', 'direction'=>'Sens', 'payment_method'=>'Méthode', 'executer'=>'Exécutant', 'note'=>'Note', 'status'=>'Statut', 'created_at'=>'Date'];
            foreach ($value as $key => $item) $lines[] = ($labels[$key] ?? $key) . ' : ' . (is_scalar($item) ? (string) $item : ObjectSnapshot::json($item));
            return $lines;
        }
        return null;
    }

    /** A lead version shows its trip and departure date, read from the edition recorded with it. */
    public static function editionFields(string $type, ?array $target, ?array $before, ?array $current): array
    {
        $fields = [];
        if ($type === 'lead' && ($target['references']['edition'] ?? null)) {
            foreach (['short_title'=>'Voyage', 'date'=>'Date de départ'] as $key => $label) {
                $value = $target['references']['edition'][$key] ?? '';
                $old = $before['references']['edition'][$key] ?? '';
                $now = $current['references']['edition'][$key] ?? '';
                $display = static function ($value) use ($key) {
                    if ($key === 'date' && preg_match('/^(\d{4})-?(\d{2})-?(\d{2})$/', (string) $value, $matches)) return "$matches[3]/$matches[2]/$matches[1]";
                    return $value ?: 'Non renseigné';
                };
                $fields[] = ['key'=>'related:edition_' . $key, 'label'=>$label, 'section'=>'Réservation',
                    'value'=>$display($value), 'input_value'=>$value, 'previous_value'=>$display($old),
                    'previous_input_value'=>$old, 'previous_empty'=>$old === '', 'current_value'=>$display($now), 'current_input_value'=>$now,
                    'changed'=>$value !== $old, 'different'=>$value !== $now, 'paths'=>['meta:lead_items','meta:lead_date','meta:lead_destination']];
            }
        }
        return $fields;
    }

    /** Classic CRM pages (admin footer and CRM footer): history configuration, styles and scripts, once. */
    public static function assets(bool $styles = true): void
    {
        static $rendered = false;
        if ($rendered || !current_user_can('manage_options')) return;
        $rendered = true;
        if (is_admin()) {
            echo '<link rel="stylesheet" href="' . esc_url(TRIPLAN_CRM_URL . 'assets/css/admin/confirmations.css?v=' . triplan_asset_version('assets/css/admin/confirmations.css')) . '">';
            echo '<script src="' . esc_url(TRIPLAN_CRM_URL . 'assets/js/admin/confirmations.js?v=' . triplan_asset_version('assets/js/admin/confirmations.js')) . '"></script>';
        }
        global $post;
        $wpId = is_admin() && isset($post->ID) && ObjectSnapshot::tracked($post->post_type) ? (int) $post->ID : 0;
        echo '<div hidden id="triplan-record-history-config" data-url="' . esc_url(admin_url('admin-ajax.php')) . '" data-nonce="' . esc_attr(wp_create_nonce('triplan_object_history')) . '" data-wp-id="' . $wpId . '" data-wp-type="' . esc_attr($wpId ? $post->post_type : '') . '"></div>';
        if ($styles) echo '<link rel="stylesheet" href="' . esc_url(TRIPLAN_CRM_URL . 'assets/css/admin/record-history.css?v=' . triplan_asset_version('assets/css/admin/record-history.css')) . '">';
        echo '<script src="' . esc_url(TRIPLAN_CRM_URL . 'assets/js/admin/record-revision-native.js?v=' . triplan_asset_version('assets/js/admin/record-revision-native.js')) . '"></script>';
        echo '<script src="' . esc_url(TRIPLAN_CRM_URL . 'assets/js/admin/record-history.js?v=' . triplan_asset_version('assets/js/admin/record-history.js')) . '"></script>';
    }
}
