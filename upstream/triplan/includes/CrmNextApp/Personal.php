<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Hooks;
use CrmNext\Modules\PersonalPages\CrmNextPersonal;
use TriplanCRM\Field\Rest\FieldPermissions;
use TriplanCRM\Services\{CrmPersonalCalendar, PhoneVerification};

/**
 * Triplan's parts of the CRM Next personal pages: WhatsApp phone verification and the calendar of the editions the
 * account is assigned to.
 */
final class Personal
{
    public static function register(): void
    {
        Hooks::provide('personal.phone_verification', PhoneVerification::class);
        Hooks::provide('renderer.avatar_url', [\CrmNext\Modules\PersonalPages\CrmAvatar::class, 'url']);
        Hooks::add('renderer.sign_in_pages', ['profile-verify' => [\CrmNext\Modules\PersonalPages\CrmProfile::class, 'verifyPage']]);
        Hooks::add('personal.operations', [
            'calendar' => [self::class, 'calendarRequest'],
            'edition' => [self::class, 'editionRequest'],
            'participants' => [self::class, 'participantsRequest'],
        ]);
    }

    public static function calendarRequest(array $input): array
    {
        if(!is_string($input['start']??null)||!is_string($input['end']??null))throw new \InvalidArgumentException('Période invalide.');
        return self::calendar($input['start'],$input['end']);
    }

    public static function editionRequest(array $input): array
    {
        return self::edition(self::id($input));
    }

    public static function participantsRequest(array $input): array
    {
        return self::participants(self::id($input));
    }

    private static function id(array $input): int
    {
        $id=is_scalar($input['id']??null)?filter_var($input['id'],FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]):false;
        if(!$id)throw new \InvalidArgumentException('Édition invalide.');
        return $id;
    }

    public static function calendar(string $start,string $end): array
    {
        CrmNextPersonal::authorize();
        return ['rows'=>array_map([self::class,'editionProjection'],CrmPersonalCalendar::range($start,$end))];
    }

    /** No unrestricted staff directory, editor schema, raw HTML or payment configuration crosses this boundary. */
    private static function editionProjection(array $row): array
    {
        $keys=['id','title','short_title','kind','place','start','end','status','lifecycle_status','status_label','color','places','reservations','new','confirmed','not_paid','available','available_insite','guids','notes','price','destination_price','advance_override','singleSupplement','singleSupplementInherited','featured','effective_payment_methods','customOptions','readOnlyDetails'];
        $result=array_intersect_key($row,array_flip($keys));$result['id']=(int)$row['id'];
        $result['canReadParticipants']=FieldPermissions::isAssigned((int)get_current_user_id(),$result['id']);
        return $result;
    }

    public static function edition(int $id): array
    {
        CrmNextPersonal::authorize();$row=CrmPersonalCalendar::edition($id);
        if(!$row)throw new \DomainException('Édition indisponible ou affectation retirée.',403);
        return self::editionProjection($row);
    }

    public static function participants(int $id): array
    {
        CrmNextPersonal::authorize();return ['rows'=>CrmPersonalCalendar::leads($id)];
    }
}
