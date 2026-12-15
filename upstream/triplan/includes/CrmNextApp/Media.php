<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Hooks;
use TriplanCRM\Support\Options\{WebsiteContent, B2bClientLogos};

/** Triplan's public website images for the CRM Next media library (CrmNext\Modules\Media), moved unchanged (#1048). */
final class Media
{
    public static function register(): void
    {
        Hooks::add('media.public_parent_types', 'destination', 'activite', 'product', 'product_variation', 'edition', 'email_template');
        // The Boutique catalogue (#654) picks its product images here too: a product's own record scopes the library.
        Hooks::add('media.scope_types', ['destination' => 'destination', 'activity' => 'activite', 'edition' => 'edition', 'product' => 'product']);
        Hooks::add('media.upload_roles', 'organisateur');
        // Trip programmes keep their galleries and activity HTML in ACF repeater rows (days_N_day_M_…).
        Hooks::provide('media.reference_fields', ['ids' => ['popular'], 'html' => ['description', 'short_description'],
            'pattern' => '^days_[0-9]+_day_[0-9]+_(galerie|activity)$', 'galleries' => '_galerie']);
        Hooks::add('media.configured_images', [self::class, 'configuredImages']);
    }

    /** Only image-typed public website settings, never arbitrary numeric option values. */
    public static function configuredImages(): array
    {
        $ids=[];$saved=get_option(WebsiteContent::OPTION_KEY,[]);
        foreach(WebsiteContent::catalog() as $page=>$definition)foreach(($definition['sections']??[]) as $section)foreach(($section['fields']??[]) as $key=>$field){
            $value=$saved[$page][$key]??null;if(($field['type']??'')==='image'&&(is_int($value)||(is_string($value)&&ctype_digit($value)))&&(int)$value>0)$ids[]=(int)$value;
        }
        foreach(B2bClientLogos::items() as $logo)if((int)$logo['attachment_id']>0)$ids[]=(int)$logo['attachment_id'];
        return array_values(array_unique($ids));
    }
}
