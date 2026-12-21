<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Hooks;

/** Triplan's ACF field groups for the core schema registry (CrmNext\Core\Schema\AcfSchemaRegistry), moved unchanged (#1048). */
final class Schema
{
    public static function register(): void
    {
        Hooks::provide('schema.groups', [self::class, 'groups']);
    }

    public static function exportPath(): string
    {
        return dirname(__DIR__, 2) . '/docs/data-model/acf-export-2026-03-25.json';
    }

    /** The ACF export plus the groups registered in code; an absent export means no groups. */
    public static function groups(): array
    {
        $path = self::exportPath();
        if (!file_exists($path)) {
            return [];
        }

        $decoded = json_decode((string) file_get_contents($path), true);
        $groups = is_array($decoded) ? $decoded : [];
        $groups[] = [
            'key' => 'group_triplan_destination_good_to_know', 'title' => 'Bon à savoir', 'active' => true,
            'location' => [[['param' => 'post_type', 'operator' => '==', 'value' => 'destination']]],
            'fields' => [[
                'key' => 'field_triplan_destination_good_to_know', 'name' => 'good_to_know',
                'label' => 'Bon à savoir', 'type' => 'repeater', 'layout' => 'table', 'button_label' => 'Ajouter une information',
                'sub_fields' => [[
                    'key' => 'field_triplan_destination_good_to_know_item', 'name' => 'item',
                    'label' => 'Information', 'type' => 'text',
                ]],
            ]],
        ];
        foreach (['edition','lead'] as $kind) $groups[] = [
            'key'=>'group_triplan_'.$kind.'_commercial','title'=>'Affectation commerciale','active'=>true,
            'location'=>[[['param'=>'post_type','operator'=>'==','value'=>$kind]]],
            'fields'=>[\TriplanCRM\Messaging\EditionGroups\SalesAssignment::field($kind) + ['disabled'=>1,
                'instructions'=>'Géré dans le CRM. Lead vide : hérite de l’édition. Édition vide : seul commercial actif.']],
        ];
        $groups[] = [
            'key'=>'group_triplan_edition_organizer', 'title'=>'Organisateur de l’édition', 'active'=>true,
            'location'=>[[['param'=>'post_type','operator'=>'==','value'=>'edition']]],
            'fields'=>[\TriplanCRM\Schema\Entities\EditionSchema::field('edition_organizer') + ['disabled'=>1,'instructions'=>'Modifier l’organisateur depuis la fiche édition du CRM. Vide : créateur de l’édition.']],
        ];
        $groups[] = [
            'key'=>'group_triplan_destination_whatsapp', 'title'=>'Groupe WhatsApp', 'active'=>true,
            'location'=>[[['param'=>'post_type','operator'=>'==','value'=>'destination']]],
            'fields'=>[
                ['key'=>'field_triplan_destination_whatsapp_title', 'name'=>'destination_whatsapp_title', 'label'=>'Titre WhatsApp', 'type'=>'text', 'maxlength'=>70,
                    'instructions'=>'Sans préfixe ni date : TRIPLAN et la date de départ sont ajoutés automatiquement. Vide : titre court de la destination.'],
                ['key'=>'field_triplan_destination_whatsapp_picture', 'name'=>'destination_whatsapp_picture', 'label'=>'Photo du groupe WhatsApp', 'type'=>'image', 'return_format'=>'id', 'library'=>'all'],
            ],
        ];
        $groups[] = [
            'key'=>'group_triplan_contact_types', 'title'=>'Types de contact', 'active'=>true,
            'location'=>[[['param'=>'post_type','operator'=>'==','value'=>'contact']]],
            'fields'=>[['key'=>'field_triplan_contact_types','name'=>'contact_types','label'=>'Types de contact',
                'type'=>'checkbox','choices'=>\TriplanCRM\Support\Contacts\ContactTypes::CHOICES,'return_format'=>'value']],
        ];
        $groups[] = [
            'key'=>'group_triplan_contact_channels','title'=>'Coordonnées du contact','active'=>true,
            'location'=>[[['param'=>'post_type','operator'=>'==','value'=>'contact']]],
            'fields'=>\TriplanCRM\Support\Contacts\ContactChannels::schema(),
        ];
        $groups[] = [
            'key' => 'group_triplan_business_attributes',
            'title' => 'Business Attributes',
            'active' => true,
            'location' => [[
                ['param' => 'post_type', 'operator' => '==', 'value' => 'lead'],
                ['param' => 'post_taxonomy', 'operator' => '==', 'value' => 'item_type:team_building'],
            ]],
            'fields' => [[
                'key' => 'field_triplan_lead_activity_type',
                'name' => 'lead_activity_type',
                'label' => 'Format Business',
                'type' => 'select',
                'choices' => array_combine(\TriplanCRM\Support\Business\ActivityType::defaults(), \TriplanCRM\Support\Business\ActivityType::defaults()),
                'allow_null' => 1,
                'return_format' => 'value',
            ], [
                'key' => 'field_triplan_lead_duration',
                'name' => 'lead_duration',
                'label' => 'Durée',
                'type' => 'text',
                'maxlength' => 100,
                'placeholder' => 'Ex. : demi-journée, 2 jours',
            ]],
        ];

        // #1442: the destination a YouVIP or Business request repeats; set from the request in the CRM, never shown to the customer.
        $groups[] = [
            'key' => 'group_triplan_private_trip_experience', 'title' => 'Même expérience que', 'active' => true,
            'location' => array_map(static fn($type) => [
                ['param' => 'post_type', 'operator' => '==', 'value' => 'lead'],
                ['param' => 'post_taxonomy', 'operator' => '==', 'value' => 'item_type:' . $type],
            ], ['youvip', 'team_building']),
            'fields' => [[
                'key' => 'field_triplan_experience_destination', 'name' => \TriplanCRM\Services\PrivateTrips::EXPERIENCE_FIELD,
                'label' => 'Même expérience que', 'type' => 'post_object', 'post_type' => ['destination'], 'return_format' => 'id',
                'allow_null' => 1, 'disabled' => 1,
                'instructions' => 'Géré depuis la demande dans le CRM. Le voyage compte dans l’expérience de ses accompagnateurs pour cette destination.',
            ]],
        ];

        $groups[] = [
            'key' => 'group_triplan_single_room_lead',
            'title' => 'Chambre single',
            'active' => true,
            'location' => [[
                ['param' => 'post_type', 'operator' => '==', 'value' => 'lead'],
                ['param' => 'post_taxonomy', 'operator' => '==', 'value' => 'item_type:group_trip'],
            ]],
            'fields' => [
                ['key' => 'field_triplan_lead_single_status', 'name' => 'lead_single_status', 'label' => 'Statut chambre single', 'type' => 'select', 'choices' => \TriplanCRM\Website\Booking\SingleRoomSupplement::STATUSES, 'default_value' => 'not_requested', 'disabled' => 1, 'instructions' => 'Modifier depuis le panneau CRM pour mettre à jour le supplément.'],
                ['key' => 'field_triplan_lead_single_base_price', 'name' => 'lead_single_base_price', 'label' => 'Tarif hors single avant remise (MAD)', 'type' => 'number', 'min' => 0, 'step' => '0.01', 'readonly' => 1],
                ['key' => 'field_triplan_lead_single', 'name' => 'lead_single', 'label' => 'Supplément single actif', 'type' => 'true_false', 'ui' => 1, 'default_value' => 0, 'disabled' => 1],
                ['key' => 'field_triplan_lead_single_supplement', 'name' => 'lead_single_supplement', 'label' => 'Supplément single réservé (MAD)', 'type' => 'number', 'min' => 0, 'step' => '0.01', 'readonly' => 1],
            ],
        ];
        foreach (['destination', 'edition'] as $type) {
            $groups[] = [
                'key' => 'group_triplan_single_room_' . $type,
                'title' => 'Supplément chambre single',
                'active' => true,
                'location' => [[['param' => 'post_type', 'operator' => '==', 'value' => $type]]],
                'fields' => [[
                    'key' => 'field_triplan_' . $type . '_single_supplement',
                    'name' => $type . '_single_supplement',
                    'label' => 'Supplément single (MAD / séjour)', 'type' => 'number',
                    'min' => 0, 'step' => '0.01', 'instructions' => 'Laisser vide pour hériter du tarif parent. Zéro signifie sans supplément.',
                ]],
            ];
        }

        $groups[] = [
            'key' => 'group_triplan_prestataire_workspace', 'title' => 'Dossier prestataire', 'active' => true,
            'location' => [[['param'=>'post_type', 'operator'=>'==', 'value'=>'prestataire']]],
            'fields' => [
                ['key'=>'field_triplan_prestataire_applicability', 'name'=>'prestataire_applicability', 'label'=>'Applicabilité', 'type'=>'textarea', 'disabled'=>1, 'instructions'=>'Règles JSON gérées depuis le CRM. Une valeur absente signifie applicable partout.'],
                ['key'=>'field_triplan_prestataire_pricing', 'name'=>'prestataire_pricing', 'label'=>'Pricing', 'type'=>'textarea', 'disabled'=>1, 'instructions'=>'Tarifs structurés gérés depuis le CRM.'],
                ['key'=>'field_triplan_prestataire_company', 'name'=>'prestataire_company', 'label'=>'Coordonnées entreprise', 'type'=>'textarea', 'disabled'=>1, 'instructions'=>'Coordonnées structurées gérées depuis le CRM.'],
                ['key'=>'field_triplan_prestataire_convention', 'name'=>'prestataire_convention', 'label'=>'Convention', 'type'=>'wysiwyg', 'media_upload'=>0],
                ['key'=>'field_triplan_prestataire_convention_files', 'name'=>'prestataire_convention_files', 'label'=>'Pièces jointes de la convention', 'type'=>'relationship', 'post_type'=>['prestataire_file'], 'return_format'=>'id', 'disabled'=>1, 'instructions'=>'Gérées depuis la fiche CRM.'],
            ],
        ];
        return $groups;
    }
}
